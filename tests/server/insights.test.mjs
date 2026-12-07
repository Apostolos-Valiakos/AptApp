// The analytics page's booking insights (GET /api/v1/reports/insights).
//
// Run: node --test tests/server/insights.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { SHOP, api, createTestDb, dropTestDb, sql, startServer, token } from "../offline/helpers.mjs";

const DB = "insights_test";
const PORT = 3195;
let server;
let call;
const ids = {};
// A far-future Saturday nobody has booked.
const DAY = "2027-06-12";
const range = `from=${DAY}T00:00:00%2B03:00&to=${DAY}T23:59:59%2B03:00`;

before(async () => {
  const uri = createTestDb(DB);
  ids.admin = sql(DB, `SELECT id FROM users WHERE shop_id = '${SHOP}' AND role = 'admin' LIMIT 1`);
  ids.staff = sql(DB, `SELECT id FROM staff WHERE shop_id = '${SHOP}' ORDER BY id LIMIT 1`);
  ids.service = sql(DB, `SELECT id FROM services WHERE shop_id = '${SHOP}' AND is_active AND price > 0 ORDER BY id LIMIT 1`);
  ids.serviceName = sql(DB, `SELECT name FROM services WHERE id = '${ids.service}'`);
  server = await startServer(uri, PORT);
  call = api(PORT, token(ids.admin, "admin"));
});
after(() => {
  server?.stop();
  dropTestDb(DB);
});

const book = async (hhmm, price) => {
  const client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('Insights', 'Test', '${SHOP}') RETURNING id`).split("\n")[0];
  const r = await call("POST", "/api/v1/appointments", {
    client_id: client,
    status: "confirmed",
    save_receipt: true,
    allow_unavailable: true,
    services: [{ service_id: ids.service, staff_id: ids.staff, start_time: `${DAY}T${hhmm}:00+03:00`, duration_override: 60, price_override: price }],
  });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  return r.data.id;
};

test("counts the period's bookings by weekday, date, hour and service, without cancelled ones", async () => {
  await book("10:00", 40);
  await book("10:30", 20);
  const cancelled = await book("12:00", 99);
  assert.equal((await call("POST", `/api/v1/appointments/${cancelled}/cancel`)).status, 200);

  const r = await call("GET", `/api/v1/reports/insights?${range}`);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const d = r.data;
  assert.deepEqual(d.weekdays, [{ weekday: 6, bookings: 2, days: 1 }], "Saturday, 2 bookings");
  assert.deepEqual(d.busiest_date, { date: DAY, bookings: 2 });
  assert.deepEqual(d.heatmap, [{ weekday: 6, hour: 10, bookings: 2 }]);
  assert.equal(d.averages.bookings, 2);
  assert.equal(d.averages.avg_value, 30);
  assert.deepEqual(d.top_services, [{ service_name: ids.serviceName, bookings: 2, value: 60 }]);
  // Two clients came: the top 20% of them is one (rounded up).
  assert.equal(d.period_clients, 2);
  assert.equal(d.top_clients_by_visits.length, 1);
  assert.ok(Array.isArray(d.lapsed_regulars));
});

test("regulars not seen lately count the last 3 and 6 months, whatever the period", async () => {
  const regular = (daysAgo) => {
    const client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('Lapsed', 'Test', '${SHOP}') RETURNING id`).split("\n")[0];
    for (const days of daysAgo) {
      const appt = sql(DB, `INSERT INTO appointments (client_id, shop_id, status) VALUES ('${client}', '${SHOP}', 'confirmed') RETURNING id`).split("\n")[0];
      sql(DB, `INSERT INTO appointment_services (appointment_id, service_id, staff_id, start_time)
               VALUES ('${appt}', '${ids.service}', '${ids.staff}', NOW() - INTERVAL '${days} days')`);
    }
    return client;
  };
  const inBoth = regular([65, 70, 75, 200]);
  const inSixOnly = regular([65, 70, 120]);
  const tooOld = regular([65, 70, 400]);
  const cameRecently = regular([10, 65, 70, 75]);
  const booked = regular([65, 70, 75, -7]);

  const r = await call("GET", `/api/v1/reports/insights?${range}`);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const found = (id) => r.data.lapsed_regulars.find((c) => String(c.id) === String(id));
  assert.equal(found(inBoth).visits_3_months, 3);
  assert.equal(found(inBoth).visits_6_months, 3);
  assert.equal(found(inSixOnly).visits_3_months, 2);
  assert.equal(found(inSixOnly).visits_6_months, 3);
  assert.equal(found(tooOld), undefined, "a visit over 6 months ago doesn't count");
  assert.equal(found(cameRecently), undefined, "came in the last 60 days");
  assert.equal(found(booked), undefined, "has something booked");
});

