// Making and changing bookings: series, edits, and the checks around them
// (staff availability, discounts, self-booking, overlaps, places, versions).
const { applyDiscount, productLineTotal, lineDiscountOf } = require("../discounts");
const { HttpError } = require("../http");
const { safeUUID } = require("./common");
const { recalculateClientBalance } = require("./balances");
const { releasePackageUsage } = require("./packages");
const { workingRangesOn } = require("./staffSchedule");
const { freeStartTimes } = require("./availability");

// A product's seller (who earns its product commission): the one the screen
// picked, none when it sent none, or `fallback` from a screen that doesn't send
// it (older ones, queued offline writes).
const sellerOf = (prod, fallback) =>
  Object.prototype.hasOwnProperty.call(prod, "staff_id") ? safeUUID(prod.staff_id) : safeUUID(fallback);
// In a product_sales INSERT whose $3 is the seller and $7 the shop: a seller
// from another shop is stored as none.
const SELLER_IN_SHOP = "(SELECT _st.id FROM staff _st WHERE _st.id = $3::uuid AND _st.shop_id = $7)";

// What a row `aps` of a redemption or package service `r` stands for, as priced
// now: the variation of the redeemed service `b` with the redemption's booked
// length (90 minutes of ΕΞΑΓΥΡΩΣΗ HOLISTIC is HOLISTIC's 1,5-hour), else `b`'s
// main price. Redemptions have no variations of their own, so the length is
// what tells them apart.
const REDEEMED_PRICE_SQL = `COALESCE((SELECT v.price FROM service_variations v
    WHERE v.service_id = b.id AND v.duration_minutes = COALESCE(NULLIF(aps.duration_override, 0), r.duration_minutes)
    ORDER BY v.sort_order, v.id LIMIT 1), b.price)`;

/**
 * A booking's rows that count for the staff bonus as another service (a
 * redemption, or a package's session: services with bonus_service_id) get
 * that service's price, as it is now. `earlier`:
 * { service_id, duration_override, bonus_value } from before an edit; a
 * redemption still on the booking at the same length keeps the value it had
 * (a new length can mean another variation, so it's priced again).
 */
const stampRedemptionValues = async (client, appointmentId, earlier = []) => {
  const kept = earlier.filter((r) => r.bonus_value != null);
  if (kept.length) {
    const { rows } = await client.query(
      "SELECT id, service_id, duration_override FROM appointment_services WHERE appointment_id = $1 AND bonus_value IS NULL ORDER BY start_time, id",
      [appointmentId],
    );
    const sameLength = (a, b) => (Number(a) || 0) === (Number(b) || 0);
    for (const row of rows) {
      const i = kept.findIndex((k) => k.service_id === row.service_id && sameLength(k.duration_override, row.duration_override));
      if (i === -1) continue;
      await client.query("UPDATE appointment_services SET bonus_value = $1 WHERE id = $2", [kept.splice(i, 1)[0].bonus_value, row.id]);
    }
  }
  await client.query(
    `UPDATE appointment_services aps SET bonus_value = ${REDEEMED_PRICE_SQL}
     FROM services r JOIN services b ON b.id = r.bonus_service_id
     WHERE aps.appointment_id = $1 AND aps.service_id = r.id AND aps.bonus_value IS NULL`,
    [appointmentId],
  );
};

const addRecurrenceInterval = (date, freq) => {
  const result = new Date(date);
  if (freq === "Daily") result.setDate(result.getDate() + 1);
  if (freq === "Weekly") result.setDate(result.getDate() + 7);
  if (freq === "Bi-Weekly") result.setDate(result.getDate() + 14);
  if (freq === "Monthly") result.setMonth(result.getMonth() + 1);
  return result;
};

// Thrown by assertStaffAvailable below — an unconditional, no-override
// rejection (distinct from the conflicts_found/force pattern used when
// SAVING new time-off/working-hours over existing appointments).
class StaffUnavailableError extends Error {
  constructor(reason, staffId) {
    super("staff_unavailable");
    this.reason = reason; // "time_off" | "outside_working_hours"
    this.staffId = staffId;
  }
}

// A staff member is required on every service block (each one needs to land
// on a specific person's calendar column) — doesn't apply to time-off
// blocks, which never get appointment_services rows at all.
class MissingStaffError extends Error {
  constructor() {
    super("staff_required");
  }
}

// The same service twice at the same moment with the same therapist: one
// person can't give it twice at once. In a shared place (the sauna) it's two
// people there together, which is fine.
class RepeatedServiceError extends Error {
  constructor(staffId) {
    super("repeated_service");
    this.staffId = staffId;
  }
}
const assertNoRepeatedRows = async (client, shopId, services, isBlock) => {
  if (isBlock || !Array.isArray(services) || services.length < 2) return;
  const seen = new Map();
  for (const svc of services) {
    const staffId = safeUUID(svc.staff_id);
    const serviceId = safeUUID(svc.service_id);
    const start = new Date(svc.start_time).getTime();
    if (!staffId || !serviceId || Number.isNaN(start)) continue;
    const key = `${serviceId}|${staffId}|${start}`;
    seen.set(key, (seen.get(key) || 0) + 1);
  }
  const repeated = [...seen].filter(([, n]) => n > 1).map(([key]) => key.split("|")[1]);
  if (repeated.length === 0) return;
  const places = await sharedPlacesFor(client, shopId, repeated.map((staff_id) => ({ staff_id })));
  const staffId = repeated.find((id) => !places.has(String(id)));
  if (staffId) throw new RepeatedServiceError(staffId);
};

const assertServicesHaveStaff = (services, isBlock) => {
  if (isBlock) return;
  const missing = (services || []).some(
    (svc) => safeUUID(svc.service_id) && !safeUUID(svc.staff_id),
  );
  if (missing) throw new MissingStaffError();
};

