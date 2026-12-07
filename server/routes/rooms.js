// The shop's rooms: /api/v1/rooms (docs/rooms/ROOMS_PLAN.md §4.1).
// Everyone working in the shop reads them (the booking dialog and the
// calendar need them); admins and super admins add, change and remove them.
// A room any booking used is never deleted, only made inactive, so old
// bookings keep its name.
const express = require("express");
const { HttpError, asyncHandler } = require("../http");
// onlyAdmins: admin and super admin.
const { onlyAdmins, notForClients } = require("../middleware/auth");

// A request's room fields, checked: { name, capacity, sort_order, is_active,
// color }, only those it sends (a PUT may change one), or { problem }.
const readRoom = (body, { creating }) => {
  const room = {};
  if (creating || body.name !== undefined) {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name || name.length > 100) return { problem: "invalid_name" };
    room.name = name;
  }
  if (creating || body.capacity !== undefined) {
    const capacity = body.capacity === undefined ? 1 : Number(body.capacity);
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 100) return { problem: "invalid_capacity" };
    room.capacity = capacity;
  }
  if (body.sort_order !== undefined) {
    const order = Number(body.sort_order);
    if (!Number.isInteger(order)) return { problem: "invalid_order" };
    room.sort_order = order;
  }
  if (body.is_active !== undefined) room.is_active = !!body.is_active;
  if (body.color !== undefined) {
    if (body.color !== null && !/^#[0-9a-f]{6}$/i.test(String(body.color))) return { problem: "invalid_color" };
    room.color = body.color;
  }
  return { room };
};

module.exports = function roomsRouter({ authenticateToken, pool, safeUUID }) {
  const router = express.Router();
  const roomId = (req) => {
    const id = safeUUID(req.params.id);
    if (!id) throw new HttpError(400, { error: "invalid_id" });
    return id;
  };

  router.get("/rooms", authenticateToken, notForClients, asyncHandler(async (req, res) => {
    const { rows } = await pool.query(
      `SELECT id, name, capacity, sort_order, is_active, color,
              EXISTS (SELECT 1 FROM appointment_services WHERE room_id = r.id) AS used
       FROM rooms r WHERE shop_id = $1
       ORDER BY is_active DESC, sort_order, name`,
      [req.shopId],
    );
    res.json(rows);
  }, { log: "Rooms list error:" }));

  router.post("/rooms", authenticateToken, onlyAdmins, asyncHandler(async (req, res) => {
    const { room, problem } = readRoom(req.body, { creating: true });
    if (problem) throw new HttpError(400, { error: problem });
    // New rooms go last unless an order is given.
    const order = room.sort_order ?? Number((await pool.query("SELECT COALESCE(MAX(sort_order), -1) + 1 AS next FROM rooms WHERE shop_id = $1", [req.shopId])).rows[0].next);
    const { rows } = await pool.query(
      `INSERT INTO rooms (shop_id, name, capacity, sort_order, is_active, color)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, name, capacity, sort_order, is_active, color, false AS used`,
      [req.shopId, room.name, room.capacity, order, room.is_active ?? true, room.color ?? null],
    );
    res.status(201).json(rows[0]);
  }, { log: "Room create error:" }));

  router.put("/rooms/:id", authenticateToken, onlyAdmins, asyncHandler(async (req, res) => {
    const id = roomId(req);
    const { room, problem } = readRoom(req.body, { creating: false });
    if (problem) throw new HttpError(400, { error: problem });
    const fields = Object.keys(room);
    if (!fields.length) throw new HttpError(400, { error: "nothing_to_change" });
    const sets = fields.map((f, i) => `${f} = $${i + 3}`).join(", ");
    const { rows } = await pool.query(
      `UPDATE rooms SET ${sets} WHERE id = $1 AND shop_id = $2
       RETURNING id, name, capacity, sort_order, is_active, color,
                 EXISTS (SELECT 1 FROM appointment_services WHERE room_id = rooms.id) AS used`,
      [id, req.shopId, ...fields.map((f) => room[f])],
    );
    if (!rows[0]) throw new HttpError(404, { error: "not_found" });
    res.json(rows[0]);
  }, { log: "Room update error:" }));

  router.delete("/rooms/:id", authenticateToken, onlyAdmins, asyncHandler(async (req, res) => {
    const id = roomId(req);
    const used = await pool.query("SELECT 1 FROM appointment_services WHERE room_id = $1 LIMIT 1", [id]);
    if (used.rows.length) throw new HttpError(409, { error: "room_in_use" });
    const { rowCount } = await pool.query("DELETE FROM rooms WHERE id = $1 AND shop_id = $2", [id, req.shopId]);
    if (!rowCount) throw new HttpError(404, { error: "not_found" });
    res.json({ success: true });
  }, { log: "Room delete error:" }));

  return router;
};
