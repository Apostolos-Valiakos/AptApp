// The staff bonus report and rules: who may see and change them, which
// bookings count (completed ones, and past ones not cancelled or no-shows, by
// shop day), each line at its list price, and a rule kept from its date.
//
// Run: node --test tests/server/bonus.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { SHOP, api, createTestDb, dropTestDb, sql, startServer, token } from "../offline/helpers.mjs";

const DB = "bonus_test";
const PORT = 3216;
let server;
let admin;
let frontdesk;
const ids = {};

// The bonus counts a line at its service's list price (Dec 2026), so a test
// line at a price is booked on a service of that price, with no variations.
const priced = new Map();
const serviceAt = (price) => {
  if (!priced.has(price)) {
    priced.set(price, sql(DB, `INSERT INTO services (name, category, duration_minutes, price, shop_id) VALUES ('Bonus ${price}', 'Test', 60, ${price}, '${SHOP}') RETURNING id`).split("\n")[0]);
  }
  return priced.get(price);
};
// A booking with one service for the test staff member, in shop time.
const book = (local, minutes, price, status = "completed", staffId = ids.staff, serviceId = serviceAt(price)) => {
  const appt = sql(
    DB,
    `INSERT INTO appointments (client_id, status, shop_id) VALUES ('${ids.client}', '${status}', '${SHOP}') RETURNING id`,
  ).split("\n")[0];
  sql(
    DB,
    `INSERT INTO appointment_services (appointment_id, service_id, staff_id, start_time, duration_override, price_override, shop_id)
     VALUES ('${appt}', '${serviceId}', '${staffId}', TIMESTAMP '${local}' AT TIME ZONE 'Europe/Athens', ${minutes}, ${price}, '${SHOP}')`,
  );
  return appt;
};
const report = async (from, to, as = admin) => as("GET", `/api/v1/reports/bonus?from=${from}&to=${to}`);
const mine = (r) => r.data.staff.find((s) => s.staff_id === ids.staff);

before(async () => {
  const uri = createTestDb(DB);
  server = await startServer(uri, PORT);
  const adminId = sql(DB, `SELECT id FROM users WHERE shop_id = '${SHOP}' AND role = 'admin' LIMIT 1`);
  admin = api(PORT, token(adminId, "admin"));
  frontdesk = api(PORT, token(adminId, "frontdesk"));
  ids.staff = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('Bonus Tester', '${SHOP}') RETURNING id`).split("\n")[0];
  ids.place = sql(DB, `INSERT INTO staff (name, shop_id, capacity) VALUES ('Bonus Place', '${SHOP}', 4) RETURNING id`).split("\n")[0];
  ids.client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('Bonus', 'Client', '${SHOP}') RETURNING id`).split("\n")[0];
  ids.service = sql(DB, `SELECT id FROM services WHERE shop_id = '${SHOP}' ORDER BY id LIMIT 1`);
});
after(() => {
  server?.stop();
  dropTestDb(DB);
});

test("after 5 hours of completed services in a day, 10% of the price of the time past them", async () => {
  book("2030-03-04 09:00", 120, 40);
  book("2030-03-04 11:00", 120, 40);
  // Requirement changed (24/11/2026): a service with 30′ or less past the threshold earns the rule's fixed €2.20.
  book("2030-03-04 13:00", 90, 45); // crosses at 5h: 30 of 90 minutes past, €2.20 (10% would be €1.50)
  book("2030-03-04 14:30", 60, 30); // €3
  // Not completed: don't count towards the hours or the bonus.
  book("2030-03-04 15:30", 60, 100, "confirmed");
  book("2030-03-04 16:30", 60, 100, "cancelled");
  book("2030-03-04 17:30", 60, 100, "no-show");

  const r = await report("2030-03-04", "2030-03-04");
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const row = mine(r);
  assert.deepEqual([row.days_worked, row.minutes, row.extra_minutes, row.bonus], [1, 390, 90, 5.2]);
  assert.deepEqual(row.days[0].services.map((s) => [s.how, s.bonus]), [["last", 2.2], ["percent", 3]]);
});

test("the day is the shop's day: a service late in the evening stays on that day", async () => {
  book("2030-03-05 19:00", 300, 50);
  book("2030-03-05 23:30", 60, 40); // 00:30 the next day, but started on the 5th
  const row = mine(await report("2030-03-05", "2030-03-05"));
  assert.equal(row.bonus, 4);
  assert.equal(mine(await report("2030-03-06", "2030-03-06")), undefined);
});

test("a changed rule applies from its date; earlier days keep the old one", async () => {
  book("2030-04-01 09:00", 360, 60); // 1h past of 6h at €60: €1 at 10%
  book("2030-04-02 09:00", 360, 60);
  const saved = await admin("POST", `/api/v1/staff/${ids.staff}/bonus-rules`, { effective_from: "2030-04-02", enabled: true, threshold_minutes: 240, percent: 15 });
  assert.equal(saved.status, 201, JSON.stringify(saved.data));
  const row = mine(await report("2030-04-01", "2030-04-02"));
  // The 2nd: 2h past of 6h at 15% of €60 = €3.
  assert.deepEqual(row.days.map((d) => [d.date, d.percent, d.bonus]), [["2030-04-01", 10, 1], ["2030-04-02", 15, 3]]);

  // The same date again replaces that rule rather than adding a second.
  await admin("POST", `/api/v1/staff/${ids.staff}/bonus-rules`, { effective_from: "2030-04-02", enabled: false, threshold_minutes: 240, percent: 15 });
  const rules = (await admin("GET", `/api/v1/staff/${ids.staff}/bonus-rules`)).data.rules;
  assert.equal(rules.filter((x) => x.effective_from === "2030-04-02").length, 1);
  assert.deepEqual(mine(await report("2030-04-01", "2030-04-02")).days.map((d) => d.date), ["2030-04-01"], "off from the 2nd");

  const removed = await admin("DELETE", `/api/v1/staff/${ids.staff}/bonus-rules/${rules[0].id}`);
  assert.equal(removed.status, 200);
  assert.equal(mine(await report("2030-04-02", "2030-04-02")).bonus, 1, "back to the default");
});