// Hard-blocks booking a staff member during their leave/break (staff_time_off)
// or, if they've opted into a configured schedule, outside their weekly
// working hours (staff_working_hours). Staff who never configured working
// hours (working_hours_enabled = false, the default) are unrestricted by that
// second check — only time-off applies to them, exactly as it always has.
// Uses the same timestamptz -> date/time cast convention as the existing
// (pre-existing, working) time-off conflict-check query for consistency.
// allowOvertime (admin, super admin and frontdesk, after confirming in the
// app) skips only the working-hours part: leave and breaks still block.
const assertStaffAvailable = async (client, { staffId, shopId, startTime, durationMinutes, allowOvertime = false }) => {
  if (!staffId) return;
  // Deliberately unconditional, regardless of staff_working_hours now having
  // effective-dated versions: editing an unrelated field on a past
  // appointment (recording a payment, marking a no-show) must never start
  // failing just because a staff member's schedule has since changed, since
  // every save re-validates staffId/start_time/duration whether or not the
  // time itself is being touched. Only future/current-moment bookings need
  // to respect the live schedule.
  if (new Date(startTime).getTime() < Date.now()) return;
  const duration = durationMinutes || 60;

  const timeOff = await client.query(
    `SELECT 1 FROM staff_time_off
     WHERE staff_id = $1 AND shop_id = $2
       AND (
         (type = 'leave' AND $3::timestamptz::date BETWEEN start_date AND end_date)
         OR (type = 'break' AND $3::timestamptz::date = start_date
             AND $3::timestamptz < (start_date + end_time)
             AND ($3::timestamptz + ($4 || ' minutes')::interval) > (start_date + start_time))
       )
     LIMIT 1`,
    [staffId, shopId, startTime, duration],
  );
  if (timeOff.rows.length > 0) throw new StaffUnavailableError("time_off", staffId);
  if (allowOvertime) return;

  const staffRow = await client.query(
    `SELECT working_hours_enabled FROM staff WHERE id = $1 AND shop_id = $2`,
    [staffId, shopId],
  );
  if (!staffRow.rows[0]?.working_hours_enabled) return;

  // The schedule as of the booking's own date (that date's own hours, else
  // the weekly schedule then; see domain/staffSchedule.js). None yet: not
  // restricted.
  const dateRow = await client.query("SELECT ($1::timestamptz)::date::text AS date", [startTime]);
  const shifts = await workingRangesOn(client, staffId, dateRow.rows[0].date);
  if (shifts === null) return;

  const fits = await client.query(
    `SELECT 1 FROM json_to_recordset($3::json) AS r(start_time time, end_time time)
     WHERE $1::timestamptz::time >= r.start_time
       AND ($1::timestamptz + ($2 || ' minutes')::interval)::time <= r.end_time
       AND ($1::timestamptz + ($2 || ' minutes')::interval)::date = $1::timestamptz::date
     LIMIT 1`,
    [startTime, duration, JSON.stringify(shifts)],
  );
  if (fits.rows.length === 0) throw new StaffUnavailableError("outside_working_hours", staffId);
};

const getGroupDetails = async (client, id, shopId) => {
  const res = await client.query(
    "SELECT group_id, (SELECT start_time FROM appointment_services WHERE appointment_id = appointments.id LIMIT 1) as start_time FROM appointments WHERE id = $1 AND shop_id = $2",
    [id, shopId],
  );
  return res.rows[0];
};

// --- HELPER: Discounts ---
class DiscountError extends Error {
  constructor(reason) {
    super("invalid_discount");
    this.reason = reason;
  }
}

// Validates the discount fields on a booking body (flat discount_* fields, same
// names the GET returns so drag/resize round-trips preserve them). Codes are
// looked up server-side; an appointment that already carries a code keeps its
// stored percentage even if the code was later edited, deactivated or deleted.
const resolveDiscount = async (client, shopId, body, existing = null) => {
  const type = body.discount_type;
  if (!["fixed", "percent", "code"].includes(type)) return null;
  const scope = ["services", "products", "total"].includes(body.discount_scope)
    ? body.discount_scope
    : "services";
  let value = Number(body.discount_value);
  let codeId = null;
  let codeName = null;

  if (type === "code") {
    codeId = safeUUID(body.discount_code_id);
    const keepsExisting =
      existing?.discount_type === "code" &&
      (!codeId || existing.discount_code_id === codeId);
    if (keepsExisting) {
      value = Number(existing.discount_value);
      codeId = existing.discount_code_id;
      codeName = existing.discount_code_name;
    } else {
      if (!codeId) throw new DiscountError("code_required");
      const codeRes = await client.query(
        "SELECT name, percentage FROM discount_codes WHERE id = $1 AND shop_id = $2 AND is_active = true",
        [codeId, shopId],
      );
      if (!codeRes.rows[0]) throw new DiscountError("code_not_found");
      value = Number(codeRes.rows[0].percentage);
      codeName = codeRes.rows[0].name;
    }
  }
  if (!(value > 0)) return null;
  if (type !== "fixed" && value > 100) throw new DiscountError("percent_too_high");
  return { type, value, scope, codeId, codeName };
};

// --- HELPER: Create Appointment Series ---
// A product line's quantity, when given, is at least 1 (the booking screen
// doesn't allow less, and a line of 0 would otherwise be charged as 1).
const assertProductQuantities = (products) => {
  if ((products || []).some((p) => p.quantity != null && !(Number(p.quantity) >= 1))) {
    throw new HttpError(400, { error: "invalid_quantity" });
  }
};

// --- Rooms (docs/rooms/ROOMS_PLAN.md) ---
// A line's room must be one of the shop's rooms. (How many people a room
// takes is checked separately, see assertRoomCapacity.)
class InvalidRoomError extends Error {
  constructor(roomId) {
    super("invalid_room");
    this.roomId = roomId;
  }
}
const assertRoomsInShop = async (client, shopId, services, isBlock) => {
  if (isBlock) return;
  const roomIds = [...new Set((services || []).map((s) => safeUUID(s.room_id)).filter(Boolean))];
  if (!roomIds.length) return;
  const { rows } = await client.query("SELECT id FROM rooms WHERE shop_id = $1 AND id = ANY($2::uuid[])", [shopId, roomIds]);
  const known = new Set(rows.map((r) => String(r.id)));
  const unknown = roomIds.find((id) => !known.has(String(id)));
  if (unknown) throw new InvalidRoomError(unknown);
};

