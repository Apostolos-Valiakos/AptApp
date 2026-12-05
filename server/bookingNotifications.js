// Notifies staff of booking changes (docs/mobile/ONE_APP_PLAN.md step 6), from
// one place for every route that writes bookings: before a write it notes the
// bookings it touches, after a successful one it compares (domain/
// staffNotifications.js bookingEvents) and sends what changed. Then it checks
// the waitlist, since a cancelled or moved booking may free a time. All of it
// after the answer is sent, so a slow notification never delays a save.
const { snapshotBookings, announceBookingChange, announceBookableWaitlist } = require("./domain/staffNotifications");
const { bookableEntryIds } = require("./domain/waitlist");

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const NO_BOOKING_CHANGE = /\/(review-prompted|resolve-debt|package-redemptions|confirm)$/;

/** The bookings a request touches, by its path or (a swap) its body. */
const touchedIds = (req) => {
  const ids = [];
  const fromPath = req.path.split("/").find((part) => UUID.test(part));
  if (fromPath) ids.push(fromPath);
  if (req.path === "/swap") ids.push(req.body?.appointment1_id, req.body?.appointment2_id);
  return ids.filter((id) => typeof id === "string" && UUID.test(id));
};

const bookingNotifications = () => async (req, res, next) => {
  if (req.method === "GET" || NO_BOOKING_CHANGE.test(req.path)) return next();
  const ids = touchedIds(req);
  let before = new Map();
  try {
    // The shop isn't known yet (the router checks the login): any shop's,
    // matched to the login's own after the write.
    before = ids.length ? await snapshotBookings(null, ids) : new Map();
  } catch {
    // No snapshot, no notifications: the write itself goes on.
  }
  // A new booking's id comes back in the answer.
  let created = null;
  const json = res.json.bind(res);
  res.json = (body) => {
    if (!ids.length && body && UUID.test(String(body.id || ""))) created = String(body.id);
    return json(body);
  };
  res.on("finish", () => {
    if (res.statusCode >= 300 || !req.shopId) return;
    const shopId = req.shopId;
    const byClient = req.user?.role === "client";
    void (async () => {
      const allIds = created ? [created] : ids;
      const after = await snapshotBookings(shopId, allIds);
      for (const id of allIds) {
        const was = before.get(id) || null;
        if (was && String(was.shop_id) !== String(shopId)) continue;
        await announceBookingChange(shopId, was, after.get(id) || null, { byClient, actorUserId: req.user?.userId });
      }
      await announceBookableWaitlist(shopId, bookableEntryIds);
    })().catch((err) => console.error("Booking notifications error:", err.message));
  });
  next();
};

module.exports = { bookingNotifications, touchedIds };
