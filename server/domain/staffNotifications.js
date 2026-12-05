// Staff notifications in the app (docs/mobile/ONE_APP_PLAN.md step 6): each
// is a row behind the staff's bell (staff_notifications), a phone notification
// on their app (push_devices.user_id, through FCM when it's configured) and a
// live refresh of the bell ("staff-notifications:changed" to the shop's room).
// Each login can switch any kind off (users.notifications_off), from the
// profile.
const pool = require("../db");
const { athensTime } = require("./greekDates");

const DESK = ["frontdesk", "admin", "super_admin"];
// Who each kind is for.
const KINDS = {
  // A therapist's own bookings.
  booking_moved: ["staff"],
  booking_cancelled: ["staff"],
  client_arrived: ["staff"],
  // Front desk and admins.
  online_booking: DESK,
  waitlist_bookable: DESK,
  chat_message: DESK,
};
const kindsFor = (role) => Object.keys(KINDS).filter((kind) => KINDS[kind].includes(role));

// Set at start (server.js): the live refresh and the phone sender.
let emitToShop = () => {};
let sendToDevices = async () => 0;
const setNotifier = ({ emit, send }) => {
  if (emit) emitToShop = emit;
  if (send) sendToDevices = send;
};

/**
 * Notifies the given logins of one kind: only those of the shop, active, whose
 * role the kind is for and who haven't switched it off. Never throws: a
 * notification must not undo the change it's about.
 */
const notifyUsers = async (shopId, userIds, kind, { title, body, url = null }, db = pool) => {
  try {
    const ids = [...new Set((userIds || []).filter(Boolean).map(String))];
    if (!ids.length || !KINDS[kind]) return [];
    const { rows } = await db.query(
      `SELECT id FROM users
       WHERE id = ANY($1::uuid[]) AND shop_id = $2 AND is_active IS NOT FALSE
         AND role = ANY($3::text[]) AND NOT ($4 = ANY(notifications_off))`,
      [ids, shopId, KINDS[kind], kind],
    );
    const to = rows.map((r) => r.id);
    if (!to.length) return [];
    await db.query(
      `INSERT INTO staff_notifications (shop_id, user_id, type, title, body, url)
       SELECT $1, unnest($2::uuid[]), $3, $4, $5, $6`,
      [shopId, to, kind, title, body, url],
    );
    emitToShop(shopId, "staff-notifications:changed", { user_ids: to });
    const devices = await db.query("SELECT token FROM push_devices WHERE user_id = ANY($1::uuid[])", [to]);
    // A tap opens the staff app (the calendar unless the kind says where).
    if (devices.rows.length) await sendToDevices(devices.rows, { title, body, url: url || "/app/scheduler" });
    return to;
  } catch (err) {
    console.error("Staff notification error:", err.message);
    return [];
  }
};

/** The therapists' logins (role staff) of these staff members. */
const usersOfStaff = async (shopId, staffIds, db = pool) => {
  const ids = [...new Set((staffIds || []).filter(Boolean).map(String))];
  if (!ids.length) return [];
  const { rows } = await db.query(
    "SELECT id FROM users WHERE shop_id = $1 AND role = 'staff' AND staff_id = ANY($2::uuid[])",
    [shopId, ids],
  );
  return rows.map((r) => r.id);
};

/** The shop's front desk and admin logins, but one (the one who did it). */
const deskUsers = async (shopId, exceptUserId = null, db = pool) => {
  const { rows } = await db.query(
    "SELECT id FROM users WHERE shop_id = $1 AND role = ANY($2::text[]) AND ($3::uuid IS NULL OR id <> $3::uuid)",
    [shopId, DESK, exceptUserId],
  );
  return rows.map((r) => r.id);
};

// --- Bookings: what changed, and who hears about it ---

/**
 * Bookings as they are now: shop, status, client and lines (who, when, what),
 * null when gone. `shopId` null: any shop's (the caller checks it later).
 */
const snapshotBookings = async (shopId, ids, db = pool) => {
  const wanted = [...new Set((ids || []).filter(Boolean).map(String))];
  const out = new Map(wanted.map((id) => [id, null]));
  if (!wanted.length) return out;
  const { rows } = await db.query(
    `SELECT a.id, a.shop_id, a.status, NULLIF(TRIM(CONCAT_WS(' ', c.first_name, c.last_name)), '') AS client,
            aps.staff_id, aps.start_time, s.name AS service
     FROM appointments a
     LEFT JOIN clients c ON c.id = a.client_id
     LEFT JOIN appointment_services aps ON aps.appointment_id = a.id
     LEFT JOIN services s ON s.id = aps.service_id
     WHERE ($1::uuid IS NULL OR a.shop_id = $1::uuid) AND a.id::text = ANY($2::text[]) AND NOT COALESCE(a.is_block, false)
     ORDER BY aps.start_time`,
    [shopId, wanted],
  );
  for (const r of rows) {
    const b = out.get(String(r.id)) || { shop_id: String(r.shop_id), status: r.status, client: r.client, lines: [] };
    if (r.staff_id) b.lines.push({ staff_id: String(r.staff_id), start: new Date(r.start_time).toISOString(), service: r.service });
    out.set(String(r.id), b);
  }
  return out;
};

