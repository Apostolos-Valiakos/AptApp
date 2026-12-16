// Payments routes (/api/v1/transactions*), moved out of server.js unchanged.
// Helpers that still live in server.js are handed over when it mounts this
// router (see "Area routers" near the end of server.js).
const express = require("express");
const { MONEY_METHODS } = require("../domain/common");
const crypto = require("crypto");
const { HttpError, asyncHandler, withTransaction } = require("../http");
const { appointmentCostSql, appointmentPaidSql } = require("../domain/moneySql");
const { BALANCE_START } = require("../domain/balances");

// Each appointment with service lines matching `where` (its parameters from
// $1), with what it costs and what was paid on it.
const owedRowsSql = (where, order = "") => `SELECT a.id,
    ${appointmentCostSql("a.id")} AS total_cost,
    ${appointmentPaidSql("a.id")} AS total_paid,
    (SELECT MIN(start_time) FROM appointment_services WHERE appointment_id = a.id) AS first_start
  FROM appointments a
  WHERE EXISTS (SELECT 1 FROM appointment_services WHERE appointment_id = a.id) AND ${where}
  ${order}`;

// Whether booking `alias` already counts as owed, by the rule the client's
// balance uses (clientBalanceSql): it has started, or it's completed and its
// day has come.
const SHOP_TZ = process.env.TZ || "Europe/Athens";
const happenedSql = (alias) => `(
    (SELECT MIN(start_time) FROM appointment_services WHERE appointment_id = ${alias}.id) <= CURRENT_TIMESTAMP
    OR (${alias}.status = 'completed'
        AND ((SELECT MIN(start_time) FROM appointment_services WHERE appointment_id = ${alias}.id) AT TIME ZONE '${SHOP_TZ}')::date
            <= (NOW() AT TIME ZONE '${SHOP_TZ}')::date))`;