test("shared places get no bonus unless an admin turns it on", async () => {
  book("2030-05-01 09:00", 600, 100, "completed", ids.place);
  const place = (r) => r.data.staff.find((s) => s.staff_id === ids.place);
  assert.equal(place(await report("2030-05-01", "2030-05-01")), undefined);
  const current = (await admin("GET", `/api/v1/staff/${ids.place}/bonus-rules`)).data.current;
  assert.equal(current.enabled, false);
  await admin("POST", `/api/v1/staff/${ids.place}/bonus-rules`, { effective_from: "2030-01-01", enabled: true, threshold_minutes: 300, percent: 10 });
  assert.equal(place(await report("2030-05-01", "2030-05-01")).bonus, 5);
});

test("admins only, with the password retyped for the report; bad input is refused", async () => {
  assert.equal((await report("2030-03-04", "2030-03-04", frontdesk)).status, 403);
  assert.equal((await frontdesk("GET", `/api/v1/staff/${ids.staff}/bonus-rules`)).status, 403);
  assert.equal((await frontdesk("POST", `/api/v1/staff/${ids.staff}/bonus-rules`, { effective_from: "2030-01-01", threshold_minutes: 300, percent: 10 })).status, 403);
  const bare = api(PORT, token(sql(DB, `SELECT id FROM users WHERE shop_id = '${SHOP}' AND role = 'admin' LIMIT 1`), "admin"), { reauth: false });
  assert.equal((await report("2030-03-04", "2030-03-04", bare)).data.error, "reauth_required");

  assert.equal((await report("2030-03", "2030-03-04")).status, 400);
  assert.equal((await report("2030-03-05", "2030-03-04")).status, 400);
  const bad = (body) => admin("POST", `/api/v1/staff/${ids.staff}/bonus-rules`, { effective_from: "2030-01-01", threshold_minutes: 300, percent: 10, ...body });
  assert.equal((await bad({ percent: 101 })).status, 400);
  assert.equal((await bad({ threshold_minutes: -1 })).status, 400);
  assert.equal((await bad({ effective_from: "soon" })).status, 400);
  // Days that don't exist are refused, not an error 500.
  assert.equal((await bad({ effective_from: "2030-02-30" })).status, 400);
  assert.equal((await report("2030-02-30", "2030-03-04")).status, 400);
  assert.equal((await report("2030-11-01", "2030-11-31")).status, 400);
  assert.equal((await report("2028-02-29", "2028-02-29")).status, 200, "a leap day is a day");
  assert.equal((await admin("GET", "/api/v1/staff/00000000-0000-4000-8000-000000000000/bonus-rules")).status, 404);
});

test("the gift-card column ΔΩΡΟΚΑΡΤΑ gets no bonus from the start", async () => {
  const id = sql(DB, `SELECT id FROM staff WHERE shop_id = '${SHOP}' AND trim(name) = 'ΔΩΡΟΚΑΡΤΑ' LIMIT 1`);
  assert.ok(id, "ΔΩΡΟΚΑΡΤΑ exists in the dev data");
  book("2030-06-01 09:00", 600, 100, "completed", id);
  const r = await report("2030-06-01", "2030-06-01");
  assert.equal(r.data.staff.find((s) => s.staff_id === id), undefined);
});

test("a rule can pay a fixed amount per extra hour; overlapping time counts once", async () => {
  const saved = await admin("POST", `/api/v1/staff/${ids.staff}/bonus-rules`, {
    effective_from: "2030-07-01", enabled: true, kind: "per_hour", threshold_minutes: 240, amount_per_hour: 4,
  });
  assert.equal(saved.status, 201, JSON.stringify(saved.data));
  book("2030-07-01 09:00", 240, 500);
  book("2030-07-01 13:00", 60, 0);
  book("2030-07-01 13:00", 90, 0); // overlaps the one before: 13:00–14:30 is 1.5h, not 2.5h
  const row = mine(await report("2030-07-01", "2030-07-01"));
  assert.deepEqual([row.days[0].kind, row.minutes, row.extra_minutes, row.bonus], ["per_hour", 330, 90, 6]);
  // A per-hour rule needs its amount.
  assert.equal((await admin("POST", `/api/v1/staff/${ids.staff}/bonus-rules`, { effective_from: "2030-07-02", kind: "per_hour", threshold_minutes: 240 })).status, 400);
});

