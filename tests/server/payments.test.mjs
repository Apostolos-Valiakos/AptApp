// Bookings with money on them: not deleted (cancelled instead), and what was
// paid on a cancelled booking is the client's credit.
//
// Run: node --test tests/server/payments.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { SHOP, api, createTestDb, dropTestDb, sql, startServer, token } from "../offline/helpers.mjs";

const DB = "payments_test";
const PORT = 3199;
let server;
let call;
const ids = {};
let slot = 0;
// Far-future slots nobody has booked; each test gets its own hour.
const nextStart = () => `2027-04-${String(10 + Math.floor(slot / 8)).padStart(2, "0")}T${String(9 + (slot++ % 8)).padStart(2, "0")}:00:00+03:00`;
const book = async (extra = {}) => {
  const r = await call("POST", "/api/v1/appointments", {
    client_id: ids.client,
    status: "confirmed",
    save_receipt: true,
    allow_unavailable: true,
    services: [{ service_id: ids.service, staff_id: ids.staff, start_time: nextStart(), duration_override: 60, price_override: 40 }],
    ...extra,
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data.id;
};
const pay = (appointment_id, amount) =>
  call("POST", "/api/v1/transactions", { appointment_id, client_id: ids.client, amount, payment_method: "cash" });
const exists = (id) => sql(DB, `SELECT count(*) FROM appointments WHERE id = '${id}'`) === "1";
const balance = async () => Number((await call("GET", `/api/v1/clients/${ids.client}/balance`)).data.balance);

before(async () => {
  const uri = createTestDb(DB);
  ids.admin = sql(DB, `SELECT id FROM users WHERE shop_id = '${SHOP}' AND role = 'admin' LIMIT 1`);
  ids.staff = sql(DB, `SELECT id FROM staff WHERE shop_id = '${SHOP}' ORDER BY id LIMIT 1`);
  ids.service = sql(DB, `SELECT id FROM services WHERE shop_id = '${SHOP}' AND is_active AND price > 0 ORDER BY id LIMIT 1`);
  ids.client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('Payments', 'Test', '${SHOP}') RETURNING id`).split("\n")[0];
  server = await startServer(uri, PORT);
  call = api(PORT, token(ids.admin, "admin"));
});
after(() => {
  server?.stop();
  dropTestDb(DB);
});

test("a booking with a payment can't be deleted", async () => {
  const id = await book();
  assert.equal((await pay(id, 15)).status, 200);
  const r = await call("DELETE", `/api/v1/appointments/${id}`);
  assert.equal(r.status, 409);
  assert.equal(r.data.error, "has_payments");
  assert.ok(exists(id), "still there");
  assert.equal(sql(DB, `SELECT count(*) FROM transactions WHERE appointment_id = '${id}'`), "1", "payment still linked");
});

test("nor one whose payments were refunded back to zero", async () => {
  const id = await book();
  await pay(id, 15);
  assert.equal((await call("POST", `/api/v1/appointments/${id}/refund`, { amount: 15, payment_method: "cash", reason: "test" })).status, 200);
  assert.equal((await call("DELETE", `/api/v1/appointments/${id}`)).status, 409);
  assert.ok(exists(id));
});

test("a booking without payments still deletes", async () => {
  const id = await book();
  assert.equal((await call("DELETE", `/api/v1/appointments/${id}`)).status, 200);
  assert.ok(!exists(id));
});

test("a series isn't deleted if any of its bookings has a payment", async () => {
  const first = await book({ recurrence: { freq: "weekly", end_date: "2027-06-30" } });
  const group = sql(DB, `SELECT group_id FROM appointments WHERE id = '${first}'`);
  const later = sql(DB, `SELECT a.id FROM appointments a JOIN appointment_services s ON s.appointment_id = a.id
                         WHERE a.group_id = '${group}' AND a.id <> '${first}' ORDER BY s.start_time LIMIT 1`);
  await pay(later, 10);
  const before = sql(DB, `SELECT count(*) FROM appointments WHERE group_id = '${group}'`);
  assert.equal((await call("DELETE", `/api/v1/appointments/${first}?scope=series`)).status, 409);
  assert.equal(sql(DB, `SELECT count(*) FROM appointments WHERE group_id = '${group}'`), before, "no instance deleted");
});

test("a completed, paid booking can be cancelled; what was paid becomes credit", async () => {
  const id = await book();
  await pay(id, 40); // fully paid → completed
  assert.equal(sql(DB, `SELECT status FROM appointments WHERE id = '${id}'`), "completed");
  const before = await balance();
  const r = await call("POST", `/api/v1/appointments/${id}/cancel`, {});
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(sql(DB, `SELECT status FROM appointments WHERE id = '${id}'`), "cancelled");
  assert.equal(sql(DB, `SELECT count(*) FROM transactions WHERE appointment_id = '${id}'`), "1", "payment kept");
  assert.equal(await balance(), before - 40, "the €40 paid is now the client's credit");
});

test("a cancelled booking that was refunded leaves no credit", async () => {
  const id = await book();
  await pay(id, 20);
  await call("POST", `/api/v1/appointments/${id}/refund`, { amount: 20, payment_method: "cash", reason: "given back" });
  const before = await balance();
  await call("POST", `/api/v1/appointments/${id}/cancel`, {});
  assert.equal(await balance(), before);
});

test("εξόφληση can settle part of a booking's debt, never more than owed", async () => {
  const id = await book(); // 40 €
  const settle = (body) => call("POST", `/api/v1/appointments/${id}/resolve-debt`, body);
  const part = await settle({ mode: "payment", payment_method: "cash", amount: 15 });
  assert.equal(part.status, 200, JSON.stringify(part.data));
  assert.equal(part.data.amount, 15);
  assert.equal(part.data.remaining, 25);
  assert.equal(sql(DB, `SELECT payment_status FROM appointments WHERE id = '${id}'`), "partial");

  const over = await settle({ mode: "payment", payment_method: "cash", amount: 30 });
  assert.equal(over.status, 400);
  assert.equal(over.data.error, "exceeds_owed");
  assert.equal(over.data.owed, 25);
  assert.equal((await settle({ mode: "payment", payment_method: "cash", amount: 0 })).data.error, "invalid_amount");

  // A partial write-off, then the rest with no amount (all that's left).
  assert.equal((await settle({ mode: "write_off", amount: 5 })).data.remaining, 20);
  const rest = await settle({ mode: "payment", payment_method: "card" });
  assert.equal(rest.data.amount, 20);
  assert.equal(rest.data.remaining, 0);
  assert.equal(sql(DB, `SELECT payment_status FROM appointments WHERE id = '${id}'`), "paid");
  assert.equal(sql(DB, `SELECT sum(amount)::numeric(10,2) FROM transactions WHERE appointment_id = '${id}'`), "40.00");
});

test("and part of a manual debt", async () => {
  const debt = await call("POST", `/api/v1/clients/${ids.client}/debts`, { amount: 100, debt_date: "2026-10-01", note: "partial test" });
  assert.equal(debt.status, 201, JSON.stringify(debt.data));
  const debtId = sql(DB, `SELECT id FROM client_debts WHERE client_id = '${ids.client}' AND note = 'partial test'`);
  const settle = (body) => call("POST", `/api/v1/client-debts/${debtId}/resolve`, body);
  const half = await settle({ mode: "payment", payment_method: "cash", amount: 50 });
  assert.equal(half.status, 200, JSON.stringify(half.data));
  assert.equal(half.data.remaining, 50);
  assert.equal((await settle({ mode: "payment", payment_method: "cash", amount: 60 })).data.error, "exceeds_owed");
  const remaining = (await call("GET", `/api/v1/clients/${ids.client}/debts`)).data.find((d) => d.id === debtId).remaining;
  assert.equal(Number(remaining), 50);
});

test("εξόφληση records the day the client paid: an earlier day, never a later one", async () => {
  const today = new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Athens" });
  const day = (id, where) => sql(DB, `SELECT to_char(created_at, 'YYYY-MM-DD') FROM transactions WHERE ${where} = '${id}' ORDER BY created_at DESC LIMIT 1`);

  // A booking's debt paid on an earlier day.
  const appt = await book();
  const settle = (body) => call("POST", `/api/v1/appointments/${appt}/resolve-debt`, body);
  assert.equal((await settle({ mode: "payment", payment_method: "cash", amount: 10, paid_on: "2099-01-01" })).data.error, "invalid_paid_on");
  assert.equal((await settle({ mode: "payment", payment_method: "cash", amount: 10, paid_on: "2026-02-30" })).data.error, "invalid_paid_on");
  assert.equal(sql(DB, `SELECT count(*) FROM transactions WHERE appointment_id = '${appt}'`), "0", "nothing recorded when refused");
  const r = await settle({ mode: "payment", payment_method: "cash", amount: 10, paid_on: "2026-11-20" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(day(appt, "appointment_id"), "2026-11-20");
  // Without a date it's today; a write-off is always today, whatever is sent.
  await settle({ mode: "payment", payment_method: "cash", amount: 10 });
  assert.equal(day(appt, "appointment_id"), today);
  await settle({ mode: "write_off", amount: 5, paid_on: "2026-11-01" });
  assert.equal(sql(DB, `SELECT to_char(created_at, 'YYYY-MM-DD') FROM transactions WHERE appointment_id = '${appt}' AND transaction_type = 'write_off'`), today);

  // A manual debt the same way.
  await call("POST", `/api/v1/clients/${ids.client}/debts`, { amount: 30, debt_date: "2026-10-01", note: "dated payment" });
  const debtId = sql(DB, `SELECT id FROM client_debts WHERE client_id = '${ids.client}' AND note = 'dated payment'`);
  const resolve = (body) => call("POST", `/api/v1/client-debts/${debtId}/resolve`, body);
  assert.equal((await resolve({ mode: "payment", payment_method: "card", paid_on: "2099-01-01" })).data.error, "invalid_paid_on");
  assert.equal((await resolve({ mode: "payment", payment_method: "card", paid_on: "2026-10-15" })).status, 200);
  assert.equal(day(debtId, "client_debt_id"), "2026-10-15");
});

test("a no-show isn't owed: not in the balance, the sidebar, the εξόφληση or the next payment; what was paid on it the shop keeps", async () => {
  const client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('NoShow', 'Debt', '${SHOP}') RETURNING id`).split("\n")[0];
  const balanceOf = async () => Number((await call("GET", `/api/v1/clients/${client}/balance`)).data.balance);
  const pastBooking = async (status, minutes) => {
    const r = await call("POST", "/api/v1/appointments", {
      client_id: client,
      status,
      save_receipt: true,
      allow_unavailable: true,
      services: [{ service_id: ids.service, staff_id: ids.staff, start_time: `2026-11-1${minutes}T10:00:00+02:00`, duration_override: 60, price_override: 40 }],
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
    return r.data.id;
  };
  const missed = await pastBooking("no-show", 0);
  assert.equal(await balanceOf(), 0);
  const past = (await call("GET", `/api/v1/clients/${client}/past-appointments`)).data;
  assert.equal(past.find((a) => a.id === missed).owed, 0);
  assert.equal((await call("GET", `/api/v1/clients/${client}/past-appointments?status=unpaid`)).data.length, 0);
  assert.equal((await call("POST", `/api/v1/appointments/${missed}/resolve-debt`, { mode: "payment", payment_method: "cash" })).status, 404);

  // A deposit on a no-show isn't credit.
  sql(DB, `INSERT INTO transactions (appointment_id, client_id, amount, payment_method, transaction_type, shop_id) VALUES ('${missed}', '${client}', 10, 'cash', 'payment', '${SHOP}')`);
  sql(DB, `UPDATE clients SET outstanding_balance = 0 WHERE id = '${client}'`);
  assert.equal(await balanceOf(), 0);

  // A visit that did happen still counts, and paying more than today's visit
  // settles it, never the no-show.
  const visit = await pastBooking("confirmed", 1);
  assert.equal(await balanceOf(), 40);
  const today = await book({ client_id: client });
  const r = await call("POST", "/api/v1/transactions", { appointment_id: today, client_id: client, amount: 80, payment_method: "cash" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(sql(DB, `SELECT COALESCE(sum(amount), 0)::numeric(10,2) FROM transactions WHERE appointment_id = '${visit}'`), "40.00");
  assert.equal(sql(DB, `SELECT sum(amount)::numeric(10,2) FROM transactions WHERE appointment_id = '${missed}'`), "10.00");
});

test("a package sold with a split payment: the second way can cover part of it, and nothing is refused or invented", async () => {
  const client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('Split', 'Sale', '${SHOP}') RETURNING id`).split("\n")[0];
  const appt = await book({ client_id: client }); // 40 owed
  const type = sql(DB, `INSERT INTO package_types (shop_id, name, service_id, visits, price) VALUES ('${SHOP}', 'Split Test', '${ids.service}', 5, 100) RETURNING id`).split("\n")[0];

  // 140 due: 30 by cash, 110 by card. The cash and 70 of the card pay the package, 40 of the card the booking.
  const r = await call("POST", "/api/v1/transactions", {
    appointment_id: appt,
    client_id: client,
    amount: 0,
    payment_method: "cash",
    package_purchases: [{ package_type_id: type }],
    amount2: 40,
    extras_amount2: 70,
    payment_method2: "card",
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const rows = (where) => sql(DB, `SELECT string_agg(amount || ' ' || payment_method, ', ' ORDER BY payment_method DESC) FROM transactions WHERE client_id = '${client}' AND ${where}`);
  assert.equal(rows("transaction_type = 'package_sale'"), "30.00 cash, 70.00 card");
  assert.equal(rows(`appointment_id = '${appt}'`), "40.00 card");
  assert.equal(sql(DB, `SELECT COUNT(DISTINCT split_group_id) FROM transactions WHERE client_id = '${client}'`), "1");
});

test("the second way can't be said to cover more of a sale than was sold, or pay it by gift card", async () => {
  const client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('Split', 'Refused', '${SHOP}') RETURNING id`).split("\n")[0];
  const appt = await book({ client_id: client });
  const type = sql(DB, `SELECT id FROM package_types WHERE name = 'Split Test' AND shop_id = '${SHOP}'`);
  const body = { appointment_id: appt, client_id: client, amount: 0, payment_method: "cash", package_purchases: [{ package_type_id: type }] };
  assert.equal((await call("POST", "/api/v1/transactions", { ...body, extras_amount2: 101, payment_method2: "card" })).status, 400);
  assert.equal((await call("POST", "/api/v1/transactions", { ...body, extras_amount2: 50, payment_method2: "gift-card" })).status, 400);
  assert.equal(sql(DB, `SELECT count(*) FROM client_packages WHERE client_id = '${client}'`), "0");
  assert.equal(sql(DB, `SELECT count(*) FROM transactions WHERE client_id = '${client}'`), "0");
});

test("a price can change until the appointment is completed", async () => {
  const appt = await book();
  const change = (new_total) => call("POST", `/api/v1/appointments/${appt}/price-change`, { new_total, reason: "test" });
  const total = () => sql(DB, `SELECT SUM(price_override) FROM appointment_services WHERE appointment_id = '${appt}'`);

  assert.equal((await change(25)).status, 200);
  assert.equal(total(), "25.00");

  sql(DB, `UPDATE appointments SET status = 'completed' WHERE id = '${appt}'`);
  const refused = await change(10);
  assert.equal(refused.status, 400);
  assert.equal(refused.data.error, "appointment_completed");
  assert.equal(total(), "25.00");
});

const logged = (id) => sql(DB, `SELECT count(*) FROM deleted_appointments WHERE appointment_id = '${id}'`);

test("a deleted booking is removed, and a copy kept with who, when and why", async () => {
  const appt = await book();
  const r = await call("DELETE", `/api/v1/appointments/${appt}?scope=single`, { reason: "client asked" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(exists(appt), false);

  const log = await call("GET", "/api/v1/reports/deleted-appointments");
  assert.equal(log.status, 200, JSON.stringify(log.data));
  const entry = log.data.find((d) => d.appointment_id === appt);
  assert.equal(entry.client_name, "Test Payments");
  assert.equal(entry.status, "confirmed");
  assert.equal(entry.reason, "client asked");
  assert.equal(entry.deleted_by_user_id, ids.admin);
  assert.equal(Number(entry.total), 40);
  assert.equal(entry.services.length, 1);
  assert.equal(entry.services[0].price, 40);
  assert.ok(entry.services[0].staff);
});

test("the reason is optional; the period filters by when it was deleted", async () => {
  const appt = await book();
  assert.equal((await call("DELETE", `/api/v1/appointments/${appt}?scope=single`)).status, 200);
  assert.equal(sql(DB, `SELECT reason IS NULL FROM deleted_appointments WHERE appointment_id = '${appt}'`), "t");
  const past = await call("GET", "/api/v1/reports/deleted-appointments?from=2020-01-01&to=2020-12-31");
  assert.equal(past.data.some((d) => d.appointment_id === appt), false);
});

test("a booking that can't be deleted leaves nothing in the log", async () => {
  const appt = await book();
  assert.equal((await pay(appt, 10)).status, 200);
  assert.equal((await call("DELETE", `/api/v1/appointments/${appt}?scope=single`)).status, 409);
  assert.equal(logged(appt), "0");
});

test("deleting a repeated booking's series keeps one entry per booking", async () => {
  const group = sql(DB, "SELECT gen_random_uuid()");
  const first = await book();
  const second = await book();
  sql(DB, `UPDATE appointments SET group_id = '${group}' WHERE id IN ('${first}', '${second}')`);
  assert.equal((await call("DELETE", `/api/v1/appointments/${first}?scope=series`, { reason: "series" })).status, 200);
  assert.equal(logged(first), "1");
  assert.equal(logged(second), "1");
});

test("a time block isn't kept in the log", async () => {
  const appt = await book();
  sql(DB, `UPDATE appointments SET is_block = true WHERE id = '${appt}'`);
  assert.equal((await call("DELETE", `/api/v1/appointments/${appt}?scope=single`)).status, 200);
  assert.equal(logged(appt), "0");
});

test("only admins see the log", async () => {
  for (const role of ["frontdesk", "staff"]) {
    const user = sql(DB, `SELECT id FROM users WHERE shop_id = '${SHOP}' AND role = '${role}' LIMIT 1`);
    if (!user) continue;
    const r = await api(PORT, token(user, role))("GET", "/api/v1/reports/deleted-appointments");
    assert.equal(r.status, 403, role);
  }
});

test("a price change's note is required, and goes in the appointment's notes on a new line", async () => {
  const client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('Note', 'Line', '${SHOP}') RETURNING id`).split("\n")[0];
  const appt = await book({ client_id: client, booking_notes: "existing" });
  const notes = () => sql(DB, `SELECT booking_notes FROM appointments WHERE id = '${appt}'`);
  const change = (new_total, reason) => call("POST", `/api/v1/appointments/${appt}/price-change`, { new_total, reason });

  assert.equal((await change(30, "   ")).status, 400);
  assert.equal(notes(), "existing");

  const first = await change(30, "first note");
  assert.equal(first.status, 200);
  assert.equal(first.data.booking_notes, "existing\nfirst note");
  assert.equal(notes(), "existing\nfirst note");
  assert.equal((await change(25, " second note ")).status, 200);
  assert.equal(notes(), "existing\nfirst note\nsecond note");
  assert.equal((await change(25, "same price")).status, 200);
  assert.equal(notes(), "existing\nfirst note\nsecond note\nsame price", "the note is kept even if the total stayed the same");

  assert.equal(sql(DB, `SELECT COALESCE(notes, '') FROM clients WHERE id = '${client}'`), "", "not on the client's card");

  const jwt = createRequire(import.meta.url)("jsonwebtoken");
  const asClient = api(PORT, jwt.sign({ userId: ids.admin, role: "client", clientId: client, shopId: SHOP }, process.env.JWT_SECRET));
  const day = sql(DB, `SELECT to_char(MIN(start_time) AT TIME ZONE 'Europe/Athens', 'YYYY-MM-DD') FROM appointment_services WHERE appointment_id = '${appt}'`);
  const seen = await asClient("GET", `/api/v1/appointments?date=${day}`);
  assert.equal(seen.status, 200, JSON.stringify(seen.data));
  assert.equal(seen.data.find((x) => x.id === appt).booking_notes, null, "the client doesn't get it");
});

test("a client reading their own card doesn't get the shop's notes", async () => {
  const client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id, notes) VALUES ('Own', 'Card', '${SHOP}', 'staff only') RETURNING id`).split("\n")[0];
  const asAdmin = await call("GET", `/api/v1/clients/${client}/full`);
  assert.equal(asAdmin.data.client.notes, "staff only");
  const jwt = createRequire(import.meta.url)("jsonwebtoken");
  const tok = jwt.sign({ userId: ids.admin, role: "client", clientId: client, shopId: SHOP }, process.env.JWT_SECRET);
  const asClient = await api(PORT, tok)("GET", `/api/v1/clients/${client}/full`);
  assert.equal(asClient.status, 200, JSON.stringify(asClient.data));
  assert.equal("notes" in asClient.data.client, false);
});

test("a price change can cover the same-day appointments paid together: shared in proportion, noted on each", async () => {
  const client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('Whole', 'Day', '${SHOP}') RETURNING id`).split("\n")[0];
  const [a, b] = [await book({ client_id: client }), await book({ client_id: client })]; // 40 each
  const r = await call("POST", `/api/v1/appointments/${a}/price-change`, { new_total: 60, reason: "whole day", also_appointment_ids: [b] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const row = (id) => sql(DB, `SELECT SUM(price_override) FROM appointment_services WHERE appointment_id = '${id}'`);
  assert.equal(row(a), "30.00");
  assert.equal(row(b), "30.00");
  assert.deepEqual(r.data.totals, { [a]: 30, [b]: 30 });
  for (const id of [a, b]) {
    assert.equal(sql(DB, `SELECT booking_notes FROM appointments WHERE id = '${id}'`), "whole day");
    assert.equal(sql(DB, `SELECT old_total || ' ' || new_total FROM price_adjustments WHERE appointment_id = '${id}'`), "40.00 30.00");
  }
  assert.equal(await (async () => Number((await call("GET", `/api/v1/clients/${client}/balance`)).data.balance))(), 0, "future bookings aren't debt yet");
});

test("it stops if any of them is completed or another client's, changing nothing", async () => {
  const client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('Whole', 'Stop', '${SHOP}') RETURNING id`).split("\n")[0];
  const a = await book({ client_id: client });
  const done = await book({ client_id: client });
  sql(DB, `UPDATE appointments SET status = 'completed' WHERE id = '${done}'`);
  const other = await book();
  const change = (id) => call("POST", `/api/v1/appointments/${a}/price-change`, { new_total: 10, reason: "x", also_appointment_ids: [id] });
  assert.equal((await change(done)).data.error, "appointment_completed");
  assert.equal((await change(other)).status, 400);
  assert.equal(sql(DB, `SELECT SUM(price_override) FROM appointment_services WHERE appointment_id = '${a}'`), "40.00");
});

test("the new price is what the booking loads with afterwards, and replaces a discount", async () => {
  const client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('Price', 'Stays', '${SHOP}') RETURNING id`).split("\n")[0];
  const start = nextStart();
  const created = await call("POST", "/api/v1/appointments", {
    client_id: client, status: "confirmed", save_receipt: true, allow_unavailable: true,
    discount_type: "percent", discount_value: 10, discount_scope: "services",
    services: [{ service_id: ids.service, staff_id: ids.staff, start_time: start, duration_override: 60, price_override: 40 }],
  });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const appt = created.data.id;
  assert.equal((await call("POST", `/api/v1/appointments/${appt}/price-change`, { new_total: 25, reason: "stay" })).status, 200);

  const day = start.slice(0, 10);
  const loaded = (await call("GET", `/api/v1/appointments?date=${day}`)).data.find((x) => x.id === appt);
  assert.equal(Number(loaded.services[0].price), 25);
  assert.equal(loaded.discount_type, null);
  assert.equal(Number(loaded.discount_amount), 0);
});

test("the log's value is what the booking cost, not reduced twice by its discount", async () => {
  const client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('Log', 'Value', '${SHOP}') RETURNING id`).split("\n")[0];
  const created = await call("POST", "/api/v1/appointments", {
    client_id: client, status: "confirmed", save_receipt: true, allow_unavailable: true,
    discount_type: "percent", discount_value: 10, discount_scope: "services",
    services: [{ service_id: ids.service, staff_id: ids.staff, start_time: nextStart(), duration_override: 60, price_override: 40 }],
  });
  const appt = created.data.id;
  assert.equal((await call("DELETE", `/api/v1/appointments/${appt}?scope=single`)).status, 200);
  assert.equal(sql(DB, `SELECT total FROM deleted_appointments WHERE appointment_id = '${appt}'`), "36.00");
});

const athensDay = (days = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Athens" }).format(new Date(Date.now() + days * 86400000));
const clientFor = (last) => sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('Part', '${last}', '${SHOP}') RETURNING id`).split("\n")[0];
const bookAt = (client, startSql, price = 100) => {
  const appt = sql(DB, `INSERT INTO appointments (client_id, shop_id, status) VALUES ('${client}', '${SHOP}', 'confirmed') RETURNING id`).split("\n")[0];
  sql(DB, `INSERT INTO appointment_services (appointment_id, service_id, staff_id, start_time, price_override, duration_override) VALUES ('${appt}', '${ids.service}', '${ids.staff}', ${startSql}, ${price}, 60)`);
  return appt;
};
const statusOf = (id) => sql(DB, `SELECT status || ' ' || payment_status FROM appointments WHERE id = '${id}'`);
const balanceOf = async (client) => Number((await call("GET", `/api/v1/clients/${client}/balance`)).data.balance);
const payPart = (client, appointment_id, amount, extra = {}) =>
  call("POST", "/api/v1/transactions", { appointment_id, client_id: client, amount, payment_method: "cash", ...extra });

test("a part payment on today's booking completes it, and the rest is owed at once, even if it starts later today", async () => {
  const client = clientFor("Today");
  // The last minute of today in Athens: still to come whenever this runs.
  const appt = bookAt(client, `'${athensDay()} 23:59:00+02'::timestamptz`);
  assert.equal(await balanceOf(client), 0);
  const r = await payPart(client, appt, 50);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(statusOf(appt), "completed partial");
  assert.equal(r.data.new_balance, 50);
  assert.equal(await balanceOf(client), 50);
});

test("a part payment on a past booking completes it too", async () => {
  const client = clientFor("Past");
  const appt = bookAt(client, "NOW() - INTERVAL '2 days'");
  const r = await payPart(client, appt, 30);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(statusOf(appt), "completed partial");
  assert.equal(r.data.new_balance, 70);
});

test("a part payment for a later day is a deposit: it stays confirmed and nothing is owed yet", async () => {
  const client = clientFor("Later");
  const appt = bookAt(client, "NOW() + INTERVAL '7 days'");
  const r = await payPart(client, appt, 50);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(statusOf(appt), "confirmed partial");
  assert.equal(await balanceOf(client), 0);
});

test("the ticked same-day bookings complete together, and the whole remainder is owed", async () => {
  const client = clientFor("Ticked");
  const a = bookAt(client, `'${athensDay()} 23:58:00+02'::timestamptz`, 50);
  const b = bookAt(client, `'${athensDay()} 23:59:00+02'::timestamptz`, 50);
  const r = await payPart(client, a, 50, { appointment_ids: [a, b] });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(statusOf(a), "completed paid");
  assert.match(statusOf(b), /^completed /);
  assert.equal(r.data.new_balance, 50);
});

test("a no-show paid in part stays a no-show", async () => {
  const client = clientFor("Noshow");
  const appt = bookAt(client, "NOW() - INTERVAL '2 days'");
  sql(DB, `UPDATE appointments SET status = 'no-show' WHERE id = '${appt}'`);
  assert.equal((await payPart(client, appt, 10)).status, 200);
  assert.match(statusOf(appt), /^no-show /);
});

test("a written-off visit stays in sales and staff figures, never as money collected, and owes nothing", async () => {
  const client = clientFor("WrittenOff");
  const appt = bookAt(client, "'2027-08-10 10:00:00+03'::timestamptz", 80);
  sql(DB, `UPDATE appointments SET status = 'completed', save_receipt = true WHERE id = '${appt}'`);
  const range = `from=${encodeURIComponent("2027-08-10T00:00:00+03:00")}&to=${encodeURIComponent("2027-08-10T23:59:59+03:00")}`;
  const figures = async () => {
    const finances = (await call("GET", `/api/v1/reports/finances?${range}`)).data;
    const service = (await call("GET", `/api/v1/reports/service-summary?${range}`)).data[0];
    return { sales: finances.total_sales, service };
  };
  const before = await figures();
  assert.equal(before.sales, 80);
  assert.equal(Number(before.service.total_owed), 80);

  const off = await call("POST", `/api/v1/appointments/${appt}/resolve-debt`, { mode: "write_off" });
  assert.equal(off.status, 200, JSON.stringify(off.data));
  assert.equal(statusOf(appt), "completed paid");

  const after = await figures();
  assert.equal(after.sales, 80, "still in sales");
  assert.equal(Number(after.service.total_paid), 0, "not money received");
  assert.equal(Number(after.service.total_owed), 0, "nothing owed");
});

test("CASH is real money that counts with cash, and the cash filter never hides it", async () => {
  const day = "2027-09-15";
  const range = `from=${encodeURIComponent(`${day}T00:00:00+03:00`)}&to=${encodeURIComponent(`${day}T23:59:59+03:00`)}`;
  const client = clientFor("Currency");
  const foreign = bookAt(client, `'${day} 10:00:00+03'::timestamptz`, 30);
  const normal = bookAt(client, `'${day} 12:00:00+03'::timestamptz`, 20);
  assert.equal((await payPart(client, foreign, 30, { payment_method: "CASH" })).status, 200);
  assert.equal((await payPart(client, normal, 20, { payment_method: "cash" })).status, 200);
  assert.equal(statusOf(foreign), "completed paid");
  sql(DB, `UPDATE transactions SET created_at = '${day} 12:00:00+03' WHERE appointment_id IN ('${foreign}', '${normal}')`);

  const daily = await call("GET", `/api/v1/reports/daily?date=${day}`);
  assert.equal(daily.data.total_collected, 50);
  assert.deepEqual(daily.data.by_method, [{ method: "cash", amount: 50 }], "shown as one Μετρητά line");

  const hidden = await call("GET", `/api/v1/reports/daily?date=${day}&excludeCash=true`);
  assert.equal(hidden.data.total_collected, 30, "the filter hides cash but not CASH");
  assert.deepEqual(hidden.data.by_method, [{ method: "cash", amount: 30 }]);
  const noCard = await call("GET", `/api/v1/reports/daily?date=${day}&excludeCard=true`);
  assert.equal(noCard.data.total_collected, 50, "the card filter doesn't touch it");
  const finances = await call("GET", `/api/v1/reports/finances?${range}&excludeCash=true`);
  assert.equal(finances.data.total_payments, 30);
  assert.equal(finances.data.total_sales, 30);

  const refund = await call("POST", `/api/v1/appointments/${foreign}/refund`, { amount: 5, payment_method: "CASH", reason: "test" });
  assert.equal(refund.status, 200, JSON.stringify(refund.data));
  const type = sql(DB, `INSERT INTO package_types (shop_id, name, service_id, visits, price) VALUES ('${SHOP}', 'CASH Test', '${ids.service}', 5, 40) RETURNING id`).split("\n")[0];
  const debtAppt = bookAt(client, "NOW() - INTERVAL '2 days'", 10);
  assert.equal((await call("POST", `/api/v1/appointments/${debtAppt}/resolve-debt`, { mode: "payment", payment_method: "CASH" })).status, 200);
  const third = bookAt(client, `'${day} 14:00:00+03'::timestamptz`, 10);
  const sale = await payPart(client, third, 0, { payment_method: "CASH", package_purchases: [{ package_type_id: type }] });
  assert.equal(sale.status, 200, JSON.stringify(sale.data));
  assert.equal(sql(DB, `SELECT payment_method FROM transactions WHERE client_id = '${client}' AND transaction_type = 'package_sale'`), "CASH");
});

test("the debts tile's clients add up to the tile, for the same dates and filters", async () => {
  const day = "2026-08-20";
  const range = `from=${encodeURIComponent(`${day}T00:00:00+03:00`)}&to=${encodeURIComponent(`${day}T23:59:59+03:00`)}`;
  const owes = clientFor("TileOwes");
  const over = clientFor("TileOver");
  bookAt(owes, `'${day} 10:00:00+03'::timestamptz`, 60);
  const settled = bookAt(owes, `'${day} 09:00:00+03'::timestamptz`, 15);
  const part = bookAt(owes, `'${day} 11:00:00+03'::timestamptz`, 40);
  const extra = bookAt(over, `'${day} 12:00:00+03'::timestamptz`, 20);
  sql(DB, `UPDATE appointments SET status = 'confirmed', save_receipt = true WHERE client_id IN ('${owes}', '${over}')`);
  sql(DB, `INSERT INTO transactions (appointment_id, client_id, amount, payment_method, transaction_type, shop_id) VALUES ('${part}', '${owes}', 10, 'card', 'payment', '${SHOP}'), ('${settled}', '${owes}', 15, 'card', 'payment', '${SHOP}'), ('${extra}', '${over}', 25, 'card', 'payment', '${SHOP}')`);

  const tile = (await call("GET", `/api/v1/reports/finances?${range}`)).data.total_debt;
  const details = (await call("GET", `/api/v1/reports/finances/details?${range}&kind=debts`)).data;
  const mine = details.rows.filter((d) => [owes, over].includes(d.client_id));
  assert.deepEqual(mine.map((d) => [d.client, d.owed]), [["TileOwes Part", 60], ["TileOwes Part", 30], ["TileOver Part", -5]], "one row per booking still owing");
  assert.equal(details.total, Math.round(tile * 100) / 100);
  const bare = api(PORT, token(ids.admin, "admin"), { reauth: false });
  assert.equal((await bare("GET", `/api/v1/reports/finances/details?${range}&kind=debts`)).status, 403, "behind the retyped password like the page");
});

test("every tile's list adds up to the tile, with and without the cash filter", async () => {
  const day = "2026-08-21";
  const client = clientFor("TileAll");
  const done = bookAt(client, `'${day} 10:00:00+03'::timestamptz`, 70);
  const gone = bookAt(client, `'${day} 12:00:00+03'::timestamptz`, 30);
  sql(DB, `UPDATE appointments SET status = 'completed', save_receipt = true WHERE id = '${done}'`);
  sql(DB, `UPDATE appointments SET status = 'cancelled' WHERE id = '${gone}'`);
  sql(DB, `INSERT INTO transactions (appointment_id, client_id, amount, payment_method, transaction_type, shop_id, created_at) VALUES ('${done}', '${client}', 50, 'cash', 'payment', '${SHOP}', '${day} 10:30+03'), ('${done}', '${client}', 20, 'CASH', 'payment', '${SHOP}', '${day} 10:31+03')`);
  sql(DB, `INSERT INTO expenses (shop_id, kind, expense_date, amount, description, payment_method) VALUES ('${SHOP}', 'daily', '${day}', 12, 'tile test', 'card')`);
  for (const filter of ["", "&excludeCash=true"]) {
    const range = `from=${encodeURIComponent(`${day}T00:00:00+03:00`)}&to=${encodeURIComponent(`${day}T23:59:59+03:00`)}${filter}`;
    const tiles = (await call("GET", `/api/v1/reports/finances?${range}`)).data;
    const analytics = (await call("GET", `/api/v1/reports/analytics?${range}`)).data;
    const list = async (kind) => (await call("GET", `/api/v1/reports/finances/details?${range}&kind=${kind}`)).data;
    const r2 = (n) => Math.round(n * 100) / 100;
    assert.equal((await list("sales")).total, r2(tiles.total_sales), `sales${filter}`);
    assert.equal((await list("payments")).total, r2(tiles.total_payments), `payments${filter}`);
    assert.equal((await list("debts")).total, r2(tiles.total_debt), `debts${filter}`);
    assert.equal((await list("expenses")).total, r2(tiles.total_expenses), `expenses${filter}`);
    assert.equal((await list("net")).total, r2(tiles.net_profit), `net${filter}`);
    assert.equal((await list("today")).total, r2(tiles.collected_today), `today${filter}`);
    const cancels = await list("cancellations");
    assert.equal(cancels.summary.rate.toFixed(1), analytics.cancellation_rate, `cancellations${filter}`);
    assert.ok(cancels.rows.some((r) => r.appointment_id === gone));
    const retention = await list("retention");
    assert.equal(retention.summary.returning, analytics.returning_clients);
    assert.equal(retention.summary.new, analytics.new_clients);
  }
  const bad = await call("GET", "/api/v1/reports/finances/details?kind=everything");
  assert.equal(bad.status, 400);
});

test("a booking paid by two ways: the filters hide only the service that way paid for", async () => {
  const day = "2027-10-12";
  const range = `from=${encodeURIComponent(`${day}T00:00:00+03:00`)}&to=${encodeURIComponent(`${day}T23:59:59+03:00`)}`;
  const client = clientFor("TwoWays");
  const appt = bookAt(client, `'${day} 10:00:00+03'::timestamptz`, 40); // the massage
  const sauna = sql(DB, `INSERT INTO appointment_services (appointment_id, service_id, staff_id, start_time, price_override, duration_override) VALUES ('${appt}', '${ids.service}', '${ids.staff}', '${day} 11:00:00+03', 15, 60) RETURNING id`);
  const r = await payPart(client, appt, 40, { payment_method: "cash", amount2: 15, payment_method2: "card" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  sql(DB, `UPDATE appointments SET status = 'completed', save_receipt = true WHERE id = '${appt}'`);
  assert.equal(sql(DB, `SELECT string_agg(COALESCE(aps.price_override, 0) || '=' || sp.paid_with, ' ' ORDER BY aps.start_time) FROM appointment_services aps JOIN appointment_service_payments sp ON sp.appointment_service_id = aps.id WHERE aps.appointment_id = '${appt}'`), "40.00=cash 15.00=card", "matched by amount");

  const day0 = await call("GET", `/api/v1/appointments?date=${day}`);
  const svcs = day0.data.find((x) => x.id === appt).services;
  assert.deepEqual(svcs.map((x) => x.paid_with), ["cash", "card"], "the calendar learns which way paid each");

  const fin = async (filter) => (await call("GET", `/api/v1/reports/finances?${range}${filter}`)).data;
  assert.equal((await fin("")).total_sales, 55);
  assert.equal((await fin("&excludeCash=true")).total_sales, 15, "only the sauna stays");
  assert.equal((await fin("&excludeCard=true")).total_sales, 40, "only the massage stays");
  assert.equal((await fin("&excludeCash=true")).total_debt, 0, "nothing looks owed");
  const sales = await call("GET", `/api/v1/reports/finances/details?${range}&excludeCash=true&kind=sales`);
  assert.equal(sales.data.total, 15);

  // Amounts that match no service: the filtered way's money comes off the
  // cheapest service first, then reduces the next one, so what's shown is the
  // other way's money.
  sql(DB, `UPDATE transactions SET amount = 30 WHERE appointment_id = '${appt}' AND payment_method = 'cash'`);
  sql(DB, `UPDATE transactions SET amount = 25 WHERE appointment_id = '${appt}' AND payment_method = 'card'`);
  assert.equal(sql(DB, `SELECT string_agg(COALESCE(aps.price_override, 0) || ':' || sp.hidden_cash || '/' || sp.hidden_card || '/' || sp.hidden_both, ' ' ORDER BY aps.start_time) FROM appointment_services aps JOIN appointment_service_payments sp ON sp.appointment_service_id = aps.id WHERE aps.appointment_id = '${appt}'`),
    "40.00:15.00/10.00/40.00 15.00:15.00/15.00/15.00", "cheapest first");
  assert.equal((await fin("&excludeCash=true")).total_sales, 25, "the card's 25 shows");
  assert.equal((await fin("&excludeCard=true")).total_sales, 30, "the cash's 30 shows");
  assert.equal((await fin("&excludeCash=true&excludeCard=true")).total_sales, 0);
  assert.equal((await fin("&excludeCash=true")).total_debt, 0, "still nothing looks owed");
  const left = await call("GET", `/api/v1/reports/finances/details?${range}&excludeCash=true&kind=sales`);
  assert.equal(left.data.total, 25);
  const day1 = await call("GET", `/api/v1/appointments?date=${day}`);
  assert.deepEqual(day1.data.find((x) => x.id === appt).services.map((x) => Number(x.hidden.cash)), [15, 15], "the calendar gets the hidden amounts");
  assert.ok(sauna);
});

test("a period's payments are the shop's local days: not the evening before, and up to midnight", async () => {
  // Stored as the shop's local time (no time zone), like every payment.
  const at = (local, amount) =>
    sql(DB, `INSERT INTO transactions (client_id, amount, payment_method, transaction_type, created_at, shop_id)
             VALUES ('${ids.client}', ${amount}, 'cash', 'sale', TIMESTAMP '${local}', '${SHOP}') RETURNING id`).split("\n")[0];
  const evening = at("2031-05-19 22:30", 1.11);
  const noon = at("2031-05-20 12:00", 2.22);
  const late = at("2031-05-20 23:30", 4.44);
  // 20/05/2031 as the Analytics page sends it: Athens midnight to midnight (UTC+3 in May).
  const day = "from=2031-05-19T21:00:00.000Z&to=2031-05-20T20:59:59.999Z";
  for (const kind of ["payments", "net"]) {
    const r = await call("GET", `/api/v1/reports/finances/details?kind=${kind}&${day}`);
    assert.equal(r.status, 200, JSON.stringify(r.data));
    const ids_ = r.data.rows.filter((row) => [evening, noon, late].map(String).includes(String(row.id))).map((row) => String(row.id));
    assert.deepEqual(ids_.sort(), [noon, late].map(String).sort(), `${kind}: 12:00 and 23:30 on the 20th, not 22:30 on the 19th`);
  }
});

test("a refund keeps the booking's paid state in step: partial, unpaid, then paid again", async () => {
  const id = await book();
  const state = () => sql(DB, `SELECT payment_status || ' ' || deposit_amount FROM appointments WHERE id = '${id}'`);
  await pay(id, 40);
  assert.equal(state(), "paid 40.00");
  const part = await call("POST", `/api/v1/appointments/${id}/refund`, { amount: 15, payment_method: "cash", reason: "part" });
  assert.equal(part.status, 200);
  assert.equal(part.data.payment_status, "partial");
  assert.equal(state(), "partial 25.00");
  await call("POST", `/api/v1/appointments/${id}/refund`, { amount: 25, payment_method: "cash", reason: "rest" });
  assert.equal(state(), "unpaid 0.00");
  // Paid again from the start.
  await pay(id, 40);
  assert.equal(sql(DB, `SELECT payment_status FROM appointments WHERE id = '${id}'`), "paid");
});

test("the payment's ways, and moving a payment from card to cash in one step", async () => {
  const id = await book();
  const card = await call("POST", "/api/v1/transactions", { appointment_id: id, client_id: ids.client, amount: 40, payment_method: "card" });
  assert.equal(card.status, 200, JSON.stringify(card.data));
  const before = await balance();

  const ways = await call("GET", `/api/v1/appointments/${id}/payment-methods`);
  assert.deepEqual(ways.data, { methods: [{ method: "card", net: 40 }], last_method: "card" });

  // Only what was paid that way can move; the two ways must differ.
  assert.equal((await call("POST", `/api/v1/appointments/${id}/change-payment-method`, { from_method: "card", to_method: "cash", amount: 41 })).status, 400);
  assert.equal((await call("POST", `/api/v1/appointments/${id}/change-payment-method`, { from_method: "cash", to_method: "card", amount: 10 })).status, 400);
  assert.equal((await call("POST", `/api/v1/appointments/${id}/change-payment-method`, { from_method: "card", to_method: "card", amount: 10 })).status, 400);

  const moved = await call("POST", `/api/v1/appointments/${id}/change-payment-method`, { from_method: "card", to_method: "cash", amount: 40, note: "λάθος" });
  assert.equal(moved.status, 200, JSON.stringify(moved.data));
  assert.equal(moved.data.payment_status, "paid");
  assert.equal(
    sql(DB, `SELECT string_agg(payment_method || ' ' || amount || ' ' || transaction_type, ', ' ORDER BY id) FROM transactions WHERE appointment_id = '${id}'`),
    "card 40.00 payment, card -40.00 refund, cash 40.00 payment",
  );
  assert.match(sql(DB, `SELECT reason FROM transactions WHERE appointment_id = '${id}' AND transaction_type = 'refund'`), /Κάρτα → Μετρητά · λάθος/);
  assert.equal(sql(DB, `SELECT payment_status FROM appointments WHERE id = '${id}'`), "paid");
  assert.equal(await balance(), before, "what the client owes doesn't change");
  // The cash filter now hides the service; the card one doesn't.
  assert.equal(sql(DB, `SELECT paid_with || ' ' || hidden_cash || ' ' || hidden_card FROM appointment_service_payments WHERE appointment_id = '${id}'`), "cash 40.00 0.00");
  const after = await call("GET", `/api/v1/appointments/${id}/payment-methods`);
  assert.deepEqual(after.data, { methods: [{ method: "cash", net: 40 }], last_method: "cash" });
});

test("total sales: gift cards, packages and memberships count when sold, products sold on their own too; debt doesn't change", async () => {
  const client = clientFor("SalesParts");
  const day = "2027-08-20";
  const range = `from=${encodeURIComponent(`${day}T00:00:00+03:00`)}&to=${encodeURIComponent(`${day}T23:59:59+03:00`)}`;
  const appt = bookAt(client, `'${day} 10:00:00+03'::timestamptz`, 50);
  sql(DB, `UPDATE appointments SET status = 'completed', save_receipt = true WHERE id = '${appt}'`);
  // €20 of it paid with a gift card bought earlier with cash (its sale was another day).
  const card = sql(DB, `INSERT INTO gift_cards (card_number, customer_name, initial_amount, remaining_balance, purchase_payment_method, shop_id, expires_at)
                        VALUES ('SP-${Date.now()}', 'x', 20, 0, 'cash', '${SHOP}', '2030-01-01') RETURNING id`).split("\n")[0];
  const txn = (amount, method, type, extra = "") =>
    sql(DB, `INSERT INTO transactions (appointment_id, client_id, amount, payment_method, transaction_type, shop_id, created_at${extra ? ", gift_card_id" : ""})
             VALUES (${type === "payment" ? `'${appt}'` : "NULL"}, '${client}', ${amount}, '${method}', '${type}', '${SHOP}', TIMESTAMP '${day} 12:00'${extra ? `, '${extra}'` : ""})`);
  txn(20, "gift-card", "payment", card);
  txn(100, "card", "gift_card_sale");
  txn(60, "cash", "package_sale");
  txn(30, "card", "membership_sale");
  sql(DB, `INSERT INTO product_sales (quantity, total_price, sale_date, shop_id) VALUES (1, 15, TIMESTAMPTZ '${day} 11:00:00+03', '${SHOP}')`);

  const all = (await call("GET", `/api/v1/reports/finances?${range}`)).data;
  // 50 of services, less the 20 a gift card paid (counted when it was sold), + 15 + 100 + 60 + 30.
  assert.equal(all.total_sales, 235);
  assert.deepEqual(
    [all.total_sales_parts.gift_card_used, all.total_sales_parts.own_products, all.total_sales_parts.packages_sold],
    [20, 15, 60],
  );
  // Debt is what the bookings still owe: 50 − 20, whatever else was sold.
  assert.equal(all.total_debt, 30);

  // Ctrl+8 (card hidden): the gift card and membership sold by card leave the total.
  const noCard = (await call("GET", `/api/v1/reports/finances?${range}&excludeCard=true`)).data;
  assert.equal(noCard.total_sales, 105);
});

// A payment's leftover (after the booking paid and its ticked same-day ones)
// goes to the client's older debt: bookings that have happened and manual
// debts, oldest first. Never to a booking still to come, such as next week's
// repeat: that one stays unpaid until it's paid for itself.
const dayAt = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  d.setHours(3, 0, 0, 0); // 03:00, when the shop has no bookings
  return d.toISOString();
};
const freshClient = (name) =>
  sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('${name}', 'Leftover', '${SHOP}') RETURNING id`).split("\n")[0];
const bookFor = async (client_id, start_time) => {
  const r = await call("POST", "/api/v1/appointments", {
    client_id,
    status: "confirmed",
    save_receipt: true,
    allow_unavailable: true,
    services: [{ service_id: ids.service, staff_id: ids.staff, start_time, duration_override: 60, price_override: 40 }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data.id;
};
// A date (YYYY-MM-DD) `days` from today, for manual debts.
const toDay = (days) => {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};
const paidOn = (id) => Number(sql(DB, `SELECT COALESCE(SUM(amount), 0) FROM transactions WHERE appointment_id = '${id}'`));
const debtLeft = (id) =>
  Number(sql(DB, `SELECT d.amount - COALESCE((SELECT SUM(amount) FROM transactions WHERE client_debt_id = d.id), 0) FROM client_debts d WHERE d.id = '${id}'`));

test("a payment's leftover pays older bookings and manual debts, oldest first, never a booking still to come", async () => {
  const client = freshClient("Repeat");
  const older = await bookFor(client, dayAt(-30));
  const open = await bookFor(client, dayAt(-1));
  const repeat = await bookFor(client, dayAt(6)); // the open one, repeated a week later
  const debt = await call("POST", `/api/v1/clients/${client}/debts`, { amount: 20, debt_date: toDay(-10), note: "leftover test" });
  assert.equal(debt.status, 201, JSON.stringify(debt.data));
  const debtId = sql(DB, `SELECT id FROM client_debts WHERE client_id = '${client}'`);

  // What the payment tab offers: this booking (40) + the client's balance (older 40 + debt 20).
  const r = await call("POST", "/api/v1/transactions", { appointment_id: open, client_id: client, amount: 100, payment_method: "cash" });
  assert.equal(r.status, 200, JSON.stringify(r.data));

  assert.equal(paidOn(open), 40);
  assert.equal(paidOn(older), 40);
  assert.equal(debtLeft(debtId), 0, "the manual debt is settled by the payment too");
  assert.equal(paidOn(repeat), 0, "next week's repeat got nothing");
  assert.equal(sql(DB, `SELECT payment_status FROM appointments WHERE id = '${repeat}'`), "unpaid");
  assert.equal(Number(sql(DB, `SELECT outstanding_balance FROM clients WHERE id = '${client}'`)), 0);
});

test("more than the booking and the older debt is refused, rather than paid on a booking still to come", async () => {
  const client = freshClient("Overpay");
  const open = await bookFor(client, dayAt(-1));
  const repeat = await bookFor(client, dayAt(6));
  const r = await call("POST", "/api/v1/transactions", { appointment_id: open, client_id: client, amount: 80, payment_method: "cash" });
  assert.equal(r.status, 400, JSON.stringify(r.data));
  assert.equal(paidOn(open), 0, "nothing is recorded");
  assert.equal(paidOn(repeat), 0);
});

test("a booking still to come is paid when it's the one paid for, or ticked with it", async () => {
  const client = freshClient("Ahead");
  const later = await bookFor(client, dayAt(6));
  const r = await call("POST", "/api/v1/transactions", { appointment_id: later, client_id: client, amount: 40, payment_method: "cash" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(paidOn(later), 40);
});

// A fully paid booking is locked: front desk can't change what was paid for
// (services, prices, discount, products, status) but can move it (time,
// staff, length, room), change its client and its notes; an admin can still
// change everything (unlocking it in the dialog).
const asFrontDesk = () => api(PORT, token(ids.admin, "frontdesk"));
// What the booking dialog sends when it saves this booking unchanged.
const loadForEdit = async (id) => {
  const [client_id, status, internal_notes, booking_notes, deposit_amount, payment_status] = sql(
    DB, `SELECT client_id, status, COALESCE(internal_notes, ''), COALESCE(booking_notes, ''), deposit_amount, payment_status FROM appointments WHERE id = '${id}'`,
  ).split("|");
  const services = sql(DB, `SELECT service_id, staff_id, to_char(start_time AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS"Z"'), duration_override, price_override
                            FROM appointment_services WHERE appointment_id = '${id}' ORDER BY start_time`)
    .split("\n").filter(Boolean)
    .map((line) => {
      const [service_id, staff_id, start_time, duration_override, price_override] = line.split("|");
      return { service_id, staff_id, start_time, duration_override: Number(duration_override), price_override: Number(price_override) };
    });
  return { client_id, status, internal_notes, booking_notes, deposit_amount: Number(deposit_amount), payment_status, save_receipt: true, allow_unavailable: true, allow_overtime: true, services, products: [] };
};
const startOf = (id) => sql(DB, `SELECT to_char(min(start_time) AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI') FROM appointment_services WHERE appointment_id = '${id}'`);

test("a fully paid booking: front desk can move it and change its notes, not its services, price or status", async () => {
  const id = await book();
  await pay(id, 40);
  assert.equal(sql(DB, `SELECT payment_status FROM appointments WHERE id = '${id}'`), "paid");
  const body = await loadForEdit(id);
  const before = startOf(id);

  // Moved: two weeks later (a slot no other test books), the same service at the same price.
  const moved = { ...body, services: body.services.map((s) => ({ ...s, start_time: new Date(new Date(s.start_time).getTime() + 14 * 864e5).toISOString() })) };
  const r = await asFrontDesk()("PUT", `/api/v1/appointments/${id}`, moved);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const after = startOf(id);
  assert.notEqual(after, before, "moved");

  for (const [what, change] of [
    ["the price", { services: moved.services.map((s) => ({ ...s, price_override: 25 })) }],
    ["a service added", { services: [...moved.services, { ...moved.services[0], start_time: new Date(new Date(moved.services[0].start_time).getTime() + 3600e3).toISOString() }] }],
    ["the status", { status: "no_show" }],
  ]) {
    const refused = await asFrontDesk()("PUT", `/api/v1/appointments/${id}`, { ...moved, ...change });
    assert.equal(refused.status, 409, `${what}: ${JSON.stringify(refused.data)}`);
    assert.equal(refused.data.error, "paid_locked", what);
  }
  assert.equal(startOf(id), after, "the refused changes left it where it was moved");
  assert.equal(sql(DB, `SELECT round(price_override) FROM appointment_services WHERE appointment_id = '${id}'`), "40");

  const notes = await asFrontDesk()("PUT", `/api/v1/appointments/${id}`, { ...(await loadForEdit(id)), internal_notes: "πλήρωσε μετρητά" });
  assert.equal(notes.status, 200, JSON.stringify(notes.data));
  assert.equal(sql(DB, `SELECT internal_notes FROM appointments WHERE id = '${id}'`), "πλήρωσε μετρητά");
  assert.equal(sql(DB, `SELECT payment_status FROM appointments WHERE id = '${id}'`), "paid");
  assert.equal(paidOn(id), 40, "the payment is untouched");
});

test("an admin can still change a paid booking, and front desk can change one that's only part paid", async () => {
  const id = await book();
  await pay(id, 40);
  const body = await loadForEdit(id);
  // Three weeks later: a slot no other test books.
  const later = { ...body, services: body.services.map((s) => ({ ...s, start_time: new Date(new Date(s.start_time).getTime() + 21 * 864e5).toISOString() })) };
  assert.equal((await call("PUT", `/api/v1/appointments/${id}`, later)).status, 200, "admin");

  const part = await book();
  await pay(part, 10);
  const partBody = await loadForEdit(part);
  const partLater = { ...partBody, services: partBody.services.map((s) => ({ ...s, start_time: new Date(new Date(s.start_time).getTime() + 22 * 864e5).toISOString() })) };
  const r = await asFrontDesk()("PUT", `/api/v1/appointments/${part}`, partLater);
  assert.equal(r.status, 200, JSON.stringify(r.data));
});

test("front desk swaps a paid booking only with one at the same prices (a swap moves the prices too)", async () => {
  const paid = await book();
  await pay(paid, 40);
  const dearer = await book({ services: [{ service_id: ids.service, staff_id: ids.staff, start_time: nextStart(), duration_override: 60, price_override: 55 }] });
  const before = startOf(paid);
  const r = await asFrontDesk()("POST", "/api/v1/appointments/swap", { appointment1_id: paid, appointment2_id: dearer });
  assert.equal(r.status, 409, JSON.stringify(r.data));
  assert.equal(startOf(paid), before);

  const same = await book();
  const otherStart = startOf(same);
  const ok = await asFrontDesk()("POST", "/api/v1/appointments/swap", { appointment1_id: paid, appointment2_id: same });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(startOf(paid), otherStart, "swapped");
  assert.equal(paidOn(paid), 40);
});

// A gift card sold at the till is booked on the staff member named
// Δωροκάρτες: every line on it lasts 10 minutes, whatever is sent; other
// staff keep what was sent.
test("a line on the Δωροκάρτες staff member is saved at 10 minutes, on booking and on every edit", async () => {
  const giftCards = sql(DB, `INSERT INTO staff (name, shop_id, is_active) VALUES ('Δωροκάρτες', '${SHOP}', true) RETURNING id`).split("\n")[0];
  const minutes = (id) => sql(DB, `SELECT string_agg(duration_override::text, ',' ORDER BY start_time) FROM appointment_services WHERE appointment_id = '${id}'`);
  const start = nextStart();
  const later = new Date(new Date(start).getTime() + 3600e3).toISOString();
  const id = await book({
    allow_overtime: true,
    services: [
      { service_id: ids.service, staff_id: giftCards, start_time: start, duration_override: 60, price_override: 40 },
      { service_id: ids.service, staff_id: ids.staff, start_time: later, duration_override: 45, price_override: 40 },
    ],
  });
  assert.equal(minutes(id), "10,45");

  const body = { ...(await loadForEdit(id)) };
  body.services = body.services.map((s) => ({ ...s, duration_override: 90 }));
  const r = await call("PUT", `/api/v1/appointments/${id}`, body);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(minutes(id), "10,90");

  // Moved onto it from another staff member: 10 minutes too.
  body.services = body.services.map((s) => ({ ...s, staff_id: giftCards, duration_override: 30 }));
  assert.equal((await call("PUT", `/api/v1/appointments/${id}`, body)).status, 200);
  assert.equal(minutes(id), "10,10");
});

// Dec 2026: a product line's own discount (the booking dialog's products tab),
// percent or euros off the line, with the booking's discount on top when it
// includes products. The sale is stored at what was charged; the line before
// any discount and its own discount come back for editing; once paid in full,
// front desk can't change it.
test("a product line's own discount is saved, the booking's discount comes on top, and it's locked once paid", async () => {
  const inventory = sql(DB, `SELECT pi.id FROM product_inventory pi JOIN products p ON p.id = pi.product_id
                             WHERE p.shop_id = '${SHOP}' ORDER BY pi.id LIMIT 1`);
  sql(DB, `UPDATE product_inventory SET stock_quantity = 50 WHERE id = '${inventory}'`);
  const start = nextStart();
  const services = [{ service_id: ids.service, staff_id: ids.staff, start_time: start, duration_override: 60, price_override: 40 }];
  const products = [{ product_id: inventory, quantity: 2, price: 20, discount_type: "percent", discount_value: 10 }];
  const made = await call("POST", "/api/v1/appointments", {
    client_id: ids.client, status: "confirmed", save_receipt: true, allow_unavailable: true, allow_overtime: true,
    services, products, discount_type: "percent", discount_value: 10, discount_scope: "products",
  });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  const id = made.data.id;
  // 2 × €20 = €40, less 10% = €36, less the booking's 10% = €32.40.
  assert.equal(sql(DB, `SELECT total_price || '|' || list_total || '|' || line_discount_type || '|' || line_discount_value FROM product_sales WHERE appointment_id = '${id}'`), "32.40|40.00|percent|10.00");

  const day = start.slice(0, 10);
  const loaded = (await call("GET", `/api/v1/appointments?date=${day}`)).data.find((x) => x.id === id);
  assert.deepEqual(
    loaded.products.map((p) => [Number(p.price), p.quantity, p.discount_type, Number(p.discount_value)]),
    [[20, 2, "percent", 10]],
    "the dialog gets the price before any discount and the line's own discount",
  );

  // Euros off, no booking discount: €40 − €5 = €35.
  const edited = await call("PUT", `/api/v1/appointments/${id}`, {
    client_id: ids.client, status: "confirmed", save_receipt: true, allow_unavailable: true, allow_overtime: true,
    services, products: [{ ...products[0], discount_type: "fixed", discount_value: 5 }],
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.data));
  assert.equal(sql(DB, `SELECT total_price || '|' || line_discount_type FROM product_sales WHERE appointment_id = '${id}'`), "35.00|fixed");

  // Paid in full (€40 + €35): front desk can't change the product's discount.
  await pay(id, 75);
  // Paid in full, the booking is completed: the dialog sends it as it is.
  const body = {
    client_id: ids.client, status: sql(DB, `SELECT status FROM appointments WHERE id = '${id}'`), save_receipt: true, allow_unavailable: true, allow_overtime: true, payment_status: "paid", deposit_amount: 75,
    services, products: [{ ...products[0], discount_type: "fixed", discount_value: 5 }],
  };
  const same = await asFrontDesk()("PUT", `/api/v1/appointments/${id}`, { ...body, internal_notes: "ok" });
  assert.equal(same.status, 200, JSON.stringify(same.data));
  const changed = await asFrontDesk()("PUT", `/api/v1/appointments/${id}`, { ...body, products: [{ ...products[0], discount_type: "fixed", discount_value: 10 }] });
  assert.equal(changed.status, 409, JSON.stringify(changed.data));
  assert.equal(changed.data.error, "paid_locked");
});