module.exports = function transactionsRouter({
  notForStaff,
  authenticateToken,
  canSellExtras,
  checkIdempotency,
  pool,
  recalculateClientBalance,
  safeUUID,
  saveIdempotency,
}) {
  const router = express.Router();

  // What's wrong with a payment request on its face, before any database
  // read: { status, error }, or null. Also what the rest of the route needs
  // to know about it (which extras it sells, whether it has a second way).
  const readPaymentRequest = (body, user) => {
    const {
      amount, payment_method = "card", gift_card_id, redemptions,
      amount2, payment_method2, gift_card_id2, redemptions2,
      package_purchases, extras_amount2, gift_card_purchases,
    } = body;
    const hasPackagePurchases =
      Array.isArray(package_purchases) && package_purchases.length > 0;
    const hasGiftCardPurchases =
      Array.isArray(gift_card_purchases) && gift_card_purchases.length > 0;
    const hasExtras = hasPackagePurchases || hasGiftCardPurchases;

    // Membership legs derive their own amount server-side from validated
    // quota redemptions — the client never gets to assert an amount for them.
    // An extras-only payment (service already fully paid, or amount = 0) is
    // valid, so the amount requirement is waived when packages/gift cards are
    // attached.
    if (
      payment_method !== "membership" &&
      !hasExtras &&
      (!amount || Number(amount) <= 0)
    ) {
      return { problem: { status: 400, error: "Invalid payment amount" } };
    }
    if (hasExtras && !MONEY_METHODS.includes(payment_method)) {
      return { problem: { status: 400, error: "Packages and gift cards can only be purchased with cash, card, or bank transfer" } };
    }
    if (hasExtras && !canSellExtras(user)) {
      return { problem: { status: 403, error: "Not allowed to sell packages or gift cards" } };
    }
    if (payment_method === "gift-card" && !gift_card_id) {
      return { problem: { status: 400, error: "gift_card_id is required for gift-card payments" } };
    }
    if (payment_method === "membership" && (!redemptions || !redemptions.length)) {
      return { problem: { status: 400, error: "redemptions is required for membership payments" } };
    }
    const extrasOnLeg2 = Number(extras_amount2) || 0;
    if (extrasOnLeg2 < 0 || (extrasOnLeg2 > 0 && !MONEY_METHODS.includes(payment_method2))) {
      return { problem: { status: 400, error: "Packages and gift cards can only be purchased with cash, card, or bank transfer" } };
    }
    const hasSecondLeg =
      (amount2 !== undefined && amount2 !== null && Number(amount2) > 0) ||
      (payment_method2 === "membership" && redemptions2 && redemptions2.length > 0);
    if (hasSecondLeg) {
      if (!payment_method2) {
        return { problem: { status: 400, error: "payment_method2 is required when amount2 is set" } };
      }
      if (payment_method2 === "gift-card" && !gift_card_id2) {
        return { problem: { status: 400, error: "gift_card_id2 is required for a gift-card second payment" } };
      }
      if (payment_method2 === "membership" && (!redemptions2 || !redemptions2.length)) {
        return { problem: { status: 400, error: "redemptions2 is required for a membership second payment" } };
      }
    }

    // The way chosen for each service and product of the booking (paying it
    // in full): only cash, card or bank transfer. An item can name a way this
    // payment doesn't use when an earlier payment paid it.
    const itemMethods = readItemMethods(body.item_methods);
    if (itemMethods === false) {
      return { problem: { status: 400, error: "Invalid item_methods" } };
    }

    return { problem: null, hasPackagePurchases, hasGiftCardPurchases, extrasOnLeg2, hasSecondLeg, itemMethods };
  };

  // [{ kind, item_id, occurrence, method }], null when not sent, false when malformed.
  const ITEM_METHODS = ["cash", "card", "bank-transfer"];
  const readItemMethods = (list) => {
    if (list === undefined || list === null) return null;
    if (!Array.isArray(list) || list.length === 0 || list.length > 200) return false;
    const items = list.map((item) => ({
      kind: item?.kind,
      item_id: safeUUID(item?.item_id),
      occurrence: Number(item?.occurrence),
      method: item?.method,
    }));
    const valid = items.every((item) =>
      ["service", "product"].includes(item.kind) && item.item_id &&
      Number.isInteger(item.occurrence) && item.occurrence > 0 && ITEM_METHODS.includes(item.method));
    const keys = new Set(items.map((item) => `${item.kind}:${item.item_id}:${item.occurrence}`));
    return valid && keys.size === items.length ? items : false;
  };

  // A combined same-day payment's list of bookings (`appointment_ids`), in
  // the caller's order: { ids } (null without a list), or { problem }.
  const combinedAppointmentIds = async ({ appointment_ids, appointment_id, client_id }, shopId) => {
  if (Array.isArray(appointment_ids) && appointment_ids.length > 0) {
    const ids = appointment_ids.map(safeUUID);
    if (ids.some((id) => !id)) {
      return { problem: { status: 400, error: "Invalid appointment_ids" } };
    }
    if (!ids.includes(appointment_id)) {
      return { problem: { status: 400, error: "appointment_id must be included in appointment_ids" } };
    }
    const checkRes = await pool.query(
      `SELECT id FROM appointments WHERE id = ANY($1::uuid[]) AND client_id = $2 AND shop_id = $3
         AND status NOT IN ('cancelled', 'no-show')`,
      [ids, client_id, shopId],
    );
    if (checkRes.rows.length !== ids.length) {
      return { problem: { status: 400, error: "One or more appointments are invalid, cancelled, or belong to a different client" } };
    }
    return { ids };
  }
    return { ids: null };
  };

  // The steps of one payment, inside its database transaction `client`:
  // how a booking's status follows a payment, and paying one way (a leg).
  const paymentSteps = (client, { req, client_id, appointment_id, validatedApptIds }) => {
  // A payment completes its booking, even a part payment if the booking's
  // day has come: what's left is then owed at once (see clientBalanceSql).
  // A part payment for a later day is a deposit, and it stays confirmed.
  const SHOP_TZ = process.env.TZ || "Europe/Athens";
  const dueNowSql = (apptRef) => `(
    (SELECT MIN(start_time) FROM appointment_services WHERE appointment_id = ${apptRef}) AT TIME ZONE '${SHOP_TZ}')::date
    <= (NOW() AT TIME ZONE '${SHOP_TZ}')::date`;
  const statusAfterPayment = async (apptId, isFullyPaid) => {
    if (isFullyPaid) return "completed";
    const { rows } = await client.query(`SELECT ${dueNowSql("$1")} AS due`, [apptId]);
    return rows[0].due ? "completed" : "confirmed";
  };
  const STATUS_AFTER_PAYMENT_SQL = `CASE
               WHEN status = 'completed' THEN 'completed'
               WHEN status IN ('no-show', 'no_show') AND payment_status <> 'paid' AND $1 = 'partial' THEN status
               ELSE $2 END`;

  // Processes ONE payment leg against the client's current owed appointments
  // (current appointment first, then oldest debt first). Re-reads owed state
  // fresh on every call, so calling it twice in sequence for a split payment
  // naturally continues the FIFO allocation from where the first leg left off.
  // Returns an error message string on failure, or null on success.
  const processLeg = async ({
    legAmount,
    legMethod,
    legGiftCardId,
    splitGroupId,
  }) => {
    if (legMethod === "gift-card") {
      const cardRes = await client.query(
        `SELECT * FROM gift_cards WHERE id = $1 AND shop_id = $2`,
        [legGiftCardId, req.shopId],
      );
      if (cardRes.rows.length === 0) return "Gift card not found";
      const card = cardRes.rows[0];
      if (new Date(card.expires_at) < new Date())
        return "This gift card has expired";
      if (Number(legAmount) > Number(card.remaining_balance) + 0.01) {
        return `Amount exceeds the card's remaining balance (€${Number(card.remaining_balance).toFixed(2)})`;
      }
    }

    const applyPaymentToAppointment = async (apptId, paymentAmount) => {
      await client.query(
        `INSERT INTO transactions (appointment_id, client_id, amount, payment_method, transaction_type, shop_id, gift_card_id, split_group_id, created_at)
         VALUES ($1, $2, $3, $4, 'payment', $5, $6, $7, NOW())`,
        [
          apptId,
          client_id,
          paymentAmount,
          legMethod,
          req.shopId,
          legGiftCardId || null,
          splitGroupId,
        ],
      );

      const priceRes = await client.query(
        `SELECT
           ${appointmentCostSql("$1")} as total_price`,
        [apptId],
      );
      const totalPrice = Number(priceRes.rows[0].total_price);

      const alreadyPaidRes = await client.query(
        `SELECT COALESCE(SUM(amount), 0) as paid
         FROM transactions WHERE appointment_id = $1`,
        [apptId],
      );
      const totalPaid = Number(alreadyPaidRes.rows[0].paid);

      const isFullyPaid = totalPaid >= totalPrice - 0.01;
      await client.query(
        `UPDATE appointments
         SET status = ${STATUS_AFTER_PAYMENT_SQL},
             payment_status = $1,
             deposit_amount = deposit_amount + $3
         WHERE id = $4 AND shop_id = $5`,
        [
          isFullyPaid ? "paid" : "partial",
          await statusAfterPayment(apptId, isFullyPaid),
          paymentAmount,
          apptId,
          req.shopId,
        ],
      );
    };

    // Part of a manual debt, recorded as the debt screen records it
    // (routes/debts.js): a payment row linked to the debt, not to a booking.
    const applyPaymentToDebt = async (debtId, paymentAmount) => {
      await client.query(
        `INSERT INTO transactions (appointment_id, client_id, client_debt_id, amount, payment_method, transaction_type, shop_id, gift_card_id, split_group_id, created_by_user_id, created_at)
         VALUES (NULL, $1, $2, $3, $4, 'payment', $5, $6, $7, $8, NOW())`,
        [client_id, debtId, paymentAmount, legMethod, req.shopId, legGiftCardId || null, splitGroupId, String(req.user?.userId || "")],
      );
    };

    // Explicit list this payment is clearly for — the single appointment_id
    // when no combined-day list was given (degenerates to exactly today's
    // single-row lookup), or appointment_id + its selected same-day siblings
    // in caller-supplied order. Either way, paid down first before any
    // remainder falls through to the old-debt FIFO loop below.
    const explicitIds = validatedApptIds && validatedApptIds.length
      ? validatedApptIds
      : [appointment_id];

    const explicitRowsRes = await client.query(
      owedRowsSql("a.id = ANY($1::uuid[]) AND a.shop_id = $2"),
      [explicitIds, req.shopId],
    );
    // SQL's ANY() doesn't preserve array order — re-sort to match explicitIds
    // so allocation happens in the caller-supplied order (primary first).
    const explicitRowsById = new Map(
      explicitRowsRes.rows.map((row) => [row.id, row]),
    );
    const explicitRows = explicitIds
      .map((id) => explicitRowsById.get(id))
      .filter(Boolean);

    const explicitOwedTotal = explicitRows.reduce(
      (sum, row) =>
        sum + Math.max(0, Number(row.total_cost) - Number(row.total_paid)),
      0,
    );

    // The client's older debt, oldest first: what clientBalanceSql counts as
    // owed. Bookings from March 1 2026 that have happened (or are completed
    // and their day has come), excluding whatever's already covered by
    // explicitRows above so nothing is ever double-paid, and manual debts
    // (client_debts) whose date has come. Completed appointments are
    // included: marking one completed must not make its debt uncollectable.
    // A booking still to come is never here: a leftover used to reach next
    // week's repeat and mark it paid, while a manual debt the payment tab
    // had offered to settle stayed unpaid.
    const oldAppts = await client.query(
      owedRowsSql(
        `a.client_id = $1
         AND a.id != ALL($2::uuid[])
         AND a.shop_id = $3
         AND a.status NOT IN ('cancelled', 'no-show')
         AND (SELECT MIN(start_time) FROM appointment_services WHERE appointment_id = a.id) >= '${BALANCE_START}'
         AND ${happenedSql("a")}`,
      ),
      [client_id, explicitIds, req.shopId],
    );
    const oldDebts = await client.query(
      `SELECT d.id, d.debt_date,
              d.amount - COALESCE((SELECT SUM(t.amount) FROM transactions t WHERE t.client_debt_id = d.id), 0) AS owed
       FROM client_debts d
       WHERE d.client_id = $1 AND d.shop_id = $2 AND d.debt_date <= CURRENT_DATE
       FOR UPDATE OF d`,
      [client_id, req.shopId],
    );
    // One queue, oldest first; a booking and a manual debt on the same day:
    // the booking first.
    const olderDebt = [
      ...oldAppts.rows.map((row) => ({
        at: new Date(row.first_start).getTime(),
        owed: Number(row.total_cost) - Number(row.total_paid),
        pay: (amount) => applyPaymentToAppointment(row.id, amount),
      })),
      ...oldDebts.rows.map((row) => ({
        at: new Date(row.debt_date).getTime() + 86400000 - 1,
        owed: Number(row.owed),
        pay: (amount) => applyPaymentToDebt(row.id, amount),
      })),
    ].sort((a, b) => a.at - b.at);

    const oldOwedTotal = olderDebt.reduce((sum, item) => sum + Math.max(0, item.owed), 0);
    const totalOwed = explicitOwedTotal + oldOwedTotal;
    if (Number(legAmount) > totalOwed + 0.01) {
      return `Amount exceeds total owed (€${totalOwed.toFixed(2)}). Refresh and try again.`;
    }

    // Allocate: pay the explicit list first (caller-supplied order), then
    // apply any remainder to the older debt (FIFO).
    let remaining = Number(legAmount);

    for (const row of explicitRows) {
      if (remaining <= 0.009) break;
      const owed = Math.max(0, Number(row.total_cost) - Number(row.total_paid));
      if (owed <= 0.009) continue;
      const forThisAppt = Math.min(remaining, owed);
      await applyPaymentToAppointment(row.id, forThisAppt);
      remaining -= forThisAppt;
    }

    for (const item of olderDebt) {
      if (remaining <= 0.009) break;
      if (item.owed <= 0.009) continue;
      const forThis = Math.round(Math.min(remaining, item.owed) * 100) / 100;
      await item.pay(forThis);
      remaining -= forThis;
    }

    if (legMethod === "gift-card") {
      const deductRes = await client.query(
        `UPDATE gift_cards SET remaining_balance = remaining_balance - $1
         WHERE id = $2 AND remaining_balance >= $1
         RETURNING id`,
        [Number(legAmount), legGiftCardId],
      );
      if (deductRes.rows.length === 0) {
        return "Gift card balance changed — please retry";
      }
    }

    return null;
  };

  // Membership redemption is deliberately its own path rather than a variant
  // of processLeg above: it only ever pays for services in THIS appointment
  // (never old debt — quota is tied to specific covered services in this
  // visit), and its "amount" is derived from validated quota usage, not
  // asserted by the client. Mirrors applyPaymentToAppointment's bookkeeping
  // (transactions row + appointment payment_status/deposit_amount) without
  // touching the FIFO cash/card/gift-card logic above at all.
  const processMembershipLeg = async (redemptionList, splitGroupId) => {
    const membershipRes = await client.query(
      `SELECT * FROM client_memberships WHERE client_id = $1 AND shop_id = $2 AND status = 'active'`,
      [client_id, req.shopId],
    );
    if (membershipRes.rows.length === 0) return { error: "No active membership found for this client" };
    const membership = membershipRes.rows[0];

    const tierServicesRes = await client.query(
      `SELECT service_id, quota_per_month FROM membership_tier_services WHERE tier_id = $1`,
      [membership.tier_id],
    );
    const coverage = new Map(tierServicesRes.rows.map((r) => [r.service_id, r.quota_per_month]));

    let totalAmount = 0;
    const usageRowsToInsert = []; // { service_id }

    for (const redemption of redemptionList) {
      const { service_id, count } = redemption;
      const qty = Number(count) || 0;
      if (qty <= 0) continue;

      if (!coverage.has(service_id)) {
        return { error: "One of the selected services isn't covered by this membership" };
      }
      const quotaPerMonth = coverage.get(service_id);

      if (quotaPerMonth !== null) {
        const usedRes = await client.query(
          `SELECT COUNT(*) FROM membership_usage
           WHERE client_membership_id = $1 AND service_id = $2 AND used_at >= date_trunc('month', NOW())`,
          [membership.id, service_id],
        );
        const usedThisMonth = parseInt(usedRes.rows[0].count);
        if (usedThisMonth + qty > quotaPerMonth) {
          return { error: "Not enough remaining membership quota for one of the selected services" };
        }
      }

      const apptServicesRes = await client.query(
        `SELECT id, COALESCE(price_override, (SELECT price FROM services WHERE id = $2)) as price
         FROM appointment_services WHERE appointment_id = $1 AND service_id = $2
         ORDER BY id LIMIT $3`,
        [appointment_id, service_id, qty],
      );
      if (apptServicesRes.rows.length < qty) {
        return { error: "This appointment doesn't have that many occurrences of one of the selected services" };
      }

      for (const row of apptServicesRes.rows) {
        totalAmount += Number(row.price);
        usageRowsToInsert.push({ service_id });
      }
    }

    if (usageRowsToInsert.length === 0) {
      return { error: "Nothing was selected to redeem via membership" };
    }

    for (const usage of usageRowsToInsert) {
      await client.query(
        `INSERT INTO membership_usage (client_membership_id, service_id, appointment_id, used_at)
         VALUES ($1, $2, $3, NOW())`,
        [membership.id, usage.service_id, appointment_id],
      );
    }

    await client.query(
      `INSERT INTO transactions (appointment_id, client_id, amount, payment_method, transaction_type, shop_id, split_group_id, created_at)
       VALUES ($1, $2, $3, 'membership', 'payment', $4, $5, NOW())`,
      [appointment_id, client_id, totalAmount, req.shopId, splitGroupId],
    );

    const priceRes = await client.query(
      `SELECT
         ${appointmentCostSql("$1")} as total_price`,
      [appointment_id],
    );
    const totalPrice = Number(priceRes.rows[0].total_price);

    const alreadyPaidRes = await client.query(
      `SELECT COALESCE(SUM(amount), 0) as paid FROM transactions WHERE appointment_id = $1`,
      [appointment_id],
    );
    const totalPaid = Number(alreadyPaidRes.rows[0].paid);
    const isFullyPaid = totalPaid >= totalPrice - 0.01;

    await client.query(
      `UPDATE appointments
       SET status = ${STATUS_AFTER_PAYMENT_SQL},
           payment_status = $1,
           deposit_amount = deposit_amount + $3
       WHERE id = $4 AND shop_id = $5`,
      [
        isFullyPaid ? "paid" : "partial",
        await statusAfterPayment(appointment_id, isFullyPaid),
        totalAmount,
        appointment_id,
        req.shopId,
      ],
    );

    return { error: null };
  };

    return { dueNowSql, processLeg, processMembershipLeg };
  };

  // Packages and gift cards sold with a payment: each its own sale, paid by
  // the first way of paying, or by the second for `extrasOnLeg2` of it.
  const sellExtras = async (client, {
    req, client_id, package_purchases, gift_card_purchases, hasPackagePurchases, hasGiftCardPurchases,
    payment_method, payment_method2, extrasOnLeg2, splitGroupId,
  }) => {
  // A sale's price, by the way of paying that covers it (two rows if both do).
  let extrasLeftOnLeg2 = extrasOnLeg2;
  const salePayments = (price) => {
    const onLeg2 = Math.min(Number(price), extrasLeftOnLeg2);
    extrasLeftOnLeg2 = Math.round((extrasLeftOnLeg2 - onLeg2) * 100) / 100;
    const onLeg1 = Math.round((Number(price) - onLeg2) * 100) / 100;
    return [
      ...(onLeg1 > 0 ? [{ amount: onLeg1, method: payment_method }] : []),
      ...(onLeg2 > 0 ? [{ amount: onLeg2, method: payment_method2 }] : []),
    ];
  };

  // Packages are sold in full immediately, independent of the FIFO debt
  // cap below (same as the standalone sell-package endpoint) — a package
  // purchase is its own sale, not part of what this appointment "owes".
  let packageAmount = 0;
  const purchasedPackages = [];
  if (hasPackagePurchases) {
    for (const item of package_purchases) {
      const typeId = safeUUID(item?.package_type_id);
      if (!typeId) {
        throw new HttpError(400, { error: "Invalid package_type_id" });
      }
      const t = await client.query(
        "SELECT * FROM package_types WHERE id = $1 AND shop_id = $2 AND is_active = true",
        [typeId, req.shopId],
      );
      if (!t.rows[0]) {
        throw new HttpError(404, { error: "Package type not found" });
      }
      const pt = t.rows[0];
      const ins = await client.query(
        `INSERT INTO client_packages
           (shop_id, client_id, package_type_id, name, service_id, total_visits, price_paid, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7,
                 CASE WHEN $8::int IS NULL THEN NULL ELSE NOW() + ($8::int * INTERVAL '1 day') END)
         RETURNING id`,
        [req.shopId, client_id, pt.id, pt.name, pt.service_id, pt.visits, pt.price, pt.validity_days],
      );
      for (const part of salePayments(pt.price)) {
        await client.query(
          `INSERT INTO transactions (appointment_id, client_id, amount, payment_method, transaction_type, shop_id, split_group_id, created_at)
           VALUES (NULL, $1, $2, $3, 'package_sale', $4, $5, NOW())`,
          [client_id, part.amount, part.method, req.shopId, splitGroupId],
        );
      }
      packageAmount += Number(pt.price);
      purchasedPackages.push({ id: ins.rows[0].id, name: pt.name });
    }
  }

  // Gift cards sold alongside this payment — same "own sale, not part of
  // the appointment's debt" treatment as packages above.
  let giftCardAmount = 0;
  const purchasedGiftCards = [];
  if (hasGiftCardPurchases) {
    for (const item of gift_card_purchases) {
      const cardNumber = String(item?.card_number || "").trim();
      const customerName = String(item?.customer_name || "").trim();
      const initialAmount = Number(item?.initial_amount);
      if (!cardNumber || !customerName || !(initialAmount > 0)) {
        throw new HttpError(400, {
          error: "Each gift card needs a card_number, customer_name and a positive initial_amount",
        });
      }
      const parts = salePayments(initialAmount);
      const ins = await client.query(
        `INSERT INTO gift_cards
           (card_number, client_id, customer_name, initial_amount, remaining_balance,
            purchase_payment_method, shop_id, issued_at, expires_at, sold_by_staff_id)
         VALUES ($1, $2, $3, $4, $4, $5, $6, NOW(), NOW() + INTERVAL '3 months', $7)
         RETURNING id, card_number`,
        [cardNumber, client_id || null, customerName, initialAmount, parts[0].method, req.shopId, req.user.staffId || null],
      );
      for (const part of parts) {
        await client.query(
          `INSERT INTO transactions
             (appointment_id, client_id, amount, payment_method, transaction_type, shop_id, gift_card_id, split_group_id, created_at)
           VALUES (NULL, $1, $2, $3, 'gift_card_sale', $4, $5, $6, NOW())`,
          [client_id || null, part.amount, part.method, req.shopId, ins.rows[0].id, splitGroupId],
        );
      }
      giftCardAmount += initialAmount;
      purchasedGiftCards.push({ id: ins.rows[0].id, card_number: ins.rows[0].card_number });
    }
  }

  if (extrasLeftOnLeg2 > 0) {
    throw new HttpError(400, { error: "extras_amount2 is more than the packages and gift cards sold" });
  }

    return { packageAmount, purchasedPackages, giftCardAmount, purchasedGiftCards };
  };

  router.post("/", authenticateToken, notForStaff, asyncHandler(async (req, res) => {
    const {
      appointment_id,
      appointment_ids, // string[] | undefined — explicit ordered list for a combined same-day payment; appointment_id must be one of its entries
      client_id,
      amount,
      payment_method = "card",
      gift_card_id,
      redemptions, // [{ service_id, count }] — required when payment_method === 'membership'
      amount2,
      payment_method2,
      gift_card_id2,
      redemptions2,
      package_purchases, // [{ package_type_id }] — sold alongside this payment
      extras_amount2, // how much of the packages and gift cards the second way of paying covers; the first covers the rest
      gift_card_purchases, // [{ card_number, customer_name, initial_amount }] — same idea, for gift cards
    } = req.body;

    const request = readPaymentRequest(req.body, req.user);
    if (request.problem) return res.status(request.problem.status).json({ error: request.problem.error });
    const { hasPackagePurchases, hasGiftCardPurchases, extrasOnLeg2, hasSecondLeg, itemMethods } = request;

    // A combined same-day payment: explicit, caller-ordered list of every
    // appointment this one payment covers (the primary appointment_id plus
    // any selected same-day siblings). Validated up front — every id must be
    // real, belong to this client+shop, and be active — so a bad id rejects
    // the whole request before any DB write, rather than silently applying a
    // partial payment. appointment_id (singular) is still always required and
    // must be one of the list's entries, since membership redemption (below)
    // only ever targets it specifically, never the rest of the list.
    const combined = await combinedAppointmentIds(req.body, req.shopId);
    if (combined.problem) return res.status(combined.problem.status).json({ error: combined.problem.error });
    const validatedApptIds = combined.ids;

    const idempotencyKey = req.headers["idempotency-key"] || null;
    const { status, body } = await withTransaction(async (client) => {

      const { dueNowSql, processLeg, processMembershipLeg } = paymentSteps(client, {
        req, client_id, appointment_id, validatedApptIds,
      });

      const cached = await checkIdempotency(client, idempotencyKey, req.shopId);
      if (cached) return { status: cached.response_status, body: cached.response_body };

      // A shared id links both rows of a split payment so reports can flag them
      const splitGroupId = hasSecondLeg || extrasOnLeg2 > 0 ? crypto.randomUUID() : null;

      const { packageAmount, purchasedPackages, giftCardAmount, purchasedGiftCards } = await sellExtras(client, {
        req, client_id, package_purchases, gift_card_purchases, hasPackagePurchases, hasGiftCardPurchases,
        payment_method, payment_method2, extrasOnLeg2, splitGroupId,
      });


      // The service leg only ever covers the appointment's own debt cap, never
      // the package/gift-card price — pass 0 when the caller's "amount" was extras-only.
      const serviceLegAmount = Number(amount) || 0;

      const firstLeg = async () => {
        const leg1Error =
          payment_method === "membership"
            ? (await processMembershipLeg(redemptions, splitGroupId)).error
            : await processLeg({
                legAmount: serviceLegAmount,
                legMethod: payment_method,
                legGiftCardId: gift_card_id,
                splitGroupId,
              });
        if (leg1Error) {
          throw new HttpError(400, { error: leg1Error });
        }
      };
      const secondLeg = async () => {
        if (!hasSecondLeg) return;
        const leg2Error =
          payment_method2 === "membership"
            ? (await processMembershipLeg(redemptions2, splitGroupId)).error
            : await processLeg({
                legAmount: amount2,
                legMethod: payment_method2,
                legGiftCardId: gift_card_id2,
                splitGroupId,
              });
        if (leg2Error) {
          throw new HttpError(400, { error: leg2Error });
        }
      };
      // With ways chosen per item, the second way pays only this booking's
      // items chosen for it, and the first the rest (other bookings and older
      // debt too). Paying the second first keeps each booking's money in the
      // way that really paid it, since each way pays this booking first.
      if (itemMethods) {
        await secondLeg();
        await firstLeg();
      } else {
        await firstLeg();
        await secondLeg();
      }

      if (itemMethods) {
        await client.query("DELETE FROM appointment_item_methods WHERE appointment_id = $1", [appointment_id]);
        await client.query(
          `INSERT INTO appointment_item_methods (appointment_id, kind, item_id, occurrence, method)
           SELECT a.id, x.kind, x.item_id, x.occurrence, x.method
           FROM appointments a,
                jsonb_to_recordset($2::jsonb) AS x(kind TEXT, item_id UUID, occurrence INT, method TEXT)
           WHERE a.id = $1 AND a.shop_id = $3`,
          [appointment_id, JSON.stringify(itemMethods), req.shopId],
        );
        await client.query("SELECT refresh_service_payments($1)", [appointment_id]);
      }

      // Ticked same-day bookings the money didn't reach are settled at the till
      // too: they complete with the rest, and what they cost is owed at once.
      if (validatedApptIds && (serviceLegAmount > 0 || hasSecondLeg || payment_method === "membership")) {
        await client.query(
          `UPDATE appointments a SET status = 'completed'
           WHERE a.id = ANY($1::uuid[]) AND a.shop_id = $2
             AND a.status NOT IN ('completed', 'no-show', 'no_show') AND ${dueNowSql("a.id")}`,
          [validatedApptIds, req.shopId],
        );
      }

      // Recalculate client balance and return it so the frontend can update without guessing
      const newBalance = await recalculateClientBalance(client, client_id);

      // The appointment's version after the payment (it changes with every
      // payment), so the booking dialog can keep editing without a false
      // "changed meanwhile" conflict against its own payment.
      const apptVersionRes = appointment_id && safeUUID(appointment_id)
        ? await client.query("SELECT version FROM appointments WHERE id = $1", [appointment_id])
        : { rows: [] };
      const responseBody = {
        success: true,
        new_balance: newBalance,
        appointment_version: apptVersionRes.rows[0] ? Number(apptVersionRes.rows[0].version) : null,
        package_amount: Math.round(packageAmount * 100) / 100,
        packages_purchased: purchasedPackages,
        gift_card_amount: Math.round(giftCardAmount * 100) / 100,
        gift_cards_purchased: purchasedGiftCards,
      };
      await saveIdempotency(client, idempotencyKey, req.shopId, 200, responseBody);

      return { status: 200, body: responseBody };
    });
    res.status(status).json(body);
  }, { log: "Payment error:", message: "Payment failed" }));

  return router;
};