test("product commission: only staff with it on are offered as sellers; the seller earns it on the day of the sale", async () => {
  const product = sql(DB, `SELECT pi.id FROM product_inventory pi JOIN products p ON p.id = pi.product_id WHERE p.shop_id = '${SHOP}' LIMIT 1`);
  assert.ok(product, "the dev database has a product");
  sql(DB, `UPDATE product_inventory SET stock_quantity = 100 WHERE id = '${product}'`);
  const seller = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('Product Seller', '${SHOP}') RETURNING id`).split("\n")[0];

  const offered = async () => (await frontdesk("GET", "/api/v1/product-sellers")).data.map((s) => s.id);
  assert.ok(!(await offered()).includes(seller), "off until an admin turns it on");
  assert.equal((await frontdesk("POST", `/api/v1/staff/${seller}/product-commission-rules`, { effective_from: "2020-01-01", percent: 10 })).status, 403);
  const on = await admin("POST", `/api/v1/staff/${seller}/product-commission-rules`, { effective_from: "2020-01-01", enabled: true, percent: 10 });
  assert.equal(on.status, 201, JSON.stringify(on.data));
  assert.ok((await offered()).includes(seller));

  // Sold today in a booking for another therapist, with the seller picked.
  const services = [{ service_id: ids.service, staff_id: ids.staff, start_time: "2030-08-01T10:00:00+03:00", duration_override: 30, price_override: 20 }];
  const made = await frontdesk("POST", "/api/v1/appointments", {
    client_id: ids.client, status: "confirmed", save_receipt: true, allow_unavailable: true, services,
    products: [{ product_id: product, quantity: 2, price: 12.5, staff_id: seller }],
  });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  const saleOf = () => sql(DB, `SELECT staff_id || ' ' || sale_date FROM product_sales WHERE appointment_id = '${made.data.id}'`);
  const first = saleOf();
  assert.ok(first.startsWith(seller), "stored with the seller picked, not the therapist");

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Athens" }).format(new Date());
  const row = (await report(today, today)).data.staff.find((s) => s.staff_id === seller);
  assert.deepEqual([row.products_bonus, row.products[0].total_price], [2.5, 25], "10% of the €25 it sold for, the booking not even done");

  // An edit keeps the sale's date and seller, also from a screen that doesn't send the seller.
  sql(DB, `UPDATE product_sales SET sale_date = sale_date - INTERVAL '3 days' WHERE appointment_id = '${made.data.id}'`);
  const before = saleOf();
  const edit = (products) =>
    frontdesk("PUT", `/api/v1/appointments/${made.data.id}`, { client_id: ids.client, status: "confirmed", save_receipt: true, allow_unavailable: true, services, products });
  assert.equal((await edit([{ product_id: product, quantity: 2, price: 12.5 }])).status, 200);
  assert.equal(saleOf(), before, "same seller and day after the edit");
  // Picking nobody leaves it without a seller; a seller from elsewhere is stored as none.
  assert.equal((await edit([{ product_id: product, quantity: 2, price: 12.5, staff_id: null }])).status, 200);
  assert.equal(sql(DB, `SELECT staff_id IS NULL FROM product_sales WHERE appointment_id = '${made.data.id}'`), "t", "no seller");
  assert.equal((await edit([{ product_id: product, quantity: 2, price: 12.5, staff_id: "00000000-0000-4000-8000-000000000123" }])).status, 200);
  assert.equal(sql(DB, `SELECT staff_id IS NULL FROM product_sales WHERE appointment_id = '${made.data.id}'`), "t");

  // A booking from an older screen (no seller sent) still gets the therapist, as before.
  const old = await frontdesk("POST", "/api/v1/appointments", {
    client_id: ids.client, status: "confirmed", save_receipt: true, allow_unavailable: true,
    services: [{ ...services[0], start_time: "2030-08-02T10:00:00+03:00" }], products: [{ product_id: product, quantity: 1, price: 5 }],
  });
  assert.equal(sql(DB, `SELECT staff_id FROM product_sales WHERE appointment_id = '${old.data.id}'`), ids.staff);
});

test("product commission is on the profit over the bulk price with VAT, as it was when sold", async () => {
  // A product of its own, so the other tests' sales don't get its bulk price.
  const created = await frontdesk("POST", "/api/v1/products", {
    name: "Bulk Test Oil", description: "", variations: [{ variation_name: "100ml", price: 30, stock_quantity: 50 }],
  });
  assert.equal(created.status, 200, JSON.stringify(created.data));
  const productId = created.data.productId;
  const variation = sql(DB, `SELECT id FROM product_inventory WHERE product_id = '${productId}'`);
  assert.equal(sql(DB, `SELECT bulk_price IS NULL FROM product_inventory WHERE id = '${variation}'`), "t", "none until filled in");

  const seller = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('Bulk Seller', '${SHOP}') RETURNING id`).split("\n")[0];
  await admin("POST", `/api/v1/staff/${seller}/product-commission-rules`, { effective_from: "2020-01-01", enabled: true, percent: 10 });
  const services = [{ service_id: ids.service, staff_id: ids.staff, start_time: "2030-09-01T10:00:00+03:00", duration_override: 30, price_override: 20 }];
  // Each sale in a booking of its own, a day apart (bookings mustn't overlap).
  let nextDay = 1;
  const sell = async (price) => {
    const made = await frontdesk("POST", "/api/v1/appointments", {
      client_id: ids.client, status: "confirmed", save_receipt: true, allow_unavailable: true,
      services: [{ ...services[0], start_time: `2030-09-${String(nextDay++).padStart(2, "0")}T10:00:00+03:00` }],
      products: [{ product_id: variation, quantity: 1, price, staff_id: seller }],
    });
    assert.equal(made.status, 200, JSON.stringify(made.data));
    return made;
  };
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Athens" }).format(new Date());
  const sales = async () => (await report(today, today)).data.staff.find((s) => s.staff_id === seller).products;

  // Sold before a bulk price was filled in: on the full price, until one is.
  const early = await sell(30);
  assert.deepEqual((await sales()).map((p) => p.bonus), [3]);

  const save = (bulk_price, extra = {}) =>
    frontdesk("PUT", `/api/v1/products/${productId}`, {
      name: "Bulk Test Oil", description: "", variations: [{ id: variation, variation_name: "100ml", price: 30, stock_quantity: 49, ...extra, ...(bulk_price === undefined ? {} : { bulk_price }) }],
    });
  assert.equal((await save(-1)).status, 400);
  assert.equal((await save(15)).status, 200);
  const listed = (await frontdesk("GET", "/api/v1/products")).data.find((p) => p.id === productId);
  assert.equal(Number(listed.variations[0].bulk_price), 15, "frontdesk sees and edits it");
  assert.deepEqual((await sales()).map((p) => [p.cost, p.base, p.bonus]), [[18.6, 11.4, 1.14]], "the earlier sale gets it when it's first filled in");

  // A later change applies to new sales only; an edit of a booking keeps its sale's price.
  assert.equal((await save(20)).status, 200);
  assert.equal((await save(undefined)).status, 200, "a screen that doesn't send it keeps it");
  assert.equal(sql(DB, `SELECT bulk_price FROM product_inventory WHERE id = '${variation}'`), "20.00");
  await sell(25);
  const edited = await frontdesk("PUT", `/api/v1/appointments/${early.data.id}`, {
    client_id: ids.client, status: "confirmed", save_receipt: true, allow_unavailable: true, services,
    products: [{ product_id: variation, quantity: 1, price: 30 }],
  });
  assert.equal(edited.status, 200, JSON.stringify(edited.data));
  const now = (await sales()).sort((a, b) => b.total_price - a.total_price);
  assert.deepEqual(now.map((p) => [p.cost, p.bonus]), [[18.6, 1.14], [24.8, 0.02]]);

  // Sold below cost: nothing. Clearing the bulk price leaves past sales as they are.
  await sell(20);
  assert.ok((await sales()).some((p) => p.total_price === 20 && p.bonus === 0));
  assert.equal((await save(null)).status, 200);
  assert.equal(sql(DB, `SELECT bulk_price IS NULL FROM product_inventory WHERE id = '${variation}'`), "t");
  assert.equal(sql(DB, `SELECT count(*) FROM product_sales WHERE inventory_id = '${variation}' AND unit_bulk_price IS NULL`), "0");
});