const isCancelled = (b) => !b || ["cancelled", "no-show", "no_show"].includes(String(b.status).toLowerCase());
const linesOf = (b, staffId) => (b ? b.lines.filter((l) => l.staff_id === staffId) : []);
const when = (iso) => {
  const d = new Date(iso);
  const day = new Intl.DateTimeFormat("el-GR", { timeZone: "Europe/Athens", weekday: "short", day: "numeric", month: "numeric" }).format(d);
  return `${day} ${athensTime(d)}`;
};

/**
 * What one booking's change means for the staff (pure, for the tests):
 * - each therapist whose lines on it were cancelled (the booking cancelled or
 *   removed, or their lines gone): "booking_cancelled";
 * - each therapist whose lines moved (another time, or moved to them):
 *   "booking_moved";
 * - made, moved or cancelled by the client (online): "online_booking" for the
 *   front desk.
 * Returns [{ kind, staffIds?, desk?, title, body }].
 */
const bookingEvents = (before, after, { byClient = false } = {}) => {
  const events = [];
  const who = (after || before)?.client || "Πελάτης";
  const staffIds = [...new Set([...(before?.lines || []), ...(after?.lines || [])].map((l) => l.staff_id))];
  const wasLive = before && !isCancelled(before);
  const isLive = after && !isCancelled(after);

  for (const staffId of staffIds) {
    const had = wasLive ? linesOf(before, staffId) : [];
    const has = isLive ? linesOf(after, staffId) : [];
    const key = (lines) => lines.map((l) => l.start).sort().join(",");
    if (had.length && !has.length) {
      events.push({
        kind: "booking_cancelled",
        staffIds: [staffId],
        title: "Ακύρωση ραντεβού",
        body: `${who}: ${had[0].service || ""} ${when(had[0].start)}`.trim(),
      });
    } else if (has.length && key(had) !== key(has) && had.length) {
      events.push({
        kind: "booking_moved",
        staffIds: [staffId],
        title: "Αλλαγή ραντεβού",
        body: `${who}: ${when(had[0].start)} → ${when(has[0].start)}`,
      });
    } else if (has.length && !had.length && wasLive) {
      // Moved to them from someone else (a new booking isn't one of the
      // therapists' kinds).
      events.push({
        kind: "booking_moved",
        staffIds: [staffId],
        title: "Νέο ραντεβού σε εσάς",
        body: `${who}: ${has[0].service || ""} ${when(has[0].start)}`.trim(),
      });
    }
  }

  if (byClient) {
    const first = (after?.lines || before?.lines || [])[0];
    const at = first ? ` ${when(first.start)}` : "";
    if (!before && isLive) events.push({ kind: "online_booking", desk: true, title: "Νέα κράτηση online", body: `${who}: ${first?.service || ""}${at}`.trim() });
    else if (wasLive && !isLive) events.push({ kind: "online_booking", desk: true, title: "Ακύρωση online", body: `${who}:${at}`.trim() });
    else if (wasLive && isLive && events.some((e) => e.kind === "booking_moved")) {
      events.push({ kind: "online_booking", desk: true, title: "Αλλαγή online", body: `${who}:${at}`.trim() });
    }
  }
  return events;
};

/** Sends what one booking's change means (bookingEvents) to the right logins. */
const announceBookingChange = async (shopId, before, after, { byClient = false, actorUserId = null } = {}, db = pool) => {
  for (const event of bookingEvents(before, after, { byClient })) {
    const users = event.desk ? await deskUsers(shopId, actorUserId, db) : await usersOfStaff(shopId, event.staffIds, db);
    await notifyUsers(shopId, users, event.kind, event, db);
  }
};

/**
 * Waitlist entries that can be booked now and weren't announced since they
 * last could: one notification to the front desk, then marked. Entries no
 * longer bookable are unmarked, so the next freed time announces them again.
 */
const announceBookableWaitlist = async (shopId, bookableEntryIds, db = pool) => {
  try {
    const ids = await bookableEntryIds(db, shopId);
    await db.query(
      "UPDATE waitlist_entries SET bookable_notified_at = NULL WHERE shop_id = $1 AND bookable_notified_at IS NOT NULL AND NOT (id = ANY($2::uuid[]))",
      [shopId, ids],
    );
    if (!ids.length) return 0;
    const fresh = await db.query(
      `UPDATE waitlist_entries SET bookable_notified_at = NOW()
       WHERE shop_id = $1 AND id = ANY($2::uuid[]) AND bookable_notified_at IS NULL RETURNING id`,
      [shopId, ids],
    );
    const n = fresh.rows.length;
    if (n) {
      await notifyUsers(shopId, await deskUsers(shopId, null, db), "waitlist_bookable", {
        title: "Λίστα αναμονής",
        body: n === 1 ? "Ένας πελάτης στη λίστα αναμονής μπορεί να κλείσει τώρα." : `${n} πελάτες στη λίστα αναμονής μπορούν να κλείσουν τώρα.`,
        url: "/app/scheduler",
      }, db);
    }
    return n;
  } catch (err) {
    console.error("Waitlist notification error:", err.message);
    return 0;
  }
};

module.exports = {
  KINDS,
  kindsFor,
  setNotifier,
  notifyUsers,
  usersOfStaff,
  deskUsers,
  snapshotBookings,
  bookingEvents,
  announceBookingChange,
  announceBookableWaitlist,
};
