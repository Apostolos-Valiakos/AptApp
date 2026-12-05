// Staff notifications through the API (docs/mobile/ONE_APP_PLAN.md step 6):
// a therapist hears of their bookings moved or cancelled and of their client
// arriving, the front desk of a client's online change and of chat; each login
// lists, reads and switches off its own. SN1–SN6.
//
// Run: node --test tests/server/staffNotifications.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import path from "node:path";
import { ROOT, SHOP, api, createTestDb, dropTestDb, sql, startServer, token } from "../offline/helpers.mjs";
const require = createRequire(import.meta.url);
require("dotenv").config({ path: path.join(ROOT, ".env"), quiet: true });
const jwt = require("jsonwebtoken");

const DB = "staff_notifications_test";
const PORT = 3228;
let server;
const as = {};
const ids = {};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// The notifications go out after the answer: wait for them.
const waitFor = async (check, what) => {
  for (let i = 0; i < 40; i++) {
    const value = await check();
    if (value) return value;
    await sleep(150);
  }
  throw new Error(`timed out waiting for ${what}`);
};
const listOf = async (who) => (await as[who]("GET", "/api/v1/staff-notifications")).data;
const kindsOf = async (who) => (await listOf(who)).items.map((n) => n.type);
const clearAll = () => sql(DB, "DELETE FROM staff_notifications");
const at = (hhmm, day = "2031-03-10") => `${day}T${hhmm}:00+02:00`;