test("a redemption counts at the price of the service it stands for, as it was when booked", async () => {
  const serviceId = (name) => sql(DB, `SELECT id FROM services WHERE shop_id = '${SHOP}' AND trim(name) = '${name}' LIMIT 1`);
  const holistic = serviceId("ΕΞΑΓΥΡΩΣΗ HOLISTIC");
  const hotStones = serviceId("ΕΞΑΓΥΡΩΣΗ HOT STONES");
  assert.ok(holistic && hotStones, "the redemptions exist in the dev data");
  // The shop has since linked HOT STONES in the service form; the test starts
  // from the migration's state, where it had no exact name match.
  sql(DB, `UPDATE services SET bonus_service_id = NULL WHERE id = '${hotStones}'`);
  // The migration links exact name matches only.
  assert.equal(sql(DB, `SELECT b.name || ' ' || b.price FROM services r JOIN services b ON b.id = r.bonus_service_id WHERE r.id = '${holistic}'`), "HOLISTIC 32.00");
  assert.equal(sql(DB, `SELECT bonus_service_id IS NULL FROM services WHERE id = '${hotStones}'`), "t");

  // Linked in the service form; only a redemption, and not to another redemption.
  const hotStonesMassage = serviceId("Hot Stones Massage");
  const put = (id, body) => admin("PUT", `/api/v1/services/${id}`, { name: "ΕΞΑΓΥΡΩΣΗ HOT STONES", duration_minutes: 60, price: 0, category: "Εξαργύρωση", ...body });
  assert.equal((await put(hotStones, { bonus_service_id: holistic })).status, 200);
  assert.equal(sql(DB, `SELECT bonus_service_id IS NULL FROM services WHERE id = '${hotStones}'`), "t", "not to a redemption");
  assert.equal((await put(hotStones, { bonus_service_id: hotStonesMassage })).status, 200);
  assert.equal(sql(DB, `SELECT bonus_service_id FROM services WHERE id = '${hotStones}'`), hotStonesMassage);
  assert.equal((await put(hotStones, {})).status, 200);
  assert.equal(sql(DB, `SELECT bonus_service_id FROM services WHERE id = '${hotStones}'`), hotStonesMassage, "an older screen keeps the link");

  // Booked after 5 hours of work for a staff member on the 10% rule.
  const staffId = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('Redemption Tester', '${SHOP}') RETURNING id`).split("\n")[0];
  book("2030-09-02 09:00", 300, 0, "completed", staffId);
  const line = { service_id: holistic, staff_id: staffId, start_time: "2030-09-02T14:00:00+03:00", duration_override: 60, price_override: 0 };
  const made = await admin("POST", "/api/v1/appointments", { client_id: ids.client, status: "completed", save_receipt: true, allow_unavailable: true, services: [line] });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  const value = () => sql(DB, `SELECT bonus_value FROM appointment_services WHERE appointment_id = '${made.data.id}'`);
  assert.equal(value(), "32.00");

  // A later price change doesn't change it, even when the booking is edited.
  const regular = serviceId("HOLISTIC");
  sql(DB, `UPDATE services SET price = 50 WHERE id = '${regular}'`);
  const edited = await admin("PUT", `/api/v1/appointments/${made.data.id}`, { client_id: ids.client, status: "completed", save_receipt: true, allow_unavailable: true, services: [line], products: [] });
  assert.equal(edited.status, 200, JSON.stringify(edited.data));
  assert.equal(value(), "32.00");

  const row = (await report("2030-09-02", "2030-09-02")).data.staff.find((s) => s.staff_id === staffId);
  const earned = row.days[0].services[0];
  assert.deepEqual([earned.is_redemption, earned.price, earned.bonus], [true, 32, 3.2]);
  sql(DB, `UPDATE services SET price = 32 WHERE id = '${regular}'`);
});

test("a redemption counts at the redeemed variation's price, found by its booked length", async () => {
  const serviceId = (name) => sql(DB, `SELECT id FROM services WHERE shop_id = '${SHOP}' AND trim(name) = '${name}' LIMIT 1`);
  const redemption = serviceId("ΕΞΑΓΥΡΩΣΗ HOLISTIC");
  const holistic = serviceId("HOLISTIC");
  // The dev data: HOLISTIC is €32 for 1 hour, €55 for 1,5 hours.
  assert.equal(sql(DB, `SELECT string_agg(duration_minutes || '=' || price, ',' ORDER BY duration_minutes) FROM service_variations WHERE service_id = '${holistic}'`), "60=32.00,90=55.00");
  const staffId = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('Variation Tester', '${SHOP}') RETURNING id`).split("\n")[0];
  // 5 hours of work first, so the services after it earn the 10% and are listed.
  book("2030-09-03 04:00", 300, 0, "completed", staffId);

  const line = (minutes) => ({ service_id: redemption, staff_id: staffId, start_time: "2030-09-03T10:00:00+03:00", duration_override: minutes, price_override: 0 });
  const save = (method, url, minutes) =>
    admin(method, url, { client_id: ids.client, status: "completed", save_receipt: true, allow_unavailable: true, services: [line(minutes)], products: [] });
  const made = await save("POST", "/api/v1/appointments", 90);
  assert.equal(made.status, 200, JSON.stringify(made.data));
  const value = () => sql(DB, `SELECT bonus_value FROM appointment_services WHERE appointment_id = '${made.data.id}'`);
  assert.equal(value(), "55.00", "90 minutes: the 1,5-hour variation");
  // A new length is priced again; the same length keeps its value.
  assert.equal((await save("PUT", `/api/v1/appointments/${made.data.id}`, 60)).status, 200);
  assert.equal(value(), "32.00");
  assert.equal((await save("PUT", `/api/v1/appointments/${made.data.id}`, 45)).status, 200);
  assert.equal(value(), "32.00", "no variation of that length: the main price");

  // Rows without a stored value: a redemption by its length, a variation at its own price.
  const noValue = book("2030-09-03 12:00", 90, 0, "completed", staffId, redemption);
  const variation = book("2030-09-03 14:00", 90, 0, "completed", staffId, holistic);
  sql(DB, `UPDATE appointment_services SET price_override = NULL, variation_name = '1,5 ώρα' WHERE appointment_id = '${variation}'`);
  const prices = async () =>
    (await report("2030-09-03", "2030-09-03")).data.staff.find((x) => x.staff_id === staffId).days[0].services.map((x) => x.price).filter((x) => x > 0).sort((a, b) => a - b);
  assert.deepEqual(await prices(), [32, 55, 55]);

  // The migration prices redemptions already booked again, by their length.
  sql(DB, `UPDATE appointment_services SET bonus_value = 32 WHERE appointment_id = '${noValue}'`);
  sql(DB, fs.readFileSync(new URL("../../server/migrations/0025_redemption_variation_value.sql", import.meta.url), "utf8"));
  assert.equal(sql(DB, `SELECT bonus_value FROM appointment_services WHERE appointment_id = '${noValue}'`), "55.00");
  assert.equal(value(), "32.00", "45 minutes: no variation, unchanged");
});

