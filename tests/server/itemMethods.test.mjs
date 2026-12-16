// A way of paying chosen per service and product: the cash filter (Ctrl+1)
// hides only what was paid in cash, the card filter only what was paid by
// card. And without a choice, cash that matches no items is taken from the
// products first.
//
// Run: node --test tests/server/itemMethods.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { SHOP, api, createTestDb, dropTestDb, sql, startServer, token } from "../offline/helpers.mjs";

const DB = "item_methods_test";
const PORT = 3240;
let server;
let call;
const ids = {};
let slot = 0;
// Far-future slots nobody has booked; each booking gets its own hour.
const nextStart = () => `2027-05-${String(10 + Math.floor(slot / 8)).padStart(2, "0")}T${String(9 + (slot++ % 8)).padStart(2, "0")}:00:00+03:00`;
const book = async (price, products = []) => {
  const r = await call("POST", "/api/v1/appointments", {
    client_id: ids.client,
    status: "confirmed",
    save_receipt: true,
    allow_unavailable: true,
    services: [{ service_id: ids.service, staff_id: ids.staff, start_time: nextStart(), duration_override: 60, price_override: price }],
    products: products.map((p) => ({ product_id: ids.product, quantity: 1, price: p })),
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data.id;
};
const pay = (body) => call("POST", "/api/v1/transactions", { client_id: ids.client, ...body });
const hidden = (id) =>
  sql(DB, `SELECT hidden_cash || '/' || hidden_card FROM appointment_service_payments WHERE appointment_id = '${id}'`);
const paidBy = (id) =>
  sql(DB, `SELECT string_agg(payment_method || ' ' || amount, ', ' ORDER BY payment_method) FROM transactions WHERE appointment_id = '${id}'`);
const items = (method, productMethods) => [
  { kind: "service", item_id: ids.service, occurrence: 1, method },
  ...productMethods.map((m, i) => ({ kind: "product", item_id: ids.product, occurrence: i + 1, method: m })),
];

before(async () => {
  const uri = createTestDb(DB);
  ids.admin = sql(DB, `SELECT id FROM users WHERE shop_id = '${SHOP}' AND role = 'admin' LIMIT 1`);
  ids.staff = sql(DB, `SELECT id FROM staff WHERE shop_id = '${SHOP}' ORDER BY id LIMIT 1`);
  ids.service = sql(DB, `SELECT id FROM services WHERE shop_id = '${SHOP}' AND is_active AND price > 0 ORDER BY id LIMIT 1`);
  ids.product = sql(DB, `SELECT pi.id FROM product_inventory pi JOIN products p ON p.id = pi.product_id WHERE p.shop_id = '${SHOP}' ORDER BY pi.id LIMIT 1`);
  sql(DB, `UPDATE product_inventory SET stock_quantity = 1000 WHERE id = '${ids.product}'`);
  ids.client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('Item', 'Ways', '${SHOP}') RETURNING id`).split("\n")[0];
  server = await startServer(uri, PORT);
  call = api(PORT, token(ids.admin, "admin"));
});
after(() => {
  server?.stop();
  dropTestDb(DB);
});

test("service by card, product in cash: only the card filter hides the service", async () => {
  const id = await book(49, [46]);
  const r = await pay({
    appointment_id: id, amount: 46, payment_method: "cash", amount2: 49, payment_method2: "card",
    item_methods: items("card", ["cash"]),
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(hidden(id), "0.00/49.00");
  assert.equal(paidBy(id), "card 49.00, cash 46.00");
});

test("a product paid in cash: hidden by the cash filter, and sent with the booking", async () => {
  const id = await book(49, [46]);
  await pay({
    appointment_id: id, amount: 46, payment_method: "cash", amount2: 49, payment_method2: "card",
    item_methods: items("card", ["cash"]),
  });
  assert.equal(
    sql(DB, `SELECT hidden_cash || '/' || hidden_card || ' ' || paid_with FROM appointment_product_payments WHERE appointment_id = '${id}'`),
    "46.00/0.00 cash",
  );
  const day = sql(DB, `SELECT to_char(MIN(start_time) AT TIME ZONE 'Europe/Athens', 'YYYY-MM-DD') FROM appointment_services WHERE appointment_id = '${id}'`);
  const loaded = (await call("GET", `/api/v1/appointments?date=${day}`)).data.find((a) => a.id === id);
  assert.deepEqual(loaded.products.map((p) => [Number(p.charged), p.paid_with, Number(p.hidden.cash), Number(p.hidden.card)]), [[46, "cash", 46, 0]]);
});

test("service in cash, product by card: the cash filter hides the service", async () => {
  const id = await book(49, [46]);
  const r = await pay({
    appointment_id: id, amount: 46, payment_method: "card", amount2: 49, payment_method2: "cash",
    item_methods: items("cash", ["card"]),
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(hidden(id), "49.00/0.00");
});

test("the second way pays this booking's items, the first the ticked same-day booking", async () => {
  const id = await book(40, [20]);
  const sibling = await book(30);
  const r = await pay({
    appointment_id: id, appointment_ids: [id, sibling],
    amount: 70, payment_method: "card", amount2: 20, payment_method2: "cash",
    item_methods: items("card", ["cash"]),
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(paidBy(id), "card 40.00, cash 20.00");
  assert.equal(paidBy(sibling), "card 30.00");
  assert.equal(hidden(id), "0.00/40.00");
  assert.equal(hidden(sibling), "0.00/30.00");
});

test("the choice outlives saving the booking again", async () => {
  const id = await book(49, [46]);
  await pay({
    appointment_id: id, amount: 46, payment_method: "cash", amount2: 49, payment_method2: "card",
    item_methods: items("card", ["cash"]),
  });
  sql(DB, `DELETE FROM appointment_services WHERE appointment_id = '${id}'`);
  sql(DB, `INSERT INTO appointment_services (appointment_id, service_id, staff_id, start_time, duration_override, price_override, shop_id)
           VALUES ('${id}', '${ids.service}', '${ids.staff}', '2027-05-30T10:00:00+03:00', 60, 49, '${SHOP}')`);
  assert.equal(hidden(id), "0.00/49.00");
});

test("a payment moved to another way since makes the choice stale", async () => {
  const id = await book(49, [46]);
  await pay({
    appointment_id: id, amount: 46, payment_method: "cash", amount2: 49, payment_method2: "card",
    item_methods: items("card", ["cash"]),
  });
  sql(DB, `UPDATE transactions SET payment_method = 'card' WHERE appointment_id = '${id}' AND payment_method = 'cash'`);
  assert.equal(hidden(id), "0.00/49.00", "all card now: the card filter hides it, the cash one doesn't");
});

test("without a choice, cash that matches nothing is taken from the products first", async () => {
  const id = await book(49, [46, 27]);
  const r = await pay({ appointment_id: id, amount: 100, payment_method: "cash", amount2: 22, payment_method2: "card" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  // Cash 100 covers the products (73) and 27 of the service: 22 stays shown.
  assert.equal(hidden(id), "27.00/22.00");
});

test("a malformed choice is refused", async () => {
  const id = await book(40);
  for (const item_methods of [[{ kind: "service", item_id: ids.service, occurrence: 1, method: "gift-card" }], [{ kind: "x" }], "card"]) {
    const r = await pay({ appointment_id: id, amount: 40, payment_method: "card", item_methods });
    assert.equal(r.status, 400, JSON.stringify(item_methods));
  }
  assert.equal(paidBy(id), "", "nothing recorded");
});
