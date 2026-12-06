// Rooms (docs/rooms/ROOMS_PLAN.md): the shop's rooms, who manages them, and
// the room each booking line is done in.
//
// Run: node --test tests/server/rooms.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { SHOP, api, createTestDb, dropTestDb, sql, startServer, token } from "../offline/helpers.mjs";

const DB = "rooms_test";
const PORT = 3221;
let server;
let admin;
const ids = {};

before(async () => {
  const uri = createTestDb(DB);
  ids.admin = sql(DB, `SELECT id FROM users WHERE shop_id = '${SHOP}' AND role = 'admin' LIMIT 1`);
  ids.staff = sql(DB, `SELECT id FROM staff WHERE shop_id = '${SHOP}' AND COALESCE(capacity, 1) = 1 ORDER BY id LIMIT 1`);
  ids.service = sql(DB, `SELECT id FROM services WHERE shop_id = '${SHOP}' AND is_active AND price > 0 ORDER BY id LIMIT 1`);
  ids.client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('Rooms', 'Test', '${SHOP}') RETURNING id`).split("\n")[0];
  server = await startServer(uri, PORT);
  admin = api(PORT, token(ids.admin, "admin"));
});
after(() => {
  server?.stop();
  dropTestDb(DB);
});

const as = (role) => api(PORT, token(ids.admin, role));
const addRoom = async (body) => {
  const r = await admin("POST", "/api/v1/rooms", body);
  assert.equal(r.status, 201, JSON.stringify(r.data));
  return r.data;
};

test("admins add, change and list rooms; new ones go last", async () => {
  const one = await addRoom({ name: "Δωμάτιο 1" });
  assert.equal(one.capacity, 1, "one person unless said otherwise");
  assert.equal(one.is_active, true);
  const two = await addRoom({ name: " Διπλό ", capacity: 2, color: "#aa8844" });
  assert.equal(two.name, "Διπλό");
  assert.ok(two.sort_order > one.sort_order);

  const changed = await admin("PUT", `/api/v1/rooms/${one.id}`, { capacity: 3 });
  assert.equal(changed.status, 200, JSON.stringify(changed.data));
  assert.equal(changed.data.capacity, 3);
  assert.equal(changed.data.name, "Δωμάτιο 1", "only what was sent changes");

  const list = (await admin("GET", "/api/v1/rooms")).data;
  assert.deepEqual(list.filter((r) => [one.id, two.id].includes(r.id)).map((r) => r.name), ["Δωμάτιο 1", "Διπλό"]);
});

test("a room's fields are checked", async () => {
  for (const [body, error] of [
    [{ name: "" }, "invalid_name"],
    [{ name: "X", capacity: 0 }, "invalid_capacity"],
    [{ name: "X", capacity: 1.5 }, "invalid_capacity"],
    [{ name: "X", color: "red" }, "invalid_color"],
  ]) {
    const r = await admin("POST", "/api/v1/rooms", body);
    assert.equal(r.status, 400, JSON.stringify(body));
    assert.equal(r.data.error, error);
  }
});

test("front desk and staff read the rooms but can't change them; clients can't read them", async () => {
  const room = await addRoom({ name: "Μόνο διάβασμα" });
  for (const role of ["frontdesk", "staff"]) {
    assert.equal((await as(role)("GET", "/api/v1/rooms")).status, 200, role);
    assert.equal((await as(role)("POST", "/api/v1/rooms", { name: "Όχι" })).status, 403, role);
    assert.equal((await as(role)("PUT", `/api/v1/rooms/${room.id}`, { capacity: 2 })).status, 403, role);
    assert.equal((await as(role)("DELETE", `/api/v1/rooms/${room.id}`)).status, 403, role);
  }
  assert.equal((await as("client")("GET", "/api/v1/rooms")).status, 403);
});

test("a room never used can be deleted; one a booking used can only be made inactive", async () => {
  const unused = await addRoom({ name: "Προσωρινό" });
  assert.equal((await admin("DELETE", `/api/v1/rooms/${unused.id}`)).status, 200);

  const used = await addRoom({ name: "Χρησιμοποιημένο" });
  const appt = sql(DB, `INSERT INTO appointments (client_id, shop_id, status) VALUES ('${ids.client}', '${SHOP}', 'confirmed') RETURNING id`).split("\n")[0];
  sql(DB, `INSERT INTO appointment_services (appointment_id, service_id, staff_id, start_time, shop_id, room_id)
           VALUES ('${appt}', '${ids.service}', '${ids.staff}', '2027-05-03 10:00+03', '${SHOP}', '${used.id}')`);
  const r = await admin("DELETE", `/api/v1/rooms/${used.id}`);
  assert.equal(r.status, 409);
  assert.equal(r.data.error, "room_in_use");
  const off = await admin("PUT", `/api/v1/rooms/${used.id}`, { is_active: false });
  assert.equal(off.data.is_active, false);
  assert.equal(off.data.used, true);
});

test("another shop's room can't be changed", async () => {
  const other = sql(DB, `SELECT id FROM shops WHERE id <> '${SHOP}' LIMIT 1`);
  if (!other) return;
  const theirs = sql(DB, `INSERT INTO rooms (shop_id, name) VALUES ('${other}', 'Ξένο') RETURNING id`).split("\n")[0];
  assert.equal((await admin("PUT", `/api/v1/rooms/${theirs}`, { capacity: 4 })).status, 404);
  assert.equal((await admin("DELETE", `/api/v1/rooms/${theirs}`)).status, 404);
  assert.ok(!(await admin("GET", "/api/v1/rooms")).data.some((r) => r.id === theirs));
});

// Step 2: each booking line carries its room; no capacity rule yet.
let slot = 0;
// Far-future hours nobody has booked; each booking its own.
const nextStart = () => `2027-07-${String(5 + Math.floor(slot / 8)).padStart(2, "0")}T${String(9 + (slot++ % 8)).padStart(2, "0")}:00:00+03:00`;
const line = (room_id, start_time = nextStart()) => ({ service_id: ids.service, staff_id: ids.staff, start_time, duration_override: 60, price_override: 40, room_id });
const bookIn = async (room_id, extra = {}, who = admin) => {
  const r = await who("POST", "/api/v1/appointments", { client_id: ids.client, status: "confirmed", save_receipt: true, allow_unavailable: true, services: [line(room_id)], ...extra });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data.id;
};
const roomsOf = (apptId) => sql(DB, `SELECT COALESCE(room_id::text, '-') FROM appointment_services WHERE appointment_id = '${apptId}' ORDER BY start_time`).split("\n");
const lineOf = async (apptId) => {
  // That day, up to the next (the end is exclusive, as the calendar asks).
  const [day, next] = sql(DB, `SELECT to_char(d, 'YYYY-MM-DD') || '|' || to_char(d + 1, 'YYYY-MM-DD')
                               FROM (SELECT (MIN(start_time) AT TIME ZONE 'Europe/Athens')::date AS d FROM appointment_services WHERE appointment_id = '${apptId}') x`).split("|");
  const list = (await admin("GET", `/api/v1/appointments?start=${day}&end=${next}`)).data;
  return list.find((a) => a.id === apptId);
};

test("a booking line keeps its room: saved, read back with the room's name, changed or cleared by an edit", async () => {
  const room = await addRoom({ name: "Δωμάτιο Α", color: "#336699" });
  const other = await addRoom({ name: "Δωμάτιο Β" });
  const id = await bookIn(room.id);
  assert.deepEqual(roomsOf(id), [room.id]);
  const read = await lineOf(id);
  assert.equal(read.services[0].room_id, room.id);
  assert.equal(read.services[0].room_name, "Δωμάτιο Α");
  assert.equal(read.services[0].room_color, "#336699");

  const services = read.services.map((s) => ({ service_id: s.service_id, staff_id: s.staff_id, start_time: s.start_time, duration_override: 60, price_override: 40, room_id: other.id }));
  // allow_overtime: what the dialog sends once the edit's overtime is confirmed.
  const body = { client_id: ids.client, status: "confirmed", save_receipt: true, allow_unavailable: true, allow_overtime: true, services };
  assert.equal((await admin("PUT", `/api/v1/appointments/${id}`, body)).status, 200);
  assert.deepEqual(roomsOf(id), [other.id]);
  assert.equal((await admin("PUT", `/api/v1/appointments/${id}`, { ...body, services: services.map((s) => ({ ...s, room_id: null })) })).status, 200);
  assert.deepEqual(roomsOf(id), ["-"], "no room is allowed");
});

test("a room from another shop, or one that doesn't exist, is refused", async () => {
  const other = sql(DB, `SELECT id FROM shops WHERE id <> '${SHOP}' LIMIT 1`);
  const theirs = other ? sql(DB, `INSERT INTO rooms (shop_id, name) VALUES ('${other}', 'Ξένο 2') RETURNING id`).split("\n")[0] : "00000000-0000-0000-0000-00000000abcd";
  const r = await admin("POST", "/api/v1/appointments", { client_id: ids.client, status: "confirmed", save_receipt: true, allow_unavailable: true, services: [line(theirs)] });
  assert.equal(r.status, 422, JSON.stringify(r.data));
  assert.equal(r.data.error, "invalid_room");
});

test("a series and the repeat dialog's dates keep the room on every date", async () => {
  const room = await addRoom({ name: "Σειρά" });
  const first = line(room.id, "2027-09-06T10:00:00+03:00");
  const series = await admin("POST", "/api/v1/appointments", { client_id: ids.client, status: "confirmed", save_receipt: true, allow_unavailable: true, services: [first], recurrence: { freq: "weekly", end_date: "2027-09-20" } });
  assert.equal(series.status, 200, JSON.stringify(series.data));
  const group = sql(DB, `SELECT group_id FROM appointments WHERE id = '${series.data.id}'`);
  assert.deepEqual([...new Set(sql(DB, `SELECT aps.room_id FROM appointment_services aps JOIN appointments a ON a.id = aps.appointment_id WHERE a.group_id = '${group}'`).split("\n"))], [room.id]);

  const repeat = await admin("POST", "/api/v1/appointments", {
    client_id: ids.client, status: "new", save_receipt: true, allow_unavailable: true,
    services: [line(room.id, "2027-10-04T11:00:00+03:00")], instance_starts: ["2027-10-11T08:00:00.000Z", "2027-10-18T08:00:00.000Z"],
  });
  assert.equal(repeat.status, 200, JSON.stringify(repeat.data));
  assert.equal(sql(DB, `SELECT count(*) FROM appointment_services WHERE room_id = '${room.id}' AND start_time >= '2027-10-01'`), "2");
});

test("a swap trades the rooms too", async () => {
  const a = await addRoom({ name: "Swap A" });
  const b = await addRoom({ name: "Swap B" });
  const one = await bookIn(a.id);
  const two = await bookIn(b.id);
  assert.equal((await admin("POST", "/api/v1/appointments/swap", { appointment1_id: one, appointment2_id: two })).status, 200);
  assert.deepEqual(roomsOf(one), [b.id]);
  assert.deepEqual(roomsOf(two), [a.id]);
});

test("a paid booking: front desk can change its room (not what was paid for), and its notes still save", async () => {
  const room = await addRoom({ name: "Πληρωμένο" });
  const other = await addRoom({ name: "Άλλο" });
  const id = await bookIn(room.id);
  assert.equal((await admin("POST", "/api/v1/transactions", { appointment_id: id, client_id: ids.client, amount: 40, payment_method: "cash" })).status, 200);
  const read = await lineOf(id);
  const services = read.services.map((s) => ({ service_id: s.service_id, staff_id: s.staff_id, start_time: s.start_time, duration_override: s.duration_minutes, price_override: s.charged, room_id: s.room_id }));
  const body = { client_id: ids.client, status: read.status, save_receipt: true, allow_overtime: true, services };
  const frontDesk = as("frontdesk");
  const moved = await frontDesk("PUT", `/api/v1/appointments/${id}`, { ...body, services: services.map((s) => ({ ...s, room_id: other.id })) });
  assert.equal(moved.status, 200, JSON.stringify(moved.data));
  assert.deepEqual(roomsOf(id), [other.id]);
  const repriced = await frontDesk("PUT", `/api/v1/appointments/${id}`, { ...body, services: services.map((s) => ({ ...s, room_id: other.id, price_override: 1 })) });
  assert.equal(repriced.status, 409, JSON.stringify(repriced.data));
  assert.equal(repriced.data.error, "paid_locked");
  const notes = await frontDesk("PUT", `/api/v1/appointments/${id}`, { ...body, services: services.map((s) => ({ ...s, room_id: other.id })), internal_notes: "ok" });
  assert.equal(notes.status, 200, JSON.stringify(notes.data));
  assert.deepEqual(roomsOf(id), [other.id]);
});