test("a package's sessions, the paid one too, count as one session of the linked service; a fixed bonus pays its amount", async () => {
  const serviceId = (name) => sql(DB, `SELECT id FROM services WHERE shop_id = '${SHOP}' AND trim(name) = '${name}' LIMIT 1`);
  const pure = serviceId("Pure Massage");
  const diagnostic = serviceId("ΔΙΑΓΝΩΣΤΙΚΟ ΡΑΝΤΕΒΟΥ");
  // The migration gave the diagnostic appointment €2.20; the shop may have
  // changed it since, so the test sets it for itself.
  sql(DB, `UPDATE services SET bonus_fixed = 2.20 WHERE id = '${diagnostic}'`);
  // The dev data's package, linked by name by the migration.
  assert.equal(sql(DB, `SELECT b.name FROM services p JOIN services b ON b.id = p.bonus_service_id WHERE trim(p.name) = '5 PURE'`), "Pure Massage");

  // Any service can be linked in the service form; a fixed amount must be a sensible number.
  const pkg = (await admin("POST", "/api/v1/services", { name: "ΠΑΚΕΤΟ 3 TEST", duration_minutes: 60, price: 90, category: "Other", bonus_service_id: pure })).data.id;
  assert.equal(sql(DB, `SELECT bonus_service_id FROM services WHERE id = '${pkg}'`), pure);
  const bad = await admin("PUT", `/api/v1/services/${pkg}`, { name: "ΠΑΚΕΤΟ 3 TEST", duration_minutes: 60, price: 90, category: "Other", bonus_fixed: -1 });
  assert.equal(bad.status, 400);

  const staffId = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('Package Tester', '${SHOP}') RETURNING id`).split("\n")[0];
  book("2030-09-04 04:00", 300, 0, "completed", staffId);
  const line = (start, price, serviceId = pkg, minutes = 60) =>
    ({ service_id: serviceId, staff_id: staffId, start_time: `2030-09-04T${start}:00+03:00`, duration_override: minutes, price_override: price });
  const made = await admin("POST", "/api/v1/appointments", {
    client_id: ids.client, status: "completed", save_receipt: true, allow_unavailable: true,
    services: [line("09:00", 90), line("10:00", 0), line("11:00", 0, diagnostic, 15)],
  });
  assert.equal(made.status, 200, JSON.stringify(made.data));
  // Pure Massage's 1-hour variation is €29: the paid session and the €0 one both count as €29.
  assert.equal(sql(DB, `SELECT string_agg(COALESCE(bonus_value::text, '-'), ',' ORDER BY start_time) FROM appointment_services WHERE appointment_id = '${made.data.id}'`), "29.00,29.00,-");

  const day = (await report("2030-09-04", "2030-09-04")).data.staff.find((x) => x.staff_id === staffId).days[0];
  const got = day.services.map((x) => [x.price, x.is_package, x.how, x.bonus]);
  assert.deepEqual(got, [[29, true, "percent", 2.9], [29, true, "percent", 2.9], [0, false, "fixed", 2.2]]);

  // Before the threshold, the fixed amount isn't earned either.
  const early = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('Fixed Early', '${SHOP}') RETURNING id`).split("\n")[0];
  book("2030-09-04 09:00", 15, 0, "completed", early, diagnostic);
  assert.equal((await report("2030-09-04", "2030-09-04")).data.staff.find((x) => x.staff_id === early)?.bonus ?? 0, 0);

  // The migration prices package sessions already booked.
  const old = book("2030-09-05 10:00", 60, 0, "completed", staffId, pkg);
  sql(DB, fs.readFileSync(new URL("../../server/migrations/0026_package_bonus_and_fixed_bonus.sql", import.meta.url), "utf8"));
  assert.equal(sql(DB, `SELECT bonus_value FROM appointment_services WHERE appointment_id = '${old}'`), "29.00");
});

