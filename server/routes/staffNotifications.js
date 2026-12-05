// Staff notifications (docs/mobile/ONE_APP_PLAN.md step 6): the list behind
// the bell, marking them read, which kinds a login wants, and the staff app's
// phone for phone notifications. Each login sees only its own.
const express = require("express");
const { asyncHandler } = require("../http");
const pool = require("../db");
const { kindsFor } = require("../domain/staffNotifications");

const deviceToken = (body) => {
  const token = typeof body?.token === "string" ? body.token.trim() : "";
  return token.length >= 20 && token.length <= 4096 ? token : null;
};

module.exports = function staffNotificationsRouter({ authenticateToken, notForClients, safeUUID }) {
  const router = express.Router();
  const staffOnly = [authenticateToken, notForClients];

  router.get("/staff-notifications", ...staffOnly, asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT id, type, title, body, url, read_at, created_at FROM staff_notifications
       WHERE user_id = $1 ORDER BY created_at DESC LIMIT 50`,
      [req.user.userId],
    );
    const unread = await pool.query("SELECT count(*)::int AS n FROM staff_notifications WHERE user_id = $1 AND read_at IS NULL", [req.user.userId]);
    res.json({ items: rows, unread_count: unread.rows[0].n });
  }));

  router.put("/staff-notifications/read-all", ...staffOnly, asyncHandler(async (req, res) => {
    await pool.query("UPDATE staff_notifications SET read_at = NOW() WHERE user_id = $1 AND read_at IS NULL", [req.user.userId]);
    res.json({ success: true });
  }));

  router.put("/staff-notifications/:id/read", ...staffOnly, asyncHandler(async (req, res) => {
    const id = safeUUID(req.params.id);
    if (!id) return res.status(400).json({ error: "Invalid id" });
    await pool.query("UPDATE staff_notifications SET read_at = COALESCE(read_at, NOW()) WHERE id = $1 AND user_id = $2", [id, req.user.userId]);
    res.json({ success: true });
  }));

  // The kinds this login can get (by role) and the ones switched off.
  router.get("/staff-notifications/settings", ...staffOnly, asyncHandler(async (req, res) => {
    const { rows } = await pool.query("SELECT notifications_off FROM users WHERE id = $1", [req.user.userId]);
    res.json({ kinds: kindsFor(req.user.role), off: rows[0]?.notifications_off || [] });
  }));

  router.put("/staff-notifications/settings", ...staffOnly, asyncHandler(async (req, res) => {
    const kinds = kindsFor(req.user.role);
    const off = req.body?.off;
    if (!Array.isArray(off) || !off.every((k) => kinds.includes(k))) {
      return res.status(400).json({ error: "off must list some of this role's kinds", kinds });
    }
    await pool.query("UPDATE users SET notifications_off = $1 WHERE id = $2", [[...new Set(off)], req.user.userId]);
    res.json({ kinds, off: [...new Set(off)] });
  }));

  // The staff app's phone: a token belongs to whoever signed in on it last.
  router.post("/staff-notifications/push-device", ...staffOnly, asyncHandler(async (req, res) => {
    const token = deviceToken(req.body);
    if (!token) return res.status(400).json({ error: "invalid_token" });
    if (!req.shopId) return res.status(400).json({ error: "no_shop" });
    const platform = req.body.platform === "ios" ? "ios" : "android";
    await pool.query(
      `INSERT INTO push_devices (user_id, client_id, shop_id, token, platform) VALUES ($1, NULL, $2, $3, $4)
       ON CONFLICT (token) DO UPDATE
         SET user_id = EXCLUDED.user_id, client_id = NULL, shop_id = EXCLUDED.shop_id, platform = EXCLUDED.platform, last_seen_at = NOW()`,
      [req.user.userId, req.shopId, token, platform],
    );
    res.status(201).json({ success: true });
  }));

  router.delete("/staff-notifications/push-device", ...staffOnly, asyncHandler(async (req, res) => {
    const token = deviceToken(req.body);
    if (!token) return res.status(400).json({ error: "invalid_token" });
    await pool.query("DELETE FROM push_devices WHERE token = $1 AND user_id = $2", [token, req.user.userId]);
    res.json({ success: true });
  }));

  return router;
};
