// Appointments routes (/api/v1/appointments*), moved out of server.js unchanged.
// Helpers that still live in server.js are handed over when it mounts this
// router (see "Area routers" near the end of server.js).
const crypto = require("crypto");
const express = require("express");
const { MONEY_METHODS } = require("../domain/common");
const { HttpError, asyncHandler, withTransaction } = require("../http");
const { appointmentCostSql, appointmentPaidSql } = require("../domain/moneySql");
const { markBooked } = require("../domain/waitlist");
const { paidOn } = require("../domain/debts");
// A fully paid booking is locked (see checkPaidLock).
const { PaidLockedError, checkPaidLock, pinPaidState, updatePaidNotes, mayEditPaid, InvalidRoomError, fixGiftCardDurations } = require("../domain/bookings");

module.exports = function appointmentsRouter({
  notForStaff,
  DiscountError,
  MissingStaffError,
  RepeatedServiceError,
  OfflineConflictError,
  SelfBookingNotAllowedError,
  StaffUnavailableError,
  allocate,
  assertBaseVersion,
  assertCapacity,
  assertNoNewOverlaps,
  authenticateToken,
  canSellExtras,
  checkIdempotency,
  createAppointmentSeries,
  getGroupDetails,
  getVisibilityClause,
  parseDebtResolution,
  performSingleUpdate,
  pool,
  recalculateClientBalance,
  releasePackageUsage,
  requireShopAdminAccess,
  round2,
  safeUUID,
  sanitizeClientBookingPayload,
  saveIdempotency,
  settleAmount,
  notForClients,
  notRoles,
}) {
  const router = express.Router();

  // Booking errors raised by createAppointmentSeries / performSingleUpdate and
  // the offline conflict checks, as the create and edit routes answer them.
  const bookingError = (err) => {
    if (err instanceof DiscountError) return { status: 400, body: { error: "invalid_discount", reason: err.reason } };
    if (err instanceof StaffUnavailableError) {
      return { status: 422, body: { error: "staff_unavailable", reason: err.reason, staff_id: err.staffId } };
    }
    if (err instanceof MissingStaffError) return { status: 422, body: { error: "staff_required" } };
    if (err instanceof RepeatedServiceError) return { status: 422, body: { error: "repeated_service", staff_id: err.staffId } };
    if (err instanceof OfflineConflictError) return { status: 409, body: { error: err.code, ...err.details } };
    if (err instanceof PaidLockedError) return { status: 409, body: { error: "paid_locked" } };
    if (err instanceof InvalidRoomError) return { status: 422, body: { error: "invalid_room", room_id: err.roomId } };
    return null;
  };
  // Creating also answers a refused client self-booking.
  const createBookingError = (err) =>
    err instanceof SelfBookingNotAllowedError
      ? { status: 422, body: { error: err.message, reason: err.reason } }
      : bookingError(err);

  router.get("/", authenticateToken, asyncHandler(async (req, res) => {
      // 1. Capture date parameters from the request
      const { date, start, end } = req.query;
      const visibilityClause = getVisibilityClause(req.user, "a");

      let dateFilter = "";
      const params = [req.shopId];

      // 2. Build the dynamic date filter. An appointment belongs to the day of
      // its first service (fs.first_start, see the query). For a range, the
      // IN (...) first narrows to appointments with any service in it — which
      // the start_time index answers — so the whole history isn't scanned;
      // the first_start condition keeps the exact meaning.
      if (date) {
        params.push(date);
        dateFilter = ` AND fs.first_start::date = $${params.length}::date`;
      } else if (start && end) {
        params.push(start, end);
        const s = `$${params.length - 1}`;
        const e = `$${params.length}`;
        dateFilter =
          ` AND a.id IN (SELECT appointment_id FROM appointment_services WHERE start_time BETWEEN ${s} AND ${e})` +
          ` AND fs.first_start BETWEEN ${s} AND ${e}`;
      }

      // 3. Non-super_admin users cannot retrieve appointments older than 3 months
      const threeMonthClause =
        req.user.role !== "super_admin"
          ? ` AND fs.first_start >= NOW() - INTERVAL '3 months'`
          : "";

      // 4. Plain "staff" (not frontdesk/admin/super_admin) can only ever see their
      // own appointments, and never anything before today. Enforced here — not
      // just hidden client-side — so it can't be bypassed by calling the API
      // directly with a different date range or another staff member's id.
      let staffOwnClause = "";
      if (req.user.role === "staff") {
        if (req.user.staffId) {
          params.push(req.user.staffId);
          staffOwnClause = ` AND EXISTS (SELECT 1 FROM appointment_services aps_staff WHERE aps_staff.appointment_id = a.id AND aps_staff.staff_id = $${params.length})`;
        } else {
          // No linked staff profile — nothing to show.
          staffOwnClause = " AND FALSE";
        }
        staffOwnClause += ` AND fs.first_start >= CURRENT_DATE`;
      }

      // A logged-in client can only ever see their own appointments — past and
      // future both (unlike staff, who are future-only above), matching what
      // they already see via /api/v1/clients/:id/full. Previously there was no
      // client-role branch at all here, meaning a client JWT could list every
      // appointment in the shop.
      if (req.user.role === "client") {
        if (req.user.clientId) {
          params.push(req.user.clientId);
          staffOwnClause = ` AND a.client_id = $${params.length}`;
        } else {
          staffOwnClause = " AND FALSE";
        }
      }

      const { rows } = await pool.query(
        `
        SELECT 
          a.id, 
          a.version,
          a.client_id, 
          a.status, 
          a.internal_notes, 
          a.booking_notes, 
          a.payment_status, 
          a.is_block, 
          a.is_eoppy,
          a.save_receipt, 
          -- As text ("2026-10-21"): a DATE sent as a JS Date becomes the day
          -- before's 21:00/22:00 UTC (midnight in Athens), and the hover card
          -- would show the previous day.
          a.created_at::text AS created_at,
          a.booked_at,
          a.recurrence,
          a.group_id,
          a.discount_type,
          a.discount_value,
          a.discount_scope,
          a.discount_code_id,
          a.discount_code_name,
          COALESCE(a.discount_amount, 0) as discount_amount,
          c.first_name, 
          c.last_name, 
          c.phone as client_phone,
          c.notes as client_notes,
          COALESCE(c.outstanding_balance, 0) as client_outstanding_balance,
          ${appointmentPaidSql("a.id")} as deposit_amount,
          -- True only on a client's first visit: their earliest booking by its
          -- first service's start (not cancelled / no-show; ties by id). It
          -- powers the "new client" badge on the hover card. The day a
          -- booking was made can't decide it: two made the same day tie.
          -- NULL-safe: a block/hold without a client yields no match.
          (
            a.client_id IS NOT NULL AND a.id = (
              SELECT a2.id FROM appointments a2
              JOIN LATERAL (
                SELECT MIN(start_time) AS first_start FROM appointment_services WHERE appointment_id = a2.id
              ) f2 ON f2.first_start IS NOT NULL
              WHERE a2.client_id = a.client_id AND a2.shop_id = a.shop_id
                AND a2.status NOT IN ('cancelled', 'no-show', 'no_show')
              ORDER BY f2.first_start ASC, a2.id ASC
              LIMIT 1
            )
          ) as is_new_client,
          (SELECT payment_method FROM transactions WHERE appointment_id = a.id ORDER BY created_at DESC LIMIT 1) as payment_method,
          -- What was paid each way so far, for the payment step's per-item ways.
          (SELECT json_object_agg(m.payment_method, m.paid) FROM (
             SELECT payment_method, ROUND(SUM(amount), 2) AS paid FROM transactions
             WHERE appointment_id = a.id GROUP BY payment_method
           ) m) as paid_by_method,
          (
            SELECT gc.purchase_payment_method FROM transactions t
            JOIN gift_cards gc ON gc.id = t.gift_card_id
            WHERE t.appointment_id = a.id AND t.payment_method = 'gift-card'
            ORDER BY t.created_at DESC LIMIT 1
          ) as gift_card_source_method,
          (
            ${appointmentCostSql("a.id")}
          ) as total_cost,
          COALESCE((
            SELECT json_agg(json_build_object(
              'service_id', s.id,
              'service_name', s.name,
              'service_archived', COALESCE(s.is_active = false, false),
              'service_color', s.color_code,
              'category_color', sc.color_code,
              'variation_name', aps.variation_name,
              'combo_service_id', aps.combo_service_id,
              'combo_name', cs.name,
              'price', COALESCE(aps.list_price, aps.price_override, s.price),
              'duration_minutes', COALESCE(aps.duration_override, s.duration_minutes),
              'staff_id', aps.staff_id,
              'staff_name', st.name,
              'start_time', aps.start_time,
              'persons', aps.persons,
              'notes', aps.notes,
              'room_id', aps.room_id,
              'room_name', rm.name,
              'room_color', rm.color,
              'charged', COALESCE(aps.price_override, s.price, 0),
              'paid_with', (SELECT paid_with FROM appointment_service_payments WHERE appointment_service_id = aps.id),
              'hidden', (SELECT json_build_object('cash', hidden_cash, 'card', hidden_card, 'both', hidden_both)
                         FROM appointment_service_payments WHERE appointment_service_id = aps.id)
            ) ORDER BY aps.start_time ASC)
            FROM appointment_services aps
            LEFT JOIN services s ON aps.service_id = s.id
            LEFT JOIN services cs ON aps.combo_service_id = cs.id
            LEFT JOIN service_categories sc ON sc.shop_id = s.shop_id AND sc.name = s.category
            LEFT JOIN staff st ON aps.staff_id = st.id
            LEFT JOIN rooms rm ON rm.id = aps.room_id
            WHERE aps.appointment_id = a.id
          ), '[]') as services,
          COALESCE((
            SELECT json_agg(json_build_object(
              'product_id', ps.inventory_id,
              'staff_id', ps.staff_id,
              'quantity', ps.quantity,
              'price', ROUND(COALESCE(ps.list_total, ps.total_price) / NULLIF(ps.quantity, 0), 2),
              -- The line's own discount (the products tab), with the price above before it.
              'discount_type', ps.line_discount_type,
              'discount_value', ps.line_discount_value,
              -- What it was charged, and how much of it the cash/card filters hide.
              'charged', ps.total_price,
              'paid_with', pp.paid_with,
              'hidden', CASE WHEN pp.appointment_id IS NULL THEN NULL
                        ELSE json_build_object('cash', pp.hidden_cash, 'card', pp.hidden_card, 'both', pp.hidden_both) END
            ) ORDER BY ps.sale_date, ps.id)
            FROM (
              SELECT ps0.*, ROW_NUMBER() OVER (PARTITION BY ps0.inventory_id ORDER BY ps0.sale_date, ps0.id) AS occurrence
              FROM product_sales ps0 WHERE ps0.appointment_id = a.id
            ) ps
            LEFT JOIN appointment_product_payments pp
              ON pp.appointment_id = a.id AND pp.inventory_id = ps.inventory_id AND pp.occurrence = ps.occurrence
          ), '[]') as products
        FROM appointments a
        LEFT JOIN clients c ON a.client_id = c.id
        JOIN LATERAL (
          SELECT MIN(start_time) AS first_start FROM appointment_services WHERE appointment_id = a.id
        ) fs ON true
        WHERE a.shop_id = $1 ${visibilityClause} ${dateFilter} ${threeMonthClause} ${staffOwnClause}
        GROUP BY a.id, c.first_name, c.last_name, c.phone, c.notes, c.outstanding_balance, fs.first_start
        ORDER BY fs.first_start ASC, a.id
      `,
        params,
      );

      const formatted = rows.map((row) => ({
        ...row,
        start_time: row.services?.[0]?.start_time || row.created_at,
        staff_id: row.services?.[0]?.staff_id,
        current_appt_total: parseFloat(row.total_cost),
        deposit_amount: parseFloat(row.deposit_amount),
        // Staff-authored notes about a client should never reach the client's
        // own portal view of their own appointment.
        ...(req.user.role === "client"
          ? {
              internal_notes: null,
              booking_notes: null,
              client_notes: null,
              products: [],
              services: (row.services || []).map(({ notes, ...svc }) => svc),
            }
          : {}),
      }));

      res.json(formatted);
  }));

  router.post("/", authenticateToken, notForStaff, asyncHandler(async (req, res) => {
    const idempotencyKey = req.headers["idempotency-key"] || null;
    const { status, body } = await withTransaction(async (client) => {
      const cached = await checkIdempotency(client, idempotencyKey, req.shopId);
      if (cached) return { status: cached.response_status, body: cached.response_body };

      let bookingPayload = req.body;
      // Before the overlap and capacity checks, so they see the real length.
      await fixGiftCardDurations(client, req.shopId, bookingPayload);
      if (!["admin", "super_admin", "frontdesk"].includes(req.user.role)) {
        delete bookingPayload.allow_unavailable;
        delete bookingPayload.allow_overtime;
      }
      if (req.user.role === "client") {
        if (!req.user.clientId) {
          throw new SelfBookingNotAllowedError("no_client_id");
        }
        bookingPayload = await sanitizeClientBookingPayload(
          client,
          req.body,
          req.shopId,
          req.user.clientId,
        );
      }

      await assertNoNewOverlaps(client, req.shopId, bookingPayload);
      // Repeats (a series, or the repeat-booking dialog's dates) aren't
      // checked, nor client portal bookings yet.
      if (req.user.role !== "client" && !bookingPayload.recurrence && !Array.isArray(bookingPayload.instance_starts)) {
        await assertCapacity(client, req.shopId, bookingPayload);
      }

      const { firstAppointmentId, validClientId } = await createAppointmentSeries(
        client,
        bookingPayload,
        req.shopId,
      );

      // Booked from the waitlist: that entry is booked now.
      const waitlistEntryId = req.user.role !== "client" && safeUUID(req.body.waitlist_entry_id);
      if (waitlistEntryId) await markBooked(client, req.shopId, waitlistEntryId, firstAppointmentId);

      let newBalance = 0;
      if (validClientId) {
        newBalance = await recalculateClientBalance(client, validClientId);
      }

      const versionRes = await client.query("SELECT version FROM appointments WHERE id = $1", [firstAppointmentId]);
      const responseBody = {
        id: firstAppointmentId,
        version: versionRes.rows[0] ? Number(versionRes.rows[0].version) : null,
        success: true,
        new_balance: newBalance,
      };
      await saveIdempotency(client, idempotencyKey, req.shopId, 200, responseBody);
      return { status: 200, body: responseBody };
    });
    res.status(status).json(body);
  }, { log: "Create Appointment Error:", message: "Failed to create appointment", mapError: createBookingError }));

  // Clients never edit an appointment directly — confirm/cancel go through
  // the dedicated /api/v1/portal/appointments/:id/{confirm,cancel} routes.
  // Without this, a client JWT could rewrite any appointment in the shop.
  router.put("/:id", authenticateToken, notForStaff, notRoles(["client"], "forbidden"), asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { scope } = req.query;
    const idempotencyKey = req.headers["idempotency-key"] || null;

    // Same overrides as on create: only these roles may book outside working
    // hours (allow_overtime) or skip availability checks (allow_unavailable).
    if (!["admin", "super_admin", "frontdesk"].includes(req.user.role)) {
      delete req.body.allow_unavailable;
      delete req.body.allow_overtime;
    }

    const { status, body } = await withTransaction(async (client) => {
      const cached = await checkIdempotency(client, idempotencyKey, req.shopId);
      if (cached) return { status: cached.response_status, body: cached.response_body };

      const validClientId = safeUUID(req.body.client_id);
      let replacementId = null;
      // Before the paid lock and the checks, so they see the real length.
      await fixGiftCardDurations(client, req.shopId, req.body);

      // A fully paid booking keeps its services, prices, discount, products
      // and status, unless an admin changes it (checkPaidLock).
      const lock = scope === "series" ? "free" : await checkPaidLock(client, req.shopId, id, req.body, req.user.role);
      // Moved, restaffed, given a room or another client: saved as usual, but
      // it stays as paid as it was.
      if (lock === "move") req.body = await pinPaidState(client, req.shopId, id, req.body);
      const paidLock = lock === "move" ? "free" : lock;

      if (scope !== "series" && paidLock === "free") {
        await assertBaseVersion(client, req.shopId, id, req.body);
        await assertNoNewOverlaps(client, req.shopId, req.body, id);
        await assertCapacity(client, req.shopId, req.body, id);
      }

      if (scope === "series") {
        const groupInfo = await getGroupDetails(client, id, req.shopId);
        const isRecurringBody = !!req.body.recurrence;

        if (groupInfo && groupInfo.group_id) {
          // === Case 1: Existing Series (Delete Future & Recreate) ===
          // From this booking on, by whichever is earlier: where it was, or
          // where it's going (moved later, its old slot must go too).
          const idsRes = await client.query(
            `SELECT DISTINCT a.id FROM appointments a
             JOIN appointment_services aps ON a.id = aps.appointment_id
             WHERE a.group_id = $1 AND a.shop_id = $2
               AND aps.start_time >= LEAST($3::timestamptz, (SELECT MIN(start_time) FROM appointment_services WHERE appointment_id = $4))`,
            [groupInfo.group_id, req.shopId, req.body.services[0]?.start_time, id],
          );
          const replacedIds = idsRes.rows.map((r) => r.id);

          // A booking with money on it isn't replaced, for the same reason it
          // isn't deleted: its payments would be left linked to nothing.
          const paidRes = await client.query(
            "SELECT appointment_id FROM transactions WHERE appointment_id = ANY($1) LIMIT 1",
            [replacedIds],
          );
          if (paidRes.rows.length > 0) {
            throw new HttpError(409, { error: "series_has_payments", appointment_id: paidRes.rows[0].appointment_id });
          }

          await releaseBookingExtras(client, replacedIds);
          await client.query("DELETE FROM appointments WHERE id = ANY($1) AND shop_id = $2", [replacedIds, req.shopId]);

          // createAppointmentSeries will create new rows.
          // These rows default to reminder_sent = false automatically via DB schema.
          const { firstAppointmentId } = await createAppointmentSeries(
            client,
            { ...req.body, group_id_override: groupInfo.group_id },
            req.shopId,
          );
          // This booking is one of the rows replaced: the caller carries on with its new id.
          replacementId = firstAppointmentId;
        } else if (isRecurringBody) {
          // === Case 2: Convert Single -> Series (Update Current & Fill Future) ===
          const newGroupId = crypto.randomUUID();
          const recurrenceRule = JSON.stringify(req.body.recurrence);

          // 1. Update the CURRENT appointment (the 'Single' one)
          // We use performSingleUpdate to handle services/products/basic info
          await performSingleUpdate(client, id, req.shopId, req.body);

          // 2. Assign the new Group ID, Recurrence Rule to it and RESET reminder_sent
          await client.query(
            `UPDATE appointments 
               SET group_id = $1, recurrence = $2, email_reminder_sent = false 
               WHERE id = $3 AND shop_id = $4`,
            [newGroupId, recurrenceRule, id, req.shopId],
          );

          // 3. Create the REST of the series
          // The duplicate check in createAppointmentSeries will see the current appointment
          // (which we just updated) and skip creating a duplicate for today,
          // then proceed to create the future ones.
          await createAppointmentSeries(
            client,
            { ...req.body, group_id_override: newGroupId },
            req.shopId,
          );
        }
      } else if (paidLock === "notes") {
        await assertBaseVersion(client, req.shopId, id, req.body);
        await updatePaidNotes(client, id, req.shopId, req.body);
      } else {
        // === Case 3: Single Update ===
        await performSingleUpdate(client, id, req.shopId, req.body);

        // Reset flag to ensure that if the time was moved, a new reminder can trigger
        await client.query(
          `UPDATE appointments SET email_reminder_sent = false WHERE id = $1 AND shop_id = $2`,
          [id, req.shopId],
        );
      }

      let newBalance = 0;
      if (validClientId) {
        newBalance = await recalculateClientBalance(client, validClientId);
      }

      const versionRes = await client.query("SELECT version FROM appointments WHERE id = $1 AND shop_id = $2", [replacementId || id, req.shopId]);
      const responseBody = {
        ...(replacementId ? { id: replacementId } : {}),
        success: true,
        new_balance: newBalance,
        version: versionRes.rows[0] ? Number(versionRes.rows[0].version) : null,
      };
      await saveIdempotency(client, idempotencyKey, req.shopId, 200, responseBody);
      return { status: 200, body: responseBody };
    });
    res.status(status).json(body);
  }, { log: "Update Appointment Error:", message: "Update failed", mapError: bookingError }));

  // Staff-side quick cancel (soft — the appointment stays for history/reporting,
  // only its status changes). Completed ones too: it's what a booking with
  // payments gets instead of being deleted (payments stay, as credit). Deliberately separate from the general PUT
  // endpoint: that one requires resending the full services/products arrays or
  // it wipes them out, which is overkill for a one-click "cancel" action from a
  // summary view that doesn't have that data loaded. Mirrors the client
  // portal's own cancel endpoint, plus releasing any redeemed package visit
  // (the portal one doesn't — a pre-existing gap there, left alone since the
  // client portal is a separate, not-yet-shipped feature).
  router.post("/:id/cancel", authenticateToken, notForStaff, notForClients, asyncHandler(async (req, res) => {
    const { id } = req.params;
    const newBalance = await withTransaction(async (client) => {
      const check = await client.query(
        `SELECT client_id FROM appointments
         WHERE id = $1 AND shop_id = $2 AND status <> 'cancelled'`,
        [id, req.shopId],
      );
      if (check.rows.length === 0) {
        throw new HttpError(404, { error: "Appointment not found or cannot be cancelled" });
      }
      const clientId = check.rows[0].client_id;

      await client.query("UPDATE appointments SET status = 'cancelled' WHERE id = $1", [id]);
      await releasePackageUsage(client, [id]);
      await client.query(
        `UPDATE product_inventory pi
         SET stock_quantity = pi.stock_quantity + ps.quantity
         FROM product_sales ps
         WHERE ps.inventory_id = pi.id AND ps.appointment_id = $1`,
        [id],
      );
      await client.query("DELETE FROM product_sales WHERE appointment_id = $1", [id]);

      return clientId ? await recalculateClientBalance(client, clientId) : undefined;
    });
    res.json({ success: true, new_balance: newBalance });
  }, { log: "Staff appointment cancel error:" }));

  // Before bookings' rows are removed: package visits go back to the package,
  // and products sold on them back into stock.
  const releaseBookingExtras = async (client, appointmentIds) => {
    await releasePackageUsage(client, appointmentIds);
    await client.query(
      `UPDATE product_inventory pi
       SET stock_quantity = pi.stock_quantity + ps.quantity
       FROM product_sales ps
       WHERE ps.inventory_id = pi.id AND ps.appointment_id = ANY($1)`,
      [appointmentIds],
    );
    await client.query("DELETE FROM product_sales WHERE appointment_id = ANY($1)", [appointmentIds]);
  };

  // Keeps a copy of bookings about to be deleted, for the admins' log (see
  // migration 0009). Time blocks aren't bookings, so they aren't kept.
  const logDeletedAppointments = (client, ids, req, reason) =>
    client.query(
      `INSERT INTO deleted_appointments
         (shop_id, appointment_id, group_id, client_id, client_name, client_phone, status, start_time,
          services, products, total, internal_notes, booking_notes, booked_at,
          deleted_by_user_id, deleted_by_name, reason)
       SELECT a.shop_id, a.id, a.group_id, a.client_id,
              TRIM(COALESCE(c.last_name, '') || ' ' || COALESCE(c.first_name, '')), c.phone, a.status,
              (SELECT MIN(start_time) FROM appointment_services WHERE appointment_id = a.id),
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object(
                         'service', s.name, 'variation', aps.variation_name, 'staff', st.name, 'room', rm.name,
                         'start_time', aps.start_time,
                         'duration_minutes', COALESCE(aps.duration_override, s.duration_minutes),
                         'price', COALESCE(aps.price_override, s.price, 0)
                       ) ORDER BY aps.start_time)
                FROM appointment_services aps
                LEFT JOIN services s ON s.id = aps.service_id
                LEFT JOIN staff st ON st.id = aps.staff_id
                LEFT JOIN rooms rm ON rm.id = aps.room_id
                WHERE aps.appointment_id = a.id), '[]'::jsonb),
              COALESCE((
                SELECT jsonb_agg(jsonb_build_object('product', p.name, 'quantity', ps.quantity, 'price', ps.total_price))
                FROM product_sales ps
                LEFT JOIN product_inventory pi ON pi.id = ps.inventory_id
                LEFT JOIN products p ON p.id = pi.product_id
                WHERE ps.appointment_id = a.id), '[]'::jsonb),
              GREATEST(0,
                ${appointmentCostSql("a.id")}),
              a.internal_notes, a.booking_notes, a.booked_at,
              $3, $4, $5
       FROM appointments a
       LEFT JOIN clients c ON c.id = a.client_id
       WHERE a.id = ANY($1) AND a.shop_id = $2 AND NOT COALESCE(a.is_block, false)`,
      [ids, req.shopId, req.user.userId || null, req.user.username || null, reason],
    );

  router.delete("/:id", authenticateToken, notForStaff, asyncHandler(async (req, res) => {
    const { id } = req.params;
    const { scope } = req.query;
    const idempotencyKey = req.headers["idempotency-key"] || null;

    const { status, body } = await withTransaction(async (client) => {
      const cached = await checkIdempotency(client, idempotencyKey, req.shopId);
      if (cached) return { status: cached.response_status, body: cached.response_body };

      // Look up the client now — the row won't exist to query after deletion.
      const affectedClientRes = await client.query(
        "SELECT client_id FROM appointments WHERE id = $1 AND shop_id = $2",
        [id, req.shopId],
      );
      // Already gone (deleted on another device, or a replayed offline delete):
      // the outcome the caller wants, so report success rather than an error.
      // Answered through HttpError so the transaction rolls back and nothing
      // is kept for this idempotency key (as before).
      if (affectedClientRes.rows.length === 0) {
        throw new HttpError(200, { success: true, already_deleted: true });
      }
      const affectedClientId = affectedClientRes.rows[0]?.client_id || null;

      // Collect the appointment ids being deleted so product stock can be restored
      let deletedIds = [id];
      let groupInfo = null;
      if (scope === "series") {
        groupInfo = await getGroupDetails(client, id, req.shopId);
        if (groupInfo && groupInfo.group_id) {
          const idsRes = await client.query(
            `SELECT DISTINCT a.id FROM appointments a
             JOIN appointment_services aps ON a.id = aps.appointment_id
             WHERE a.group_id = $1 AND a.shop_id = $2 AND aps.start_time >= $3`,
            [groupInfo.group_id, req.shopId, groupInfo.start_time],
          );
          deletedIds = idsRes.rows.map((r) => r.id);
        }
      }

      // A booking with money on it (payments, refunds, write-offs, package or
      // membership visits) isn't deleted — its payments would be left linked
      // to nothing. It can be cancelled instead (POST /:id/cancel), which
      // keeps them; what was paid then counts as the client's credit.
      const paidRes = await client.query(
        "SELECT appointment_id FROM transactions WHERE appointment_id = ANY($1) LIMIT 1",
        [deletedIds],
      );
      if (paidRes.rows.length > 0) {
        throw new HttpError(409, { error: "has_payments", appointment_id: paidRes.rows[0].appointment_id });
      }

      const reason = String(req.body?.reason || "").trim().slice(0, 500) || null;
      await logDeletedAppointments(client, deletedIds, req, reason);
      await releaseBookingExtras(client, deletedIds);

      if (scope === "series" && groupInfo && groupInfo.group_id) {
        await client.query(
          `DELETE FROM appointments WHERE id = ANY($1) AND shop_id = $2`,
          [deletedIds, req.shopId],
        );
      } else {
        await client.query(
          "DELETE FROM appointments WHERE id = $1 AND shop_id = $2",
          [id, req.shopId],
        );
      }

      let newBalance;
      if (affectedClientId) {
        newBalance = await recalculateClientBalance(client, affectedClientId);
      }

      const responseBody = { success: true, new_balance: newBalance };
      await saveIdempotency(client, idempotencyKey, req.shopId, 200, responseBody);
      return { status: 200, body: responseBody };
    });
    res.status(status).json(body);
  }));

  router.post("/swap", authenticateToken, notForStaff, asyncHandler(async (req, res) => {
    const { appointment1_id, appointment2_id } = req.body;
    if (!appointment1_id || !appointment2_id)
      return res.status(400).json({ error: "Two appointment IDs required" });

    await withTransaction(async (client) => {
      const q1 = await client.query(
        `SELECT * FROM appointment_services WHERE appointment_id = $1 AND shop_id = $2 ORDER BY id`,
        [appointment1_id, req.shopId],
      );
      const q2 = await client.query(
        `SELECT * FROM appointment_services WHERE appointment_id = $1 AND shop_id = $2 ORDER BY id`,
        [appointment2_id, req.shopId],
      );

      const s1 = q1.rows;
      const s2 = q2.rows;

      // A swap moves staff and times, which a paid booking may change, but
      // also each line's price and variation, which it may not: front desk
      // swaps a paid booking only when those are the same on both sides.
      if (!mayEditPaid(req.user.role)) {
        const paid = await client.query(
          "SELECT 1 FROM appointments WHERE id = ANY($1::uuid[]) AND shop_id = $2 AND payment_status = 'paid' LIMIT 1",
          [[appointment1_id, appointment2_id], req.shopId],
        );
        const cents = (v) => (v == null ? null : Math.round(Number(v) * 100));
        const samePaid =
          s1.length === s2.length &&
          s1.every((a, i) => {
            const b = s2[i];
            return cents(a.price_override) === cents(b.price_override) && cents(a.list_price) === cents(b.list_price) && (a.variation_name || null) === (b.variation_name || null);
          });
        if (paid.rows.length && !samePaid) throw new HttpError(409, { error: "paid_locked" });
      }

      for (let i = 0; i < s1.length && i < s2.length; i++) {
        // variation_name travels with the rest of the swapped bundle (same
        // reasoning as list_price/price_override/duration_override above) —
        // service_id doesn't change, only which appointment this row's
        // time/price/duration/variation is now attached to.
        await client.query(
          `UPDATE appointment_services SET start_time=$1, staff_id=$2, duration_override=$3, price_override=$4, list_price=$6, variation_name=$7, combo_service_id=$8, room_id=$9 WHERE id=$5`,
          [
            s2[i].start_time,
            s2[i].staff_id,
            s2[i].duration_override,
            s2[i].price_override,
            s1[i].id,
            s2[i].list_price,
            s2[i].variation_name,
            s2[i].combo_service_id,
            s2[i].room_id,
          ],
        );
        await client.query(
          `UPDATE appointment_services SET start_time=$1, staff_id=$2, duration_override=$3, price_override=$4, list_price=$6, variation_name=$7, combo_service_id=$8, room_id=$9 WHERE id=$5`,
          [
            s1[i].start_time,
            s1[i].staff_id,
            s1[i].duration_override,
            s1[i].price_override,
            s2[i].id,
            s1[i].list_price,
            s1[i].variation_name,
            s1[i].combo_service_id,
            s1[i].room_id,
          ],
        );
      }
    });
    res.json({ success: true });
  }, { message: "Swap failed" }));

  router.post("/:id/resolve-debt", authenticateToken, requireShopAdminAccess, asyncHandler(async (req, res) => {
    const id = safeUUID(req.params.id);
    const how = parseDebtResolution(req.body);
    if (!id || !how) return res.status(400).json({ error: "mode must be payment (with payment_method) or write_off" });
    const day = paidOn(req.body, how.type);
    if (day === undefined) return res.status(400).json({ error: "invalid_paid_on" });
    const note = String(req.body.note || "").trim().slice(0, 500) || null;
    const result = await withTransaction(async (db) => {
      const apptRes = await db.query(
        `SELECT a.id, a.client_id,
                ${appointmentCostSql("a.id")} AS cost,
                ${appointmentPaidSql("a.id")} AS paid
         FROM appointments a
         WHERE a.id = $1 AND a.shop_id = $2 AND a.status NOT IN ('cancelled', 'no-show')
         FOR UPDATE OF a`,
        [id, req.shopId],
      );
      const appt = apptRes.rows[0];
      if (!appt) throw new HttpError(404, { error: "Appointment not found or cancelled" });
      const owed = Math.round((Number(appt.cost) - Number(appt.paid)) * 100) / 100;
      if (!(owed > 0)) throw new HttpError(409, { error: "nothing_owed" });
      // All of it, or part (`amount`), never more than what's owed.
      const amount = settleAmount(req.body, owed);
      if (amount === null) throw new HttpError(400, { error: "invalid_amount", owed });
      if (amount > owed + 0.001) throw new HttpError(400, { error: "exceeds_owed", owed });
      const paidNow = Math.round((Number(appt.paid) + amount) * 100) / 100;
      const fullyPaid = paidNow >= Number(appt.cost) - 0.01;
      await db.query(
        `INSERT INTO transactions (appointment_id, client_id, amount, payment_method, transaction_type, shop_id, reason, created_by_user_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, COALESCE($9::date + LOCALTIME, NOW()))`,
        [id, appt.client_id, amount, how.method, how.type, req.shopId, note, String(req.user.userId || ""), day],
      );
      await db.query(
        `UPDATE appointments SET payment_status = $1, deposit_amount = $2, updated_at = NOW() WHERE id = $3`,
        [fullyPaid ? "paid" : "partial", fullyPaid ? Number(appt.cost) : paidNow, id],
      );
      const balance = appt.client_id ? await recalculateClientBalance(db, appt.client_id) : 0;
      return { success: true, amount, remaining: Math.round((owed - amount) * 100) / 100, new_balance: balance };
    });
    res.json(result);
  }, { log: "Resolve appointment debt error:" }));

  // After money is taken back or moved, the booking's stored "paid" state
  // follows what its payments now add up to (the calendar's hover card and the
  // client portal read it): paid in full, part of it, or nothing. Its status
  // (completed etc.) is left alone. Answers the new state and the net paid.
  const refreshPaymentState = async (client, id) => {
    const { rows } = await client.query(
      `SELECT ${appointmentCostSql("$1")} AS cost, ${appointmentPaidSql("$1")} AS paid`,
      [id],
    );
    const cost = round2(Number(rows[0].cost));
    const paid = round2(Number(rows[0].paid));
    const state = paid <= 0.005 ? "unpaid" : paid >= cost - 0.01 ? "paid" : "partial";
    await client.query(
      "UPDATE appointments SET payment_status = $1, deposit_amount = $2, updated_at = NOW() WHERE id = $3",
      [state, Math.max(0, paid), id],
    );
    return { payment_status: state, net_paid: paid };
  };

  // What was paid on a booking by each way of paying, net of refunds, and the
  // way of its latest payment still standing: the refund and "change the way
  // of paying" dialogs start on it, since that's usually the one picked wrong.
  router.get(
    "/:id/payment-methods",
    authenticateToken,
    asyncHandler(async (req, res) => {
      if (!canSellExtras(req.user)) return res.status(403).json({ error: "Not authorized" });
      const id = safeUUID(req.params.id);
      if (!id) return res.status(404).json({ error: "Appointment not found" });
      const found = await pool.query("SELECT 1 FROM appointments WHERE id = $1 AND shop_id = $2", [id, req.shopId]);
      if (!found.rows.length) return res.status(404).json({ error: "Appointment not found" });
      const { rows } = await pool.query(
        `SELECT payment_method AS method, ROUND(SUM(amount), 2)::float AS net,
                MAX(created_at) FILTER (WHERE amount > 0) AS last_paid_at
         FROM transactions WHERE appointment_id = $1 AND payment_method = ANY($2)
         GROUP BY payment_method`,
        [id, MONEY_METHODS],
      );
      const standing = rows.filter((r) => r.net > 0.005);
      const last = [...standing].sort((a, b) => new Date(b.last_paid_at) - new Date(a.last_paid_at))[0];
      res.json({
        methods: standing.map((r) => ({ method: r.method, net: r.net })),
        last_method: last?.method || null,
      });
    }),
  );

  // A refund is an ordinary negative-amount transaction — every revenue/debt/
  // balance query already sums `amount`, so this nets out correctly everywhere
  // (Financials, Daily Report, client balance) with no other changes needed.
  router.post(
    "/:id/refund",
    authenticateToken,
    asyncHandler(async (req, res) => {
      if (!canSellExtras(req.user)) {
        return res.status(403).json({ error: "Not authorized to issue refunds" });
      }
      const { id } = req.params;
      const { amount, payment_method, reason } = req.body;
      const refundAmount = round2(Number(amount));
      if (!refundAmount || refundAmount <= 0) {
        return res.status(400).json({ error: "amount must be a positive number" });
      }
      if (!MONEY_METHODS.includes(payment_method)) {
        return res.status(400).json({ error: "Invalid payment_method" });
      }
      if (!reason?.trim()) {
        return res.status(400).json({ error: "A reason is required" });
      }

      const result = await withTransaction(async (client) => {
        const apptRes = await client.query(
          `SELECT client_id FROM appointments WHERE id = $1 AND shop_id = $2 FOR UPDATE`,
          [id, req.shopId],
        );
        if (apptRes.rows.length === 0) throw new HttpError(404, { error: "Appointment not found" });
        const clientId = apptRes.rows[0].client_id;

        // Cap at what's currently net-collected on this appointment (already
        // nets out any prior refunds, since those are negative rows too).
        const netPaidRes = await client.query(
          `SELECT COALESCE(SUM(amount), 0) AS net_paid FROM transactions WHERE appointment_id = $1`,
          [id],
        );
        const netPaid = Number(netPaidRes.rows[0].net_paid);
        if (refundAmount > netPaid + 0.001) {
          throw new HttpError(400, { error: "exceeds_amount_paid", net_paid: round2(netPaid) });
        }

        await client.query(
          `INSERT INTO transactions
            (appointment_id, client_id, amount, payment_method, transaction_type, reason, created_by_user_id, shop_id, created_at)
           VALUES ($1, $2, $3, $4, 'refund', $5, $6, $7, NOW())`,
          [id, clientId, -refundAmount, payment_method, reason.trim(), req.user.username, req.shopId],
        );

        const state = await refreshPaymentState(client, id);
        const newBalance = clientId ? await recalculateClientBalance(client, clientId) : 0;
        return { ...state, new_balance: newBalance };
      });
      res.json({ success: true, ...result });
    }),
  );

  // A payment recorded the wrong way (card instead of cash, say) is moved to
  // the right one in one step: a refund the wrong way and the same amount paid
  // the right way, together, with the same reason on both. What the booking
  // was paid in all doesn't change; the daily report and the cash/card
  // filters then count it the right way.
  router.post(
    "/:id/change-payment-method",
    authenticateToken,
    asyncHandler(async (req, res) => {
      if (!canSellExtras(req.user)) {
        return res.status(403).json({ error: "Not authorized to change payments" });
      }
      const id = safeUUID(req.params.id);
      if (!id) return res.status(404).json({ error: "Appointment not found" });
      const { from_method, to_method, note } = req.body;
      const amount = round2(Number(req.body.amount));
      if (!amount || amount <= 0) return res.status(400).json({ error: "amount must be a positive number" });
      if (!MONEY_METHODS.includes(from_method) || !MONEY_METHODS.includes(to_method) || from_method === to_method) {
        return res.status(400).json({ error: "Invalid payment methods" });
      }

      const result = await withTransaction(async (client) => {
        const apptRes = await client.query(
          "SELECT client_id FROM appointments WHERE id = $1 AND shop_id = $2 FOR UPDATE",
          [id, req.shopId],
        );
        if (apptRes.rows.length === 0) throw new HttpError(404, { error: "Appointment not found" });
        const clientId = apptRes.rows[0].client_id;
        // Only what was really paid the wrong way can move.
        const { rows } = await client.query(
          "SELECT COALESCE(SUM(amount), 0) AS net FROM transactions WHERE appointment_id = $1 AND payment_method = $2",
          [id, from_method],
        );
        const paidThatWay = round2(Number(rows[0].net));
        if (amount > paidThatWay + 0.001) {
          throw new HttpError(400, { error: "exceeds_paid_with_method", paid: paidThatWay });
        }
        // Stored as text for the reports and logs, in the shop's language.
        const NAMES = { cash: "Μετρητά", CASH: "CASH", card: "Κάρτα", "bank-transfer": "Τραπεζική μεταφορά" };
        const reason = `Αλλαγή τρόπου πληρωμής: ${NAMES[from_method]} → ${NAMES[to_method]}${note?.trim() ? ` · ${note.trim()}` : ""}`;
        const insert = (value, method, type) =>
          client.query(
            `INSERT INTO transactions
              (appointment_id, client_id, amount, payment_method, transaction_type, reason, created_by_user_id, shop_id, created_at)
             VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
            [id, clientId, value, method, type, reason, req.user.username, req.shopId],
          );
        await insert(-amount, from_method, "refund");
        await insert(amount, to_method, "payment");
        const state = await refreshPaymentState(client, id);
        const newBalance = clientId ? await recalculateClientBalance(client, clientId) : 0;
        return { ...state, new_balance: newBalance };
      });
      res.json({ success: true, ...result });
    }),
  );

  // A manual checkout price change: new_total is what the appointment, together
  // with any same-day ones paid with it (also_appointment_ids), now costs,
  // products included. Their services share the difference proportionally
  // (the same largest-remainder split the discount engine uses). The new price
  // replaces any discount on them, so it's what every later load and save sees.
  // It logs the before/after + reason for the admin report — it isn't a money
  // movement by itself, so it doesn't create a transaction, only an audit row.
  router.post(
    "/:id/price-change",
    authenticateToken,
    asyncHandler(async (req, res) => {
      if (!canSellExtras(req.user)) {
        return res.status(403).json({ error: "Not authorized to change prices" });
      }
      const { id } = req.params;
      const { new_total, reason, also_appointment_ids } = req.body;
      const newTotal = round2(Number(new_total));
      if (new_total == null || Number.isNaN(newTotal) || newTotal < 0) {
        return res.status(400).json({ error: "new_total must be a non-negative number" });
      }
      if (!reason?.trim()) {
        return res.status(400).json({ error: "A reason is required" });
      }
      const others = Array.isArray(also_appointment_ids) ? also_appointment_ids.map(safeUUID) : [];
      if (others.includes(null)) return res.status(400).json({ error: "Invalid also_appointment_ids" });
      const ids = [...new Set([id, ...others])];

      const result = await withTransaction(async (client) => {
        const apptRes = await client.query(
          `SELECT id, client_id, status FROM appointments WHERE id = ANY($1) AND shop_id = $2 ORDER BY id FOR UPDATE`,
          [ids, req.shopId],
        );
        const main = apptRes.rows.find((a) => a.id === id);
        if (!main || apptRes.rows.length !== ids.length) throw new HttpError(404, { error: "Appointment not found" });
        if (apptRes.rows.some((a) => a.client_id !== main.client_id)) {
          throw new HttpError(400, { error: "Appointments belong to different clients" });
        }
        if (apptRes.rows.some((a) => a.status === "completed")) {
          throw new HttpError(400, { error: "appointment_completed" });
        }
        const clientId = main.client_id;

        const svcRes = await client.query(
          `SELECT id, appointment_id, COALESCE(price_override, 0) AS price
           FROM appointment_services WHERE appointment_id = ANY($1)
           ORDER BY array_position($1::uuid[], appointment_id), start_time`,
          [ids],
        );
        if (!svcRes.rows.some((r) => r.appointment_id === id)) throw new HttpError(400, { error: "no_services_to_adjust" });

        const productsRes = await client.query(
          `SELECT appointment_id, COALESCE(SUM(total_price), 0) AS total
           FROM product_sales WHERE appointment_id = ANY($1) GROUP BY appointment_id`,
          [ids],
        );
        const productsOf = new Map(productsRes.rows.map((r) => [r.appointment_id, Number(r.total)]));
        const productsTotal = round2([...productsOf.values()].reduce((a, b) => a + b, 0));
        const servicesTarget = round2(newTotal - productsTotal);
        if (servicesTarget < 0) throw new HttpError(400, { error: "below_products", products: productsTotal });

        const amounts = svcRes.rows.map((r) => Number(r.price));
        const delta = round2(servicesTarget - round2(amounts.reduce((a, b) => a + b, 0)));

        // No existing price to proportion an increase against (e.g. a comped
        // €0 visit) — put the entire difference on the last block rather than
        // silently doing nothing.
        const allocs = delta === 0 ? amounts.map(() => 0) : allocate(amounts, Math.abs(delta));
        const noPriceYet = delta > 0 && amounts.every((a) => a <= 0);
        const prices = amounts.map((amount, i) =>
          noPriceYet
            ? (i === amounts.length - 1 ? servicesTarget : 0)
            : round2(amount + (delta > 0 ? allocs[i] : -allocs[i])),
        );
        if (delta !== 0) {
          for (let i = 0; i < svcRes.rows.length; i++) {
            await client.query(
              `UPDATE appointment_services SET price_override = $1, list_price = $1 WHERE id = $2`,
              [prices[i], svcRes.rows[i].id],
            );
          }
          await client.query(
            // The products' prices become what they were charged: their own
            // discounts are in that already.
            `UPDATE product_sales SET list_total = total_price, line_discount_type = NULL, line_discount_value = NULL WHERE appointment_id = ANY($1)`,
            [ids],
          );
        }

        const totals = {};
        for (const apptId of ids) {
          const of = (list) =>
            round2(list.reduce((sum, value, i) => (svcRes.rows[i].appointment_id === apptId ? sum + value : sum), 0));
          const products = productsOf.get(apptId) || 0;
          const oldApptTotal = round2(of(amounts) + products);
          const newApptTotal = round2(of(prices) + products);
          totals[apptId] = newApptTotal;
          const changed = newApptTotal !== oldApptTotal;

          if (changed || apptId === id) {
            await client.query(
              `INSERT INTO price_adjustments
                (appointment_id, shop_id, old_total, new_total, reason, created_by_user_id, created_at)
               VALUES ($1, $2, $3, $4, $5, $6, NOW())`,
              [apptId, req.shopId, oldApptTotal, newApptTotal, reason.trim(), req.user.username],
            );
            // The note also goes in the appointment's notes (the booking dialog's
            // sidebar, hover card), on a line of its own, whatever the new total.
            await client.query(
              `UPDATE appointments
               SET booking_notes = CASE WHEN COALESCE(TRIM(booking_notes), '') = '' THEN $1 ELSE booking_notes || E'\n' || $1 END
               WHERE id = $2 AND shop_id = $3`,
              [reason.trim(), apptId, req.shopId],
            );
          }
          if (changed) {
            await client.query(
              `UPDATE appointments
               SET discount_type = NULL, discount_value = NULL, discount_scope = NULL,
                   discount_code_id = NULL, discount_code_name = NULL, discount_amount = 0
               WHERE id = $1 AND shop_id = $2`,
              [apptId, req.shopId],
            );
          }
        }

        let newBalance = 0;
        if (clientId) newBalance = await recalculateClientBalance(client, clientId);

        // Returned so the client can display the new per-service prices
        // exactly as computed here, instead of re-deriving the same split
        // client-side and risking drift from this endpoint's rounding.
        const updatedServices = await client.query(
          `SELECT service_id, staff_id, start_time, duration_override, price_override, persons
           FROM appointment_services WHERE appointment_id = $1 ORDER BY start_time`,
          [id],
        );
        const updatedProducts = await client.query(
          `SELECT inventory_id AS product_id, staff_id, quantity, ROUND(total_price / NULLIF(quantity, 0), 2) AS price
           FROM product_sales WHERE appointment_id = $1`,
          [id],
        );

        return {
          success: true,
          new_balance: newBalance,
          new_total: newTotal,
          totals,
          discount_cleared: delta !== 0,
          services: updatedServices.rows,
          products: updatedProducts.rows,
          // The dialog stays open to charge next, and saves with these.
          ...(await client.query("SELECT version, booking_notes FROM appointments WHERE id = $1", [id])).rows[0],
        };
      });
      res.json(result);
    }),
  );

  // Use one visit of a package for a service line of this appointment.
  router.post("/:id/package-redemptions", authenticateToken, notForStaff, notForClients, asyncHandler(async (req, res) => {
    const packageId = safeUUID(req.body.client_package_id);
    if (!packageId) return res.status(400).json({ error: "client_package_id is required" });
    const result = await withTransaction(async (client) => {
      const apptRes = await client.query(
        "SELECT id, client_id, status FROM appointments WHERE id = $1 AND shop_id = $2 AND is_block = false FOR UPDATE",
        [req.params.id, req.shopId],
      );
      const appt = apptRes.rows[0];
      if (!appt || !appt.client_id) throw new HttpError(404, { error: "Appointment not found" });
      const apptStatusBefore = appt.status;
      const fail = (code, msg) => {
        throw new HttpError(code, { error: msg });
      };

      const pkgRes = await client.query(
        "SELECT * FROM client_packages WHERE id = $1 AND shop_id = $2 AND client_id = $3 FOR UPDATE",
        [packageId, req.shopId, appt.client_id],
      );
      const pkg = pkgRes.rows[0];
      if (!pkg) fail(404, "Package not found for this client");
      if (pkg.status !== "active") fail(400, "This package is cancelled");
      if (pkg.expires_at && new Date(pkg.expires_at) < new Date()) fail(400, "This package has expired");
      const usedRes = await client.query("SELECT COUNT(*)::int AS n FROM package_usage WHERE client_package_id = $1", [pkg.id]);
      if (usedRes.rows[0].n >= pkg.total_visits) fail(400, "No visits left on this package");

      const lines = await client.query(
        `SELECT COALESCE(price_override, (SELECT price FROM services WHERE id = $2)) AS price
         FROM appointment_services WHERE appointment_id = $1 AND service_id = $2 ORDER BY id`,
        [appt.id, pkg.service_id],
      );
      const already = await client.query(
        "SELECT COUNT(*)::int AS n FROM package_usage WHERE appointment_id = $1 AND service_id = $2",
        [appt.id, pkg.service_id],
      );
      if (already.rows[0].n >= lines.rows.length) {
        fail(400, "This appointment has no uncovered occurrence of that service");
      }
      const amount = Number(lines.rows[already.rows[0].n].price);

      const txn = await client.query(
        `INSERT INTO transactions (appointment_id, client_id, amount, payment_method, transaction_type, shop_id, created_at)
         VALUES ($1, $2, $3, 'package', 'payment', $4, NOW()) RETURNING id`,
        [appt.id, appt.client_id, amount, req.shopId],
      );
      await client.query(
        `INSERT INTO package_usage (client_package_id, appointment_id, service_id, amount, transaction_id, used_at)
         VALUES ($1, $2, $3, $4, $5, NOW())`,
        [pkg.id, appt.id, pkg.service_id, amount, txn.rows[0].id],
      );

      const totals = await client.query(
        `SELECT
           ${appointmentCostSql("$1")} AS total_price,
           ${appointmentPaidSql("$1")} AS paid`,
        [appt.id],
      );
      const fullyPaid = Number(totals.rows[0].paid) >= Number(totals.rows[0].total_price) - 0.01;
      await client.query(
        `UPDATE appointments
         SET payment_status = $1,
             status = CASE WHEN status = 'completed' THEN 'completed' ELSE $2 END
         WHERE id = $3 AND shop_id = $4`,
        [fullyPaid ? "paid" : "partial", fullyPaid ? "completed" : "confirmed", appt.id, req.shopId],
      );

      const newBalance = await recalculateClientBalance(client, appt.client_id);
      return {
        success: true,
        new_balance: newBalance,
        amount,
        status: apptStatusBefore === "completed" || fullyPaid ? "completed" : "confirmed",
        payment_status: fullyPaid ? "paid" : "partial",
      };
    });
    res.json(result);
  }));

  return router;
};