test("a service can count fewer minutes for the bonus than it's booked for (deep cleansing: 1h15 counts 1 hour)", async () => {
  const staffId = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('Minutes Tester', '${SHOP}') RETURNING id`).split("\n")[0];
  const cleansing = (await admin("POST", "/api/v1/services", { name: "TEST ΒΑΘΥΣ ΚΑΘΑΡΙΣΜΟΣ", duration_minutes: 75, price: 60, category: "Other", bonus_minutes: 60 })).data.id;
  assert.equal(sql(DB, `SELECT bonus_minutes FROM services WHERE id = '${cleansing}'`), "60");
  assert.equal((await admin("PUT", `/api/v1/services/${cleansing}`, { name: "TEST ΒΑΘΥΣ ΚΑΘΑΡΙΣΜΟΣ", duration_minutes: 75, price: 60, category: "Other", bonus_minutes: 1.5 })).status, 400);
  // The migration set the dev data's deep cleansing services (over an hour) to 60.
  assert.equal(sql(DB, `SELECT count(*) FROM services WHERE name ILIKE '%ΒΑΘΥΣ ΚΑΘΑΡΙΣΜ%' AND duration_minutes > 60 AND bonus_minutes IS DISTINCT FROM 60 AND id <> '${cleansing}'`), "0");

  // 5 hours of work, then a cleansing booked for 75 minutes: 60 of them count, all past the threshold.
  book("2030-09-06 04:00", 300, 0, "completed", staffId);
  book("2030-09-06 09:00", 75, 60, "completed", staffId, cleansing);
  const day = (await report("2030-09-06", "2030-09-06")).data.staff.find((x) => x.staff_id === staffId).days[0];
  const line = day.services.find((x) => x.service_name === "TEST ΒΑΘΥΣ ΚΑΘΑΡΙΣΜΟΣ");
  assert.deepEqual([day.minutes, line.minutes, line.booked_minutes, line.extra_minutes, line.bonus], [360, 60, 75, 60, 6]);
});

test("past the threshold, every two services of 30' or less earn €3.20 together (one Holistic); an odd one earns as usual", async () => {
  const staffId = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('Pairs Tester', '${SHOP}') RETURNING id`).split("\n")[0];
  book("2030-09-08 04:00", 300, 0, "completed", staffId); // the 5 hours
  book("2030-09-08 09:00", 30, 25, "completed", staffId);
  book("2030-09-08 09:30", 30, 20, "completed", staffId);
  book("2030-09-08 10:00", 30, 18, "completed", staffId); // the odd one
  book("2030-09-08 10:30", 60, 40, "completed", staffId);
  const day = (await report("2030-09-08", "2030-09-08")).data.staff.find((x) => x.staff_id === staffId).days[0];
  const got = day.services.filter((x) => x.bonus > 0).map((x) => [x.minutes, x.how, x.bonus]);
  // The odd short one: what it would earn anyway (the €2.20 for a short service past the threshold).
  // Changed (Nov 2026): services under an hour count after the longer ones,
  // so the 10:30 hour comes first; the same amounts, another order.
  assert.deepEqual(got, [[60, "percent", 4], [30, "pair", 1.6], [30, "pair", 1.6], [30, "last", 2.2]]);
  assert.equal(day.bonus, 9.4);
});