before(async () => {
  const uri = createTestDb(DB);
  // A therapist of our own with a staff login, and the desk's logins.
  ids.staff = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('SN Therapist', '${SHOP}') RETURNING id`).split("\n")[0];
  ids.other = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('SN Other', '${SHOP}') RETURNING id`).split("\n")[0];
  ids.staffUser = sql(DB, `INSERT INTO users (username, password, shop_id, role, staff_id) VALUES ('sn.staff', 'x', '${SHOP}', 'staff', '${ids.staff}') RETURNING id`).split("\n")[0];
  ids.desk = sql(DB, `SELECT id FROM users WHERE shop_id='${SHOP}' AND role='frontdesk' ORDER BY id LIMIT 1`);
  ids.admin = sql(DB, `SELECT id FROM users WHERE shop_id='${SHOP}' AND role='admin' ORDER BY id LIMIT 1`);
  ids.client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id, qr_token) VALUES ('Ελένη', 'SN', '${SHOP}', '5e5e5e5e-0000-4000-8000-000000000001') RETURNING id`).split("\n")[0];
  ids.clientUser = sql(DB, `INSERT INTO users (username, password, shop_id, role, client_id) VALUES ('sn.client', 'x', '${SHOP}', 'client', '${ids.client}') RETURNING id`).split("\n")[0];
  ids.service = sql(DB, `SELECT id FROM services WHERE shop_id='${SHOP}' AND is_active AND duration_minutes = 60 ORDER BY id LIMIT 1`);
  server = await startServer(uri, PORT);
  as.desk = api(PORT, token(ids.desk, "frontdesk"));
  as.admin = api(PORT, token(ids.admin, "admin"));
  as.staff = api(PORT, jwt.sign({ userId: ids.staffUser, role: "staff", shopId: SHOP, staffId: ids.staff }, process.env.JWT_SECRET));
  as.client = api(PORT, jwt.sign({ userId: ids.clientUser, role: "client", shopId: SHOP, clientId: ids.client }, process.env.JWT_SECRET));
});
after(() => {
  server?.stop();
  dropTestDb(DB);
});

// What the booking dialog sends for a one-service booking.
const bodyAt = (start, staffId = ids.staff) => ({
  client_id: ids.client, status: "confirmed", save_receipt: true, allow_unavailable: true, allow_overtime: true,
  services: [{ service_id: ids.service, staff_id: staffId, start_time: start, duration_override: 60, price_override: 30 }],
});
const book = async (start, staffId = ids.staff) => {
  const r = await as.desk("POST", "/api/v1/appointments", bodyAt(start, staffId));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data.id;
};

test("SN1 a therapist hears when the desk moves or cancels their booking; a new one isn't announced", async () => {
  clearAll();
  const id = await book(at("11:00"));
  await sleep(600);
  assert.deepEqual(await kindsOf("staff"), [], "a new booking by the desk: nothing");

  const moved = await as.desk("PUT", `/api/v1/appointments/${id}`, bodyAt(at("12:00")));
  assert.equal(moved.status, 200, JSON.stringify(moved.data));
  await waitFor(async () => (await kindsOf("staff")).includes("booking_moved"), "the move");
  assert.match((await listOf("staff")).items[0].body, /→/);

  assert.equal((await as.desk("POST", `/api/v1/appointments/${id}/cancel`, {})).status, 200);
  await waitFor(async () => (await kindsOf("staff")).includes("booking_cancelled"), "the cancellation");
  assert.deepEqual(await kindsOf("desk"), [], "the desk did it: the desk isn't told");
});

test("SN2 a client's online cancellation reaches the front desk and admins, and the therapist", async () => {
  clearAll();
  const id = await book(at("15:00", "2031-03-11"));
  const r = await as.client("POST", `/api/v1/portal/appointments/${id}/cancel`, {});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  await waitFor(async () => (await kindsOf("desk")).includes("online_booking"), "the desk's notification");
  assert.ok((await kindsOf("admin")).includes("online_booking"));
  assert.ok((await kindsOf("staff")).includes("booking_cancelled"));
});

test("SN3 the client's pass scanned: their therapist hears they've arrived", async () => {
  clearAll();
  // A booking later today.
  const later = new Date(Date.now() + 60 * 60000).toISOString();
  await book(later);
  const scan = await as.desk("POST", "/api/v1/qr/scan", { token: "5e5e5e5e-0000-4000-8000-000000000001" });
  assert.equal(scan.status, 200, JSON.stringify(scan.data));
  await waitFor(async () => (await kindsOf("staff")).includes("client_arrived"), "the arrival");
  assert.match((await listOf("staff")).items[0].body, /Ελένη SN/);
});

test("SN4 a kind switched off on the profile isn't sent; only the role's own kinds can be switched", async () => {
  clearAll();
  const settings = (await as.staff("GET", "/api/v1/staff-notifications/settings")).data;
  assert.deepEqual(settings, { kinds: ["booking_moved", "booking_cancelled", "client_arrived"], off: [] });
  assert.equal((await as.staff("PUT", "/api/v1/staff-notifications/settings", { off: ["chat_message"] })).status, 400);
  assert.equal((await as.staff("PUT", "/api/v1/staff-notifications/settings", { off: ["booking_cancelled"] })).status, 200);

  const id = await book(at("17:00", "2031-03-12"));
  assert.equal((await as.desk("POST", `/api/v1/appointments/${id}/cancel`, {})).status, 200);
  await sleep(1200);
  assert.deepEqual(await kindsOf("staff"), []);
  await as.staff("PUT", "/api/v1/staff-notifications/settings", { off: [] });
  assert.equal((await as.client("GET", "/api/v1/staff-notifications")).status, 403, "not for clients");
});

test("SN5 each login reads its own: one, or all", async () => {
  clearAll();
  const id = await book(at("10:00", "2031-03-13"));
  await as.desk("POST", `/api/v1/appointments/${id}/cancel`, {});
  const id2 = await book(at("12:00", "2031-03-13"));
  await as.desk("POST", `/api/v1/appointments/${id2}/cancel`, {});
  await waitFor(async () => (await listOf("staff")).unread_count === 2, "two unread");
  const [first] = (await listOf("staff")).items;
  assert.equal((await as.desk("PUT", `/api/v1/staff-notifications/${first.id}/read`)).status, 200);
  assert.equal((await listOf("staff")).unread_count, 2, "someone else's can't be read for them");
  await as.staff("PUT", `/api/v1/staff-notifications/${first.id}/read`);
  assert.equal((await listOf("staff")).unread_count, 1);
  await as.staff("PUT", "/api/v1/staff-notifications/read-all");
  assert.equal((await listOf("staff")).unread_count, 0);
});

test("SN6 a staff phone is registered to the login, and moves to a client who signs in on it", async () => {
  const phone = "sn-fcm-token-0000000000000001";
  assert.equal((await as.staff("POST", "/api/v1/staff-notifications/push-device", { token: phone })).status, 201);
  assert.equal(sql(DB, `SELECT user_id || '|' || COALESCE(client_id::text, '-') FROM push_devices WHERE token = '${phone}'`), `${ids.staffUser}|-`);
  assert.equal((await as.client("POST", "/api/v1/portal/push-device", { token: phone })).status, 201);
  assert.equal(sql(DB, `SELECT COALESCE(user_id::text, '-') || '|' || client_id FROM push_devices WHERE token = '${phone}'`), `-|${ids.client}`);
});