// --- Gift-card sales last 10 minutes ---
// A gift card sold at the till is booked on a staff member named Δωροκάρτες
// (or Δωροκάρτα), found by name like the sauna and hammam. Every line on it
// lasts 10 minutes, whatever a screen, a drag or an import sends; lines
// saved before this rule keep their length until they're saved again.
const GIFT_CARD_MINUTES = 10;
const foldName = (text) =>
  String(text || "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
const isGiftCardStaffName = (name) => /^δωροκαρτ(ες|α)$/.test(foldName(name));

/** Sets every line of `body` booked on the gift-card staff member to 10 minutes (in place). */
const fixGiftCardDurations = async (client, shopId, body) => {
  const services = Array.isArray(body?.services) ? body.services : [];
  const staffIds = [...new Set(services.map((s) => safeUUID(s.staff_id)).filter(Boolean))];
  if (!staffIds.length) return body;
  const { rows } = await client.query("SELECT id, name FROM staff WHERE id = ANY($1::uuid[]) AND shop_id = $2", [staffIds, shopId]);
  const giftCardStaff = new Set(rows.filter((r) => isGiftCardStaffName(r.name)).map((r) => String(r.id)));
  for (const svc of services) {
    if (!giftCardStaff.has(String(safeUUID(svc.staff_id)))) continue;
    svc.duration_override = GIFT_CARD_MINUTES;
    if (svc.duration_minutes !== undefined) svc.duration_minutes = GIFT_CARD_MINUTES;
  }
  return body;
};

const createAppointmentSeries = async (client, data, shopId) => {
  assertProductQuantities(data.products);
  await fixGiftCardDurations(client, shopId, data);
  const {
    client_id,
    status = "new",
    internal_notes,
    booking_notes,
    deposit_amount,
    payment_status,
    is_block,
    save_receipt = false,
    is_eoppy = false,
    services = [],
    products = [],
    recurrence,
    group_id_override,
    instance_starts,
    allow_unavailable,
    allow_overtime,
    booked_at,
  } = data;

  assertServicesHaveStaff(services, is_block);
  await assertNoRepeatedRows(client, shopId, services, is_block);
  await assertRoomsInShop(client, shopId, services, is_block);
  // When it was booked: now, or when it was made offline (sent by the sync
  // queue) if that's a sensible past moment.
  const bookedAt = (() => {
    const d = booked_at ? new Date(booked_at) : null;
    return d && !Number.isNaN(d.getTime()) && d <= new Date() && d > new Date(Date.now() - 60 * 86400000) ? d.toISOString() : null;
  })();

  const crypto = require("crypto");
  const groupId =
    group_id_override || (recurrence ? crypto.randomUUID() : null);
  const recurrenceRule = recurrence ? JSON.stringify(recurrence) : null;
  const validClientId = safeUUID(client_id);
  const discountInput = is_block
    ? null
    : await resolveDiscount(client, shopId, data);

  const hasExplicitStarts = Array.isArray(instance_starts) && instance_starts.length > 0;
  let datesToBook = hasExplicitStarts
    ? instance_starts.map((s) => new Date(s))
    : [new Date(services[0]?.start_time || new Date())];

  if (!hasExplicitStarts && recurrence && recurrence.end_date) {
    let nextDate = addRecurrenceInterval(datesToBook[0], recurrence.freq);
    const endDate = new Date(recurrence.end_date);

    // Safety Limit: Max 52 appointments
    while (nextDate <= endDate && datesToBook.length < 52) {
      datesToBook.push(new Date(nextDate));
      nextDate = addRecurrenceInterval(nextDate, recurrence.freq);
    }
  }

  let firstAppointmentId = null;

  // === DUPLICATE CHECK (batched) ===
  // A recurring series can book up to 52 dates; checking one-by-one meant up
  // to 52 sequential round-trips just to look for collisions. staffId is the
  // same for every instance (services[0].staff_id doesn't vary per date), so
  // fetch this client+staff's existing start times once and check in memory.
  const seriesStaffId = services[0]?.staff_id;
  let existingStartTimes = null;
  if (!is_block && validClientId && seriesStaffId) {
    const existingRes = await client.query(
      `SELECT aps.start_time, a.id
       FROM appointments a
       JOIN appointment_services aps ON a.id = aps.appointment_id
       WHERE a.shop_id = $1
         AND a.client_id = $2
         AND aps.staff_id = $3
         AND a.status != 'cancelled'`,
      [shopId, validClientId, seriesStaffId],
    );
    existingStartTimes = new Map(
      existingRes.rows.map((r) => [new Date(r.start_time).toISOString(), r.id]),
    );
  }

  for (let i = 0; i < datesToBook.length; i++) {
    const currentDate = datesToBook[i];
    const isFirstInstance = i === 0;

    // Calculate the start time for this instance to check for collisions
    const originalStart = new Date(services[0]?.start_time);
    const instanceStart = new Date(currentDate);
    if (!hasExplicitStarts) {
      instanceStart.setHours(
        originalStart.getHours(),
        originalStart.getMinutes(),
        0,
        0,
      );
    }
    const instanceStartIso = instanceStart.toISOString();

    // === DUPLICATE CHECK ===
    if (
      !is_block &&
      validClientId &&
      existingStartTimes?.has(instanceStartIso)
    ) {
      // Already booked: the answer points at that booking, so a caller
      // linking follow-ups to the new id (the offline sync queue) still can.
      if (isFirstInstance) firstAppointmentId = existingStartTimes.get(instanceStartIso);
      continue;
    }

    const currentEoppyStatus = !!is_eoppy;
    const disc = discountInput
      ? applyDiscount(discountInput, services, products, {
          includeProducts: isFirstInstance,
        })
      : null;
    const instanceServices = disc ? disc.services : services;

    const instanceDeposit = isFirstInstance ? deposit_amount || 0 : 0;
    const instancePaymentStatus = isFirstInstance
      ? payment_status || "unpaid"
      : "unpaid";

    const apptRes = await client.query(
      `INSERT INTO appointments (
        client_id, status, internal_notes, booking_notes, 
        deposit_amount, payment_status, is_block, save_receipt, is_eoppy,
        shop_id, created_at, updated_at,
        group_id, recurrence,
        discount_type, discount_value, discount_scope, discount_code_id,
        discount_code_name, discount_amount, booked_at
      ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, NOW(), NOW(), $11, $12,
        $13, $14, $15, $16, $17, $18, COALESCE($19::timestamptz, NOW())) 
      RETURNING id`,
      [
        is_block ? null : validClientId,
        status,
        internal_notes,
        booking_notes,
        instanceDeposit,
        instancePaymentStatus,
        !!is_block,
        !!save_receipt,
        currentEoppyStatus,
        shopId,
        groupId,
        recurrenceRule,
        disc ? discountInput.type : null,
        disc ? discountInput.value : null,
        disc ? discountInput.scope : null,
        disc ? discountInput.codeId : null,
        disc ? discountInput.codeName : null,
        disc ? disc.discountAmount : 0,
        bookedAt,
      ],
    );
    const appointmentId = apptRes.rows[0].id;
    if (isFirstInstance) firstAppointmentId = appointmentId;

    if (!is_block) {
      for (const svc of instanceServices) {
        const validServiceId = safeUUID(svc.service_id);
        const validStaffId = safeUUID(svc.staff_id);

        // Multi-service bookings (e.g. a combo split into a therapeutic +
        // sauna block) have each service at its own start_time, laid out
        // sequentially by the client. Preserve that offset from services[0]
        // rather than collapsing every block onto the same instanceStartIso.
        const svcOffsetMs =
          new Date(svc.start_time).getTime() - originalStart.getTime();
        const svcInstanceStartIso = new Date(
          instanceStart.getTime() + svcOffsetMs,
        ).toISOString();

        if (!allow_unavailable) {
          await assertStaffAvailable(client, {
            staffId: validStaffId,
            shopId,
            startTime: svcInstanceStartIso,
            durationMinutes: svc.duration_override,
            allowOvertime: !!allow_overtime,
          });
        }

        if (validServiceId) {
          await client.query(
            `INSERT INTO appointment_services (
              appointment_id, service_id, staff_id, start_time,
              duration_override, price_override, shop_id, list_price, variation_name, persons, combo_service_id, notes, room_id
            ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
            [
              appointmentId,
              validServiceId,
              validStaffId,
              svcInstanceStartIso,
              svc.duration_override,
              svc.price_override,
              shopId,
              disc ? svc.list_price : null,
              svc.variation_name || null,
              personsOf(svc),
              safeUUID(svc.combo_service_id),
              serviceNote(svc),
              safeUUID(svc.room_id),
            ],
          );
        }
      }

      await stampRedemptionValues(client, appointmentId);

      // Products logic remains the same (usually only for first instance)
      if (isFirstInstance && products && products.length > 0) {
        // ... existing product logic ...
        for (const [prodIdx, prod] of products.entries()) {
          if (prod.product_id) {
            const unitPrice = Number(prod.price || 0);
            const qty = Number(prod.quantity || 1);
            const lineDiscount = lineDiscountOf(prod);
            const lineTotal = disc
              ? disc.productLineTotals[prodIdx]
              : productLineTotal(prod);

            await client.query(
              `INSERT INTO product_sales (
                    appointment_id, inventory_id, staff_id, client_id,
                    quantity, total_price, shop_id, sale_date, list_total, unit_bulk_price,
                    line_discount_type, line_discount_value
                ) VALUES ($1, $2, ${SELLER_IN_SHOP}, $4, $5, $6, $7, NOW(), $8,
                  (SELECT bulk_price FROM product_inventory WHERE id = $2), $9, $10)`,
              [
                appointmentId,
                prod.product_id,
                sellerOf(prod, services[0]?.staff_id),
                validClientId,
                qty,
                lineTotal,
                shopId,
                // The line before any discount, when one applies (for editing).
                disc || lineDiscount ? unitPrice * qty : null,
                lineDiscount?.type ?? null,
                lineDiscount?.value ?? null,
              ],
            );
            await client.query(
              `UPDATE product_inventory SET stock_quantity = GREATEST(0, stock_quantity - $1) WHERE id = $2`,
              [qty, prod.product_id],
            );
          }
        }
      }
    }
  }
  return { firstAppointmentId, validClientId };
};

// --- HELPER: Perform Single Update ---
const performSingleUpdate = async (client, id, shopId, body) => {
  assertProductQuantities(body.products);
  await fixGiftCardDurations(client, shopId, body);
  const {
    client_id,
    status,
    internal_notes,
    booking_notes,
    deposit_amount,
    payment_status,
    is_block,
    save_receipt,
    is_eoppy,
    services = [],
    products = [],
    allow_overtime,
    allow_unavailable,
  } = body;

  assertServicesHaveStaff(services, is_block);
  await assertNoRepeatedRows(client, shopId, services, is_block);
  await assertRoomsInShop(client, shopId, services, is_block);

  const validClientId = safeUUID(client_id);

  const existingDiscountRes = await client.query(
    `SELECT discount_type, discount_value, discount_code_id, discount_code_name, client_id AS old_client_id
     FROM appointments WHERE id = $1 AND shop_id = $2`,
    [id, shopId],
  );
  const existingRow = existingDiscountRes.rows[0] || null;
  const oldClientId = existingRow?.old_client_id || null;
  // Reassigning an appointment to a different client (e.g. attributing a
  // walk-in booking to the real client after the fact) moves its money with
  // it — otherwise the payment stays recorded under whoever was picked
  // first, and neither client's balance/history is accurate afterward.
  const clientIsChanging =
    !is_block && oldClientId && validClientId && oldClientId !== validClientId;
  if (clientIsChanging) {
    await client.query(
      "UPDATE transactions SET client_id = $1 WHERE appointment_id = $2",
      [validClientId, id],
    );
    await client.query(
      "UPDATE product_sales SET client_id = $1 WHERE appointment_id = $2",
      [validClientId, id],
    );
    // The caller recalculates the new client's balance after this function
    // returns; the old client's balance needs it too, now that this
    // appointment's money no longer belongs to them.
    await recalculateClientBalance(client, oldClientId);
  }
  const discountInput = is_block
    ? null
    : await resolveDiscount(client, shopId, body, existingRow);
  const disc = discountInput
    ? applyDiscount(discountInput, services, products)
    : null;
  const finalServices = disc ? disc.services : services;
  if (status === "cancelled") await releasePackageUsage(client, [id]);

  await client.query(
    `UPDATE appointments SET
      client_id = $1, status = $2, internal_notes = $3, booking_notes = $4, 
      deposit_amount = $5, payment_status = $6, is_block = $7, save_receipt = $8,is_eoppy = $9, updated_at = NOW(),
      discount_type = $12, discount_value = $13, discount_scope = $14,
      discount_code_id = $15, discount_code_name = $16, discount_amount = $17
    WHERE id = $10 AND shop_id = $11`,
    [
      is_block ? null : validClientId,
      status,
      internal_notes,
      booking_notes,
      deposit_amount || 0,
      payment_status || "unpaid",
      is_block,
      save_receipt || false,
      !!is_eoppy,
      id,
      shopId,
      disc ? discountInput.type : null,
      disc ? discountInput.value : null,
      disc ? discountInput.scope : null,
      disc ? discountInput.codeId : null,
      disc ? discountInput.codeName : null,
      disc ? disc.discountAmount : 0,
    ],
  );

  const earlierRedemptions = (
    await client.query(
      "SELECT service_id, duration_override, bonus_value FROM appointment_services WHERE appointment_id = $1 AND bonus_value IS NOT NULL ORDER BY start_time, id",
      [id],
    )
  ).rows;
  await client.query(
    "DELETE FROM appointment_services WHERE appointment_id = $1",
    [id],
  );
  if (!is_block) {
    for (const svc of finalServices) {
      // As on create: front desk and admins may save outside the staff
      // member's hours (the route drops the flag for other roles).
      if (!allow_unavailable) {
        await assertStaffAvailable(client, {
          staffId: safeUUID(svc.staff_id),
          shopId,
          startTime: svc.start_time,
          durationMinutes: svc.duration_override,
          allowOvertime: !!allow_overtime,
        });
      }
      if (safeUUID(svc.service_id)) {
        await client.query(
          `INSERT INTO appointment_services (
            appointment_id, service_id, staff_id, start_time, duration_override, price_override, shop_id, list_price, variation_name, persons, combo_service_id, notes, room_id
          ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)`,
          [
            id,
            safeUUID(svc.service_id),
            safeUUID(svc.staff_id),
            svc.start_time,
            svc.duration_override,
            svc.price_override,
            shopId,
            disc ? svc.list_price : null,
            svc.variation_name || null,
            personsOf(svc),
            safeUUID(svc.combo_service_id),
            serviceNote(svc),
            safeUUID(svc.room_id),
          ],
        );
      }
    }
  }

  await stampRedemptionValues(client, id, earlierRedemptions);

  // What was sold before: a product still on the booking keeps the day it was
  // sold, its seller (a screen that doesn't send the seller keeps it too) and
  // the bulk price it was sold at.
  const previous = (
    await client.query(
      "SELECT inventory_id, staff_id, sale_date::text AS sale_date, unit_bulk_price FROM product_sales WHERE appointment_id = $1 ORDER BY sale_date",
      [id],
    )
  ).rows;
  const earlierSale = (inventoryId) => {
    const i = previous.findIndex((r) => r.inventory_id === inventoryId);
    return i === -1 ? null : previous.splice(i, 1)[0];
  };

  // Restore stock for the sales being removed, then delete and re-insert
  await client.query(
    `UPDATE product_inventory pi
     SET stock_quantity = pi.stock_quantity + ps.quantity
     FROM product_sales ps
     WHERE ps.inventory_id = pi.id AND ps.appointment_id = $1`,
    [id],
  );
  await client.query("DELETE FROM product_sales WHERE appointment_id = $1", [
    id,
  ]);
  // Cancelled appointments keep no product sales — stock stays restored
  if (!is_block && status !== "cancelled" && products.length > 0) {
    for (const [prodIdx, prod] of products.entries()) {
      if (prod.product_id) {
        const unitPrice = Number(prod.price || 0);
        const qty = Number(prod.quantity || 1);
        const lineDiscount = lineDiscountOf(prod);
        const before = earlierSale(prod.product_id);
        await client.query(
          `INSERT INTO product_sales (
            appointment_id, inventory_id, staff_id, client_id, quantity, total_price, shop_id, sale_date, list_total, unit_bulk_price,
            line_discount_type, line_discount_value
          ) VALUES ($1, $2, ${SELLER_IN_SHOP}, $4, $5, $6, $7, COALESCE($9::timestamptz, NOW()), $8,
            COALESCE($10::numeric, (SELECT bulk_price FROM product_inventory WHERE id = $2)), $11, $12)`,
          [
            id,
            prod.product_id,
            sellerOf(prod, before ? before.staff_id : services[0]?.staff_id),
            validClientId,
            qty,
            disc ? disc.productLineTotals[prodIdx] : productLineTotal(prod),
            shopId,
            // The line before any discount, when one applies (for editing).
            disc || lineDiscount ? unitPrice * qty : null,
            before ? before.sale_date : null,
            before ? before.unit_bulk_price : null,
            lineDiscount?.type ?? null,
            lineDiscount?.value ?? null,
          ],
        );
        await client.query(
          `UPDATE product_inventory SET stock_quantity = GREATEST(0, stock_quantity - $1) WHERE id = $2`,
          [qty, prod.product_id],
        );
      }
    }
  }
};

// --- A fully paid booking is locked ---
// Once a booking is paid in full (payment_status 'paid'), what it was paid
// for stays as it is: its services and their prices, the discount, the
// products and the status. Who does it, when, for how long, in which room,
// for which client and its notes still change. An admin or super admin may
// change everything (they can unlock it in the booking dialog). Refunding
// brings back the unpaid part and with it the right to edit; refunds, price
// changes, payment method changes and cancelling have their own routes and
// rules.
const PAID_EDITORS = ["admin", "super_admin"];
class PaidLockedError extends Error {
  constructor() {
    super("paid_locked");
  }
}
const mayEditPaid = (role) => PAID_EDITORS.includes(role);

// What a booking's details are, in a form a request can be compared with:
// client, status, discount, each service (what, who, when, how long, price,
// which room)
// and each product (which, how many). Notes are left out on purpose.
const centsOf = (v) => Math.round(Number(v || 0) * 100);
const productKey = (id, quantity, discount) =>
  `${id}|${Number(quantity || 1)}|${discount ? `${discount.type}:${centsOf(discount.value)}` : "-"}`;
const detailsOfRequest = (body) => ({
  client: safeUUID(body.client_id) || null,
  status: body.status || null,
  discount: body.discount_type ? `${body.discount_type}|${body.discount_type === "code" ? safeUUID(body.discount_code_id) || "" : centsOf(body.discount_value)}` : null,
  services: (body.services || [])
    .map((s) => ({
      service: safeUUID(s.service_id),
      staff: safeUUID(s.staff_id),
      start: new Date(s.start_time).getTime(),
      minutes: Number(s.duration_override || 0),
      price: centsOf(s.price_override),
      room: safeUUID(s.room_id) || null,
    }))
    .sort((a, b) => a.start - b.start || String(a.service).localeCompare(String(b.service))),
  // Each product with its quantity and its own discount (all locked once paid).
  products: (body.products || [])
    .filter((p) => p.product_id)
    .map((p) => productKey(p.product_id, p.quantity, lineDiscountOf(p)))
    .sort(),
});

/**
 * Whether request `body` may change booking `id` as `role`: "free" (not
 * locked), "notes" (locked, and only its notes differ: save just those, with
 * no availability checks) or "move" (locked, and only what may change
 * differs: save it as usual, its paid state pinned with pinPaidState).
 * Throws PaidLockedError when it would change a service, a price, the
 * discount, the products or the status.
 */
const checkPaidLock = async (client, shopId, id, body, role) => {
  if (mayEditPaid(role)) return "free";
  const apptRes = await client.query(
    `SELECT client_id, status, payment_status, discount_type, discount_value, discount_code_id
     FROM appointments WHERE id = $1 AND shop_id = $2`,
    [id, shopId],
  );
  const appt = apptRes.rows[0];
  if (!appt || appt.payment_status !== "paid") return "free";
  const servicesRes = await client.query(
    `SELECT service_id, staff_id, start_time, duration_override, price_override, list_price, room_id
     FROM appointment_services WHERE appointment_id = $1 ORDER BY start_time, id`,
    [id],
  );
  const productsRes = await client.query(
    "SELECT inventory_id, quantity, line_discount_type, line_discount_value FROM product_sales WHERE appointment_id = $1",
    [id],
  );
  const asked = detailsOfRequest(body);
  const storedServices = servicesRes.rows.map((s) => ({
    service: s.service_id,
    staff: s.staff_id,
    start: new Date(s.start_time).getTime(),
    minutes: Number(s.duration_override || 0),
    room: s.room_id || null,
    // A discounted line keeps its price before the discount in list_price:
    // the screens send that one.
    prices: [centsOf(s.price_override), ...(s.list_price != null ? [centsOf(s.list_price)] : [])],
  }));
  // The same services at the same prices, whatever their order, staff or times.
  const unused = [...storedServices];
  const samePaidServices =
    asked.services.length === storedServices.length &&
    asked.services.every((a) => {
      const i = unused.findIndex((s) => s.service === a.service && s.prices.includes(a.price));
      if (i < 0) return false;
      unused.splice(i, 1);
      return true;
    });
  const sameServices =
    samePaidServices &&
    asked.services.every((a, i) => {
      const s = storedServices[i];
      return a.service === s.service && a.staff === s.staff && a.start === s.start && a.minutes === s.minutes && a.room === s.room && s.prices.includes(a.price);
    });
  const storedProducts = productsRes.rows
    .map((p) => productKey(p.inventory_id, p.quantity, lineDiscountOf({ discount_type: p.line_discount_type, discount_value: p.line_discount_value })))
    .sort();
  const storedDiscount = appt.discount_type
    ? `${appt.discount_type}|${appt.discount_type === "code" ? appt.discount_code_id || "" : centsOf(appt.discount_value)}`
    : null;
  const paidPartsUnchanged =
    samePaidServices &&
    (asked.status === null || asked.status === appt.status) &&
    asked.discount === storedDiscount &&
    asked.products.join(",") === storedProducts.join(",");
  if (!paidPartsUnchanged) throw new PaidLockedError();
  return sameServices && asked.client === appt.client_id ? "notes" : "move";
};

// A locked booking saved as a whole ("move"): the request may not change
// whether it's paid, what was paid as a deposit, its status or whether it's a
// block, whatever it sends for them (a missing payment_status would otherwise
// save it as unpaid, and with that unlock it).
const pinPaidState = async (client, shopId, id, body) => {
  const { rows } = await client.query(
    "SELECT status, payment_status, deposit_amount, is_block FROM appointments WHERE id = $1 AND shop_id = $2",
    [id, shopId],
  );
  if (!rows[0]) return body;
  return { ...body, status: rows[0].status, payment_status: rows[0].payment_status, deposit_amount: rows[0].deposit_amount, is_block: rows[0].is_block };
};

// A locked booking's notes: the booking's own and each service line's, in
// the order of the lines (the same lines, checkPaidLock made sure).
const updatePaidNotes = async (client, id, shopId, body) => {
  await client.query(
    "UPDATE appointments SET internal_notes = $1, booking_notes = $2, updated_at = NOW() WHERE id = $3 AND shop_id = $4",
    [body.internal_notes ?? null, body.booking_notes ?? null, id, shopId],
  );
  const lines = (await client.query("SELECT id FROM appointment_services WHERE appointment_id = $1 ORDER BY start_time, id", [id])).rows;
  const sent = [...(body.services || [])].sort((a, b) => new Date(a.start_time).getTime() - new Date(b.start_time).getTime());
  for (const [i, line] of lines.entries()) {
    if (sent[i]) await client.query("UPDATE appointment_services SET notes = $1 WHERE id = $2", [serviceNote(sent[i]), line.id]);
  }
};

// --- HELPER: Sanitize a client's self-booking submission ---
// A client-role POST to /api/v1/appointments must never be trusted with the
// same payload shape staff/admin get. This rebuilds a minimal, safe payload
// from scratch: price/duration are re-derived from the services table (never
// trusted from the client), staff eligibility is re-checked server-side, and
// every staff/admin-only field (notes, deposit, payment, products, recurrence,
// block bookings) is forced to a safe default regardless of what was submitted.
class SelfBookingNotAllowedError extends Error {
  constructor(reason) {
    super("self_booking_not_allowed");
    this.reason = reason;
  }
}

const sanitizeClientBookingPayload = async (client, rawBody, shopId, clientId) => {
  const shopRes = await client.query(
    "SELECT self_booking_enabled FROM shops WHERE id = $1",
    [shopId],
  );
  if (!shopRes.rows[0]?.self_booking_enabled) {
    throw new SelfBookingNotAllowedError("self_booking_disabled");
  }

  const serviceId = safeUUID(rawBody.services?.[0]?.service_id);
  const staffId = safeUUID(rawBody.services?.[0]?.staff_id);
  const startTime = rawBody.services?.[0]?.start_time;
  if (!serviceId || !staffId || !startTime) {
    throw new SelfBookingNotAllowedError("missing_fields");
  }

  const serviceRes = await client.query(
    `SELECT id, price, duration_minutes FROM services
     WHERE id = $1 AND shop_id = $2 AND is_active = true AND bookable_online = true`,
    [serviceId, shopId],
  );
  const service = serviceRes.rows[0];
  if (!service) {
    throw new SelfBookingNotAllowedError("service_not_bookable");
  }

  const staffRes = await client.query(
    "SELECT id FROM staff WHERE id = $1 AND shop_id = $2 AND is_active = true",
    [staffId, shopId],
  );
  if (!staffRes.rows[0]) {
    throw new SelfBookingNotAllowedError("staff_not_available");
  }

  // Empty mapping in staff_services means "eligible for every service" — the
  // same convention already used for the staff/admin booking picker.
  const eligibilityRes = await client.query(
    "SELECT 1 FROM staff_services WHERE staff_id = $1",
    [staffId],
  );
  if (eligibilityRes.rows.length > 0) {
    const matchRes = await client.query(
      "SELECT 1 FROM staff_services WHERE staff_id = $1 AND service_id = $2",
      [staffId, serviceId],
    );
    if (!matchRes.rows[0]) {
      throw new SelfBookingNotAllowedError("staff_not_eligible");
    }
  }

  // Only a time the booking screens (and the AI assistant) would offer: in
  // the future, inside the staff member's hours, clear of their bookings,
  // breaks and leave. Without this a hand-made request could book any time.
  const when = new Date(startTime);
  if (Number.isNaN(when.getTime())) throw new SelfBookingNotAllowedError("missing_fields");
  const dayRes = await client.query("SELECT to_char($1::timestamptz, 'YYYY-MM-DD') AS day", [when.toISOString()]);
  const free = await freeStartTimes(client, {
    shopId, staffId, date: dayRes.rows[0].day, durationMinutes: Number(service.duration_minutes) || 60, skipPast: true,
  });
  if (!free.includes(when.toISOString())) throw new SelfBookingNotAllowedError("slot_unavailable");

  return {
    client_id: clientId,
    status: "new",
    internal_notes: null,
    booking_notes:
      typeof rawBody.booking_notes === "string"
        ? rawBody.booking_notes.slice(0, 500)
        : null,
    deposit_amount: 0,
    payment_status: "unpaid",
    is_block: false,
    save_receipt: true,
    is_eoppy: false,
    services: [
      {
        service_id: serviceId,
        staff_id: staffId,
        start_time: startTime,
        duration_override: service.duration_minutes,
        price_override: service.price,
      },
    ],
    products: [],
    recurrence: null,
    group_id_override: null,
  };
};

// --- Offline sync conflict checks -----------------------------------------
// A booking saved offline (replayed later by the browser's sync queue)
// carries offline_known_overlaps: the appointments it overlapped on the
// device's calendar at save time — overlaps staff saw and accepted. Any OTHER
// appointment now overlapping the same staff and time was booked online in
// the meantime, so the write is refused as slot_taken for staff to resolve,
// unless sent again with force: true ("keep mine").
class OfflineConflictError extends Error {
  constructor(code, details) {
    super(code);
    this.code = code;
    this.details = details;
  }
}

// Staff with more than one place at a time (staff.capacity, e.g. the sauna):
// their id → { name, capacity }, for the staff in `services`.
const sharedPlacesFor = async (client, shopId, services) => {
  const ids = [...new Set((services || []).map((s) => safeUUID(s.staff_id)).filter(Boolean))];
  if (ids.length === 0) return new Map();
  const { rows } = await client.query(
    "SELECT id, name, capacity FROM staff WHERE shop_id = $1 AND id = ANY($2::uuid[]) AND capacity > 1",
    [shopId, ids],
  );
  return new Map(rows.map((r) => [String(r.id), { name: r.name, capacity: placesOf(r) }]));
};

const { personsOf, placesOf, peakPersons } = require("./capacity");

// A service row's own note (for that service and its staff member): text,
// trimmed, at most 2000 characters; empty is none.
const serviceNote = (svc) => {
  const note = typeof svc?.notes === "string" ? svc.notes.trim().slice(0, 2000) : "";
  return note || null;
};

const rowMinutes = (svc) => Number(svc.duration_override || svc.duration_minutes) || 60;

// A booking that would put more persons in a shared place (the sauna, the
// hammam) at once than it has places is refused as over_capacity, so the
// screen can warn first; sent again with allow_over_capacity (or force, the
// offline "keep mine") it goes through. Only new or changed rows count, so
// editing something else on a booking that is already over doesn't ask again.
const assertCapacity = async (client, shopId, body, ownAppointmentId = null) => {
  if (body.allow_over_capacity || body.force || body.is_block) return;
  const services = (body.services || []).filter((s) => safeUUID(s.staff_id) && s.start_time);
  const places = await sharedPlacesFor(client, shopId, services);
  if (places.size === 0) return;

  const keyOf = (staffId, startMs, minutes, persons) => `${staffId}|${startMs}|${minutes}|${persons}`;
  const unchanged = new Map();
  if (ownAppointmentId) {
    const { rows } = await client.query(
      `SELECT aps.staff_id, aps.start_time, COALESCE(aps.duration_override, s.duration_minutes, 60) AS minutes, aps.persons
       FROM appointment_services aps LEFT JOIN services s ON s.id = aps.service_id
       WHERE aps.appointment_id = $1`,
      [ownAppointmentId],
    );
    for (const r of rows) {
      const key = keyOf(String(r.staff_id), new Date(r.start_time).getTime(), Number(r.minutes), Number(r.persons));
      unchanged.set(key, (unchanged.get(key) || 0) + 1);
    }
  }

  for (const svc of services) {
    const staffId = safeUUID(svc.staff_id);
    const place = places.get(String(staffId));
    if (!place) continue;
    const start = new Date(svc.start_time).getTime();
    const end = start + rowMinutes(svc) * 60000;
    const persons = personsOf(svc);
    const key = keyOf(String(staffId), start, rowMinutes(svc), persons);
    if (unchanged.get(key) > 0) {
      unchanged.set(key, unchanged.get(key) - 1);
      continue;
    }
    const { rows } = await client.query(
      `SELECT aps.start_time, COALESCE(aps.duration_override, s.duration_minutes, 60) AS minutes, aps.persons
       FROM appointment_services aps
       JOIN appointments a ON a.id = aps.appointment_id
       LEFT JOIN services s ON s.id = aps.service_id
       WHERE a.shop_id = $1 AND aps.staff_id = $2
         AND a.status NOT IN ('cancelled', 'no-show', 'no_show')
         AND ($3::uuid IS NULL OR a.id <> $3::uuid)
         AND aps.start_time < to_timestamp($5 / 1000.0)
         AND aps.start_time + (COALESCE(aps.duration_override, s.duration_minutes, 60) || ' minutes')::interval > to_timestamp($4 / 1000.0)`,
      [shopId, staffId, ownAppointmentId, start, end],
    );
    const others = rows.map((r) => {
      const from = new Date(r.start_time).getTime();
      return { start: from, end: from + Number(r.minutes) * 60000, persons: Number(r.persons) || 1 };
    });
    // The booking's own other rows in the same place count too.
    for (const other of services) {
      if (other === svc || String(safeUUID(other.staff_id)) !== String(staffId)) continue;
      const from = new Date(other.start_time).getTime();
      others.push({ start: from, end: from + rowMinutes(other) * 60000, persons: personsOf(other) });
    }
    const total = peakPersons(others, start, end) + persons;
    if (total > place.capacity) {
      throw new OfflineConflictError("over_capacity", {
        staff_id: staffId,
        staff_name: place.name,
        capacity: place.capacity,
        persons: total,
        start_time: new Date(start).toISOString(),
        end_time: new Date(end).toISOString(),
      });
    }
  }
};

const assertNoNewOverlaps = async (client, shopId, body, ownAppointmentId = null) => {
  if (!Array.isArray(body.offline_known_overlaps) || body.force || body.is_block) return;
  const known = body.offline_known_overlaps.filter((x) => safeUUID(String(x)));
  // Overlaps are normal in a shared place; assertCapacity covers those.
  const places = await sharedPlacesFor(client, shopId, body.services);
  for (const svc of body.services || []) {
    const staffId = safeUUID(svc.staff_id);
    if (!staffId || !svc.start_time || places.has(String(staffId))) continue;
    const minutes = Number(svc.duration_override || svc.duration_minutes) || 60;
    const { rows } = await client.query(
      `SELECT DISTINCT a.id AS appointment_id, aps.start_time,
              TRIM(COALESCE(c.first_name, '') || ' ' || COALESCE(c.last_name, '')) AS client_name
       FROM appointment_services aps
       JOIN appointments a ON a.id = aps.appointment_id
       LEFT JOIN clients c ON c.id = a.client_id
       LEFT JOIN services s ON s.id = aps.service_id
       WHERE a.shop_id = $1 AND aps.staff_id = $2
         AND a.status NOT IN ('cancelled', 'no-show', 'no_show')
         AND ($3::uuid IS NULL OR a.id <> $3::uuid)
         AND NOT (a.id = ANY($4::uuid[]))
         AND aps.start_time < ($5::timestamptz + ($6 || ' minutes')::interval)
         AND (aps.start_time + (COALESCE(aps.duration_override, s.duration_minutes, 60) || ' minutes')::interval) > $5::timestamptz`,
      [shopId, staffId, ownAppointmentId, known, svc.start_time, minutes],
    );
    if (rows.length > 0) throw new OfflineConflictError("slot_taken", { staff_id: staffId, conflicts: rows });
  }
};

// An edit carries base_version: the appointment version it was made from. If
// the appointment changed since (another device, or online while this one was
// offline), the edit is refused as stale_appointment instead of silently
// overwriting the newer changes — unless sent again with force: true.
const assertBaseVersion = async (client, shopId, appointmentId, body) => {
  if (body.base_version === undefined || body.base_version === null || body.force) return;
  const { rows } = await client.query(
    "SELECT version FROM appointments WHERE id = $1 AND shop_id = $2 FOR UPDATE",
    [appointmentId, shopId],
  );
  if (!rows[0]) throw new OfflineConflictError("appointment_missing", {});
  if (Number(rows[0].version) !== Number(body.base_version)) {
    throw new OfflineConflictError("stale_appointment", { current_version: Number(rows[0].version) });
  }
};

module.exports = {
  InvalidRoomError,
  assertRoomsInShop,
  PaidLockedError,
  checkPaidLock,
  pinPaidState,
  fixGiftCardDurations,
  isGiftCardStaffName,
  GIFT_CARD_MINUTES,
  updatePaidNotes,
  mayEditPaid,
  addRecurrenceInterval,
  StaffUnavailableError,
  RepeatedServiceError,
  MissingStaffError,
  assertServicesHaveStaff,
  assertStaffAvailable,
  getGroupDetails,
  DiscountError,
  resolveDiscount,
  createAppointmentSeries,
  performSingleUpdate,
  SelfBookingNotAllowedError,
  sanitizeClientBookingPayload,
  OfflineConflictError,
  sharedPlacesFor,
  personsOf,
  placesOf,
  rowMinutes,
  peakPersons,
  assertCapacity,
  assertNoNewOverlaps,
  assertBaseVersion,
};