test("an aesthetician's services of 30' or less earn their percent before the threshold too", async () => {
  const staffId = sql(DB, `INSERT INTO staff (name, shop_id, specialty) VALUES ('Aesthetic Tester', '${SHOP}', 'ΑΙΣΘΗΤΙΚΟΣ') RETURNING id`).split("\n")[0];
  await admin("POST", `/api/v1/staff/${staffId}/bonus-rules`, {
    effective_from: "2000-01-01", enabled: true, kind: "percent", threshold_minutes: 240, percent: 10, amount_per_hour: 0, deduction_per_service: 15,
  });
  book("2030-09-09 10:00", 30, 35, "completed", staffId); // short: (35 − 15) × 10% = €2
  book("2030-09-09 11:00", 60, 50, "completed", staffId); // not short, before the threshold: nothing
  const day = (await report("2030-09-09", "2030-09-09")).data.staff.find((x) => x.staff_id === staffId).days[0];
  assert.deepEqual(day.services.map((x) => [x.minutes, x.how, x.bonus]), [[30, "short_early", 2]]);
  // Someone who isn't an aesthetician: nothing before the threshold.
  const other = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('Not Aesthetic', '${SHOP}') RETURNING id`).split("\n")[0];
  book("2030-09-09 10:00", 30, 35, "completed", other);
  const row = (await report("2030-09-09", "2030-09-09")).data.staff.find((x) => x.staff_id === other);
  assert.equal(row?.bonus ?? 0, 0);
  // Not left as an aesthetician: another test checks every aesthetician has the migration's rule.
  sql(DB, `UPDATE staff SET specialty = NULL WHERE id = '${staffId}'`);
});

test("a sales target pays the highest step reached in the month; review counts pay front desk per new review", async () => {
  const seller = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('Target Tester', '${SHOP}') RETURNING id`).split("\n")[0];
  const desk = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('Desk Tester', '${SHOP}') RETURNING id`).split("\n")[0];
  const rules = (id, kind, body) => admin("POST", `/api/v1/staff/${id}/${kind}`, { effective_from: "2031-01-01", ...body });

  // Bad steps are refused; the steps are kept lowest target first.
  assert.equal((await rules(seller, "target-rules", { enabled: true, steps: [] })).status, 400);
  assert.equal((await rules(seller, "target-rules", { enabled: true, steps: [{ target: 0, bonus: 10 }] })).status, 400);
  assert.equal((await rules(seller, "target-rules", { enabled: true, steps: [{ target: 100, bonus: 1 }, { target: 100, bonus: 2 }] })).status, 400);
  assert.equal((await frontdesk("POST", `/api/v1/staff/${seller}/target-rules`, { effective_from: "2031-01-01", steps: [{ target: 1, bonus: 1 }] })).status, 403);
  const saved = await rules(seller, "target-rules", { enabled: true, steps: [{ target: 150, bonus: 50 }, { target: 100, bonus: 20 }] });
  assert.equal(saved.status, 201, JSON.stringify(saved.data));
  assert.deepEqual(saved.data.rules[0].steps, [{ target: 100, bonus: 20 }, { target: 150, bonus: 50 }]);
  assert.equal((await rules(desk, "review-rules", { enabled: true, amount_per_review: 3 })).status, 201);
  assert.equal((await rules(desk, "review-rules", { enabled: true, amount_per_review: -1 })).status, 400);

  // January: €120 of completed services (one cancelled booking doesn't count) → the €100 step.
  book("2031-01-10 10:00", 60, 70, "completed", seller);
  book("2031-01-20 10:00", 60, 50, "completed", seller);
  book("2031-01-21 10:00", 60, 500, "cancelled", seller);
  // Review counts: refused when the end is below the start, or as frontdesk.
  const counts = (month, body, as = admin) => as("PUT", `/api/v1/reports/bonus/reviews/${month}`, body);
  assert.equal((await counts("2031-01", { start_count: 50, end_count: 40 })).status, 400);
  assert.equal((await counts("2031-13", { start_count: 1, end_count: 2 })).status, 400);
  assert.equal((await counts("2031-01", { start_count: 1, end_count: 2 }, frontdesk)).status, 403);
  assert.equal((await counts("2031-01", { start_count: 40, end_count: 47 })).status, 200);
  assert.equal((await counts("2031-02", { start_count: 47, end_count: null })).status, 200);

  // A report on part of January still counts the whole month for the target.
  const r = (await report("2031-01-01", "2031-02-28")).data;
  assert.deepEqual(r.review_months, [
    { month: "2031-01", start_count: 40, end_count: 47 },
    { month: "2031-02", start_count: 47, end_count: null },
  ]);
  const of = (id) => r.staff.find((s) => s.staff_id === id);
  assert.deepEqual(of(seller).targets.map((m) => [m.month, m.sales, m.bonus]), [["2031-01", 120, 20], ["2031-02", 0, 0]]);
  assert.equal(of(seller).target_bonus, 20);
  assert.deepEqual(of(desk).reviews.map((m) => [m.month, m.reviews, m.bonus]), [["2031-01", 7, 21], ["2031-02", null, 0]]);
  assert.equal(of(desk).bonus, 21);
  const part = (await report("2031-01-15", "2031-01-31")).data.staff.find((s) => s.staff_id === seller);
  assert.equal(part.targets[0].sales, 120, "the whole month, not only the 15th on");
});

test("laser by the hour, a deduction per service and a fixed amount up to 30′ past; aestheticians set up by the migration", async () => {
  // The migration gives an aesthetician (specialty Αισθητικός) without rules a percent rule with
  // laser at €4 an hour, €15 off and €2.20 up to 30′ past. Checked on one of the test's own: the
  // shop has since changed its aestheticians' amounts.
  const aesthetician = sql(DB, `INSERT INTO staff (name, shop_id, specialty) VALUES ('Aesthetician Tester', '${SHOP}', 'Αισθητικός') RETURNING id`).split("\n")[0];
  sql(DB, fs.readFileSync(new URL("../../server/migrations/0024_bonus_laser_deduction_last_service.sql", import.meta.url), "utf8"));
  assert.equal(sql(DB, `SELECT laser_amount_per_hour || ' ' || deduction_per_service || ' ' || last_service_fixed || ' ' || kind FROM staff_bonus_rules WHERE staff_id = '${aesthetician}'`), "4.00 15.00 2.20 percent");

  const member = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('Laser Tester', '${SHOP}') RETURNING id`).split("\n")[0];
  // One service per price: the bonus counts a line at its list price.
  const service = (name, category, price) =>
    sql(DB, `INSERT INTO services (name, category, duration_minutes, price, shop_id) VALUES ('${name}', '${category}', 60, ${price}, '${SHOP}') RETURNING id`).split("\n")[0];
  const laser = { 300: service("Αποτρίχωση test", "Λειζερ", 300), 70: service("Αποτρίχωση test 2", "Λειζερ", 70) };
  const facial = { 45: service("Facial test", "Πρόσωπο", 45) };
  const rule = (body) => admin("POST", `/api/v1/staff/${member}/bonus-rules`, { effective_from: "2032-01-01", enabled: true, kind: "percent", threshold_minutes: 240, percent: 10, ...body });
  assert.equal((await rule({ laser_amount_per_hour: -1 })).status, 400);
  const saved = await rule({ laser_amount_per_hour: 4, deduction_per_service: 15, last_service_fixed: 2.2 });
  assert.equal(saved.status, 201, JSON.stringify(saved.data));
  assert.deepEqual(
    [saved.data.rules[0].laser_amount_per_hour, saved.data.rules[0].deduction_per_service, saved.data.rules[0].last_service_fixed],
    [4, 15, 2.2],
  );

  // 3h laser, a 2h €45 facial (1h past 4h), 1h laser, then a 30-min €45 facial last.
  book("2032-01-05 09:00", 180, 300, "completed", member, laser[300]);
  book("2032-01-05 12:00", 120, 45, "completed", member, facial[45]);
  book("2032-01-05 14:00", 60, 70, "completed", member, laser[70]);
  book("2032-01-05 15:00", 30, 45, "completed", member, facial[45]);
  const day = (await report("2032-01-05", "2032-01-05")).data.staff.find((s) => s.staff_id === member).days[0];
  assert.deepEqual(day.services.map((s) => [s.how, s.extra_minutes, s.bonus]), [
    ["percent", 60, 1.5],
    ["laser", 60, 4],
    ["last", 30, 2.2],
  ]);
  assert.equal(day.bonus, 7.7);

  // Empty amounts switch them off: everything by percent of the full price.
  await rule({ laser_amount_per_hour: null, deduction_per_service: 0, last_service_fixed: null });
  const plain = (await report("2032-01-05", "2032-01-05")).data.staff.find((s) => s.staff_id === member).days[0];
  assert.deepEqual(plain.services.map((s) => s.bonus), [2.25, 7, 4.5]);
});