test("analytics only for the roles that see analytics", async () => {
  const staff = sql(DB, `SELECT id FROM users WHERE shop_id = '${SHOP}' AND role = 'staff' LIMIT 1`);
  if (!staff) return;
  const r = await api(PORT, token(staff, "staff"))("GET", `/api/v1/reports/insights?${range}`);
  assert.equal(r.status, 403);
});

// The sales report by service (GET /api/v1/reports/sales) leaves out bookings
// kept off the receipts, except for a super admin (getVisibilityClause).
test("the sales report counts bookings off the receipts for a super admin only", async () => {
  const day = "2027-06-19";
  const client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('Sales', 'Visibility', '${SHOP}') RETURNING id`).split("\n")[0];
  for (const [hhmm, price, onReceipt] of [["10:00", 40, true], ["12:00", 25, false]]) {
    const r = await call("POST", "/api/v1/appointments", {
      client_id: client, status: "completed", save_receipt: onReceipt, allow_unavailable: true,
      services: [{ service_id: ids.service, staff_id: ids.staff, start_time: `${day}T${hhmm}:00+03:00`, duration_override: 60, price_override: price }],
    });
    assert.equal(r.status, 200, JSON.stringify(r.data));
  }
  const range = `from=${day}T00:00:00%2B03:00&to=${day}T23:59:59%2B03:00`;
  const superAdmin = sql(DB, `SELECT id FROM users WHERE shop_id = '${SHOP}' AND role = 'super_admin' LIMIT 1`);
  const asAdmin = (await call("GET", `/api/v1/reports/sales?${range}`)).data;
  const asSuper = (await api(PORT, token(superAdmin, "super_admin"))("GET", `/api/v1/reports/sales?${range}`)).data;
  assert.equal(asAdmin.summary.total_revenue, 40, "the admin sees only the booking on the receipts");
  assert.equal(Number(asAdmin.details[0].count), 1);
  assert.equal(asSuper.summary.total_revenue, 65, "the super admin sees both");
  assert.equal(Number(asSuper.details[0].count), 2);
});

// The top clients are the top 20% of the period's clients (rounded up), by
// visits and by value, and everyone in either list together with both places.
test("the top 20% of the period's clients, by visits, by value, and both together", async () => {
  const day = "2027-06-26";
  const visitsOf = async (name, prices) => {
    const client = sql(DB, `INSERT INTO clients (first_name, last_name, shop_id) VALUES ('${name}', 'Top', '${SHOP}') RETURNING id`).split("\n")[0];
    for (const [i, price] of prices.entries()) {
      const r = await call("POST", "/api/v1/appointments", {
        client_id: client, status: "completed", save_receipt: true, allow_unavailable: true,
        services: [{ service_id: ids.service, staff_id: ids.staff, start_time: `${day}T${String(9 + i).padStart(2, "0")}:${String(name.length).padStart(2, "0")}:00+03:00`, duration_override: 30, price_override: price }],
      });
      assert.equal(r.status, 200, JSON.stringify(r.data));
    }
    return client;
  };
  const often = await visitsOf("Often", [10, 10, 10]); // most visits, 30
  const big = await visitsOf("Big", [100]); // one visit, the most value
  const twice = await visitsOf("Twice", [10, 10]); // second by visits, 20
  for (const name of ["Aa", "Bbb", "Cccc", "Ddddd", "Eeeeee", "Fffffff", "Gggggggg"]) await visitsOf(name, [15]);

  const range = `from=${day}T00:00:00%2B03:00&to=${day}T23:59:59%2B03:00`;
  const d = (await call("GET", `/api/v1/reports/insights?${range}`)).data;
  assert.equal(d.period_clients, 10);
  assert.equal(d.top_count, 2, "20% of 10");
  assert.deepEqual(d.top_clients_by_visits.map((c) => c.id), [often, twice]);
  assert.deepEqual(d.top_clients_by_value.map((c) => c.id), [big, often]);
  const both = Object.fromEntries(d.top_clients.map((c) => [c.id, [c.rank_visits, c.rank_value]]));
  assert.deepEqual(Object.keys(both).sort(), [often, big, twice].sort(), "everyone in either list, once");
  assert.deepEqual(both[often], [1, 2]);
  assert.deepEqual(both[big], [3, 1]);
});