// Changed (Dec 2026): a visit nobody marked completed still counts once its
// time has passed (unless cancelled or a no-show), and the hours bonus counts
// each line at its list price, not what was charged.
test("past bookings count unless cancelled or no-shows; lines count at their list price", async () => {
  const member = sql(DB, `INSERT INTO staff (name, shop_id) VALUES ('List Price Tester', '${SHOP}') RETURNING id`).split("\n")[0];
  const rowOf = async (day) => (await report(day, day)).data.staff.find((s) => s.staff_id === member);
  const at = (day, time, minutes, status, serviceId, charged, extra = "") => {
    const appt = sql(DB, `INSERT INTO appointments (client_id, status, shop_id) VALUES ('${ids.client}', '${status}', '${SHOP}') RETURNING id`).split("\n")[0];
    sql(DB, `INSERT INTO appointment_services (appointment_id, service_id, staff_id, start_time, duration_override, price_override, shop_id${extra ? ", list_price" : ""})
             VALUES ('${appt}', '${serviceId}', '${member}', TIMESTAMP '${day} ${time}' AT TIME ZONE 'Europe/Athens', ${minutes}, ${charged}, '${SHOP}'${extra ? `, ${extra}` : ""})`);
  };
  const forty = serviceAt(40);
  // A 4-hour threshold: a 5-hour day earns on its 5th hour.
  const ruled = await admin("POST", `/api/v1/staff/${member}/bonus-rules`, { effective_from: "2020-01-01", enabled: true, kind: "percent", threshold_minutes: 240, percent: 10 });
  assert.equal(ruled.status, 201, JSON.stringify(ruled.data));

  // A past day: 5 hours, the 5th hour on a booking left "confirmed" (counts),
  // then a cancelled and a no-show one (don't): 10% of €40 for the 5th hour.
  for (const [time, status] of [["09:00", "completed"], ["10:00", "completed"], ["11:00", "completed"], ["12:00", "completed"], ["13:00", "confirmed"], ["14:00", "cancelled"], ["15:00", "no-show"]]) {
    at("2026-10-05", time, 60, status, forty, 40);
  }
  assert.deepEqual([(await rowOf("2026-10-05")).minutes, (await rowOf("2026-10-05")).bonus], [300, 4]);
  // A day still to come: a "confirmed" booking doesn't count yet.
  for (const time of ["09:00", "10:00", "11:00", "12:00"]) at("2031-10-06", time, 60, "completed", forty, 40);
  at("2031-10-06", "13:00", 60, "confirmed", forty, 40);
  const future = await rowOf("2031-10-06");
  assert.deepEqual([future.minutes, future.bonus], [240, 0], "4 hours: the 5th not counted yet, no bonus");

  // List price: the 5th hour charged €0 counts as €40; one discounted from
  // €40 to €30 (list_price kept) counts as €40.
  for (const time of ["09:00", "10:00", "11:00", "12:00"]) at("2031-10-07", time, 60, "completed", forty, 40);
  at("2031-10-07", "13:00", 60, "completed", forty, 0);
  assert.equal((await rowOf("2031-10-07")).bonus, 4);
  for (const time of ["09:00", "10:00", "11:00", "12:00"]) at("2031-10-08", time, 60, "completed", forty, 40);
  at("2031-10-08", "13:00", 60, "completed", forty, 30, "40");
  assert.equal((await rowOf("2031-10-08")).bonus, 4);

  // A combo's line: its treatment part (an hour or more) at the line's length;
  // a combo listing only its sauna part counts as Holistic Therapy's price.
  const combo = sql(DB, `INSERT INTO services (name, category, duration_minutes, price, shop_id) VALUES ('Combo test', 'Test', 90, 35, '${SHOP}') RETURNING id`).split("\n")[0];
  const treatment = serviceAt(45);
  const sauna = sql(DB, `INSERT INTO services (name, category, duration_minutes, price, shop_id) VALUES ('Sauna part test', 'Test', 30, 5, '${SHOP}') RETURNING id`).split("\n")[0];
  sql(DB, `INSERT INTO service_combo_components (service_id, component_service_id, sort_order) VALUES ('${combo}', '${treatment}', 0), ('${combo}', '${sauna}', 1)`);
  for (const time of ["09:00", "10:00", "11:00", "12:00"]) at("2031-10-09", time, 60, "completed", forty, 40);
  at("2031-10-09", "13:00", 60, "completed", combo, 27);
  assert.equal((await rowOf("2031-10-09")).bonus, 4.5, "10% of the €45 treatment");

  const saunaOnly = sql(DB, `INSERT INTO services (name, category, duration_minutes, price, shop_id) VALUES ('Combo sauna only test', 'Test', 90, 35, '${SHOP}') RETURNING id`).split("\n")[0];
  sql(DB, `INSERT INTO service_combo_components (service_id, component_service_id, sort_order) VALUES ('${saunaOnly}', '${sauna}', 0)`);
  const holistic = sql(DB, `SELECT COALESCE((SELECT v.price FROM service_variations v WHERE v.service_id = h.id AND v.duration_minutes = 60 ORDER BY v.sort_order, v.id LIMIT 1), h.price)
                            FROM services h WHERE h.shop_id = '${SHOP}' AND lower(trim(h.name)) = 'holistic therapy' ORDER BY h.is_active DESC, h.id LIMIT 1`);
  for (const time of ["09:00", "10:00", "11:00", "12:00"]) at("2031-10-10", time, 60, "completed", forty, 40);
  at("2031-10-10", "13:00", 60, "completed", saunaOnly, 30);
  if (holistic) assert.equal((await rowOf("2031-10-10")).bonus, Math.round(Number(holistic) * 10) / 100, "10% of Holistic Therapy's hour");
});
