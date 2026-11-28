// A client's history sends the variation picked for each service next to its
// name, wherever it's listed: the client card (client profile, quick profile,
// portal), the booking dialog's past visits and its list of the day's other
// bookings. The screens show it on its own line (utils/serviceVariations.ts
// variationLine). Names are trimmed; a blank variation counts as none. HV1–HV3.
//
// Run: node --test tests/server/historyVariations.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { SHOP, api, createTestDb, dropTestDb, sql, startServer, token } from "../offline/helpers.mjs";

const DB = "history_variations_test";
const PORT = 3223;
let server;
let fd;
const ids = {};
// Yesterday, inside the client card's three months.
const DAY = new Date(Date.now() - 86400000).toLocaleDateString("sv-SE", { timeZone: "Europe/Athens" });

before(async () => {
  const uri = createTestDb(DB);
  server = await startServer(uri, PORT);
  fd = api(PORT, token(sql(DB, `SELECT id FROM users WHERE shop_id='${SHOP}' AND role='frontdesk' ORDER BY id LIMIT 1`), "frontdesk"));
  [ids.service, ids.serviceName] = sql(DB, `SELECT id || '|' || name FROM services WHERE shop_id='${SHOP}' AND COALESCE(is_active, true) ORDER BY name LIMIT 1`).split("|");
  ids.staff = sql(DB, `SELECT id FROM staff WHERE shop_id='${SHOP}' ORDER BY name LIMIT 1`);
  ids.client = sql(DB, `INSERT INTO clients (shop_id, first_name, last_name, gender) VALUES ('${SHOP}', 'ANNA', 'VARIATIONTEST', 'female') RETURNING id`).split("\n")[0];
  ids.appt = sql(DB, `INSERT INTO appointments (client_id, status, shop_id, save_receipt) VALUES ('${ids.client}', 'completed', '${SHOP}', true) RETURNING id`).split("\n")[0];
  // Three lines: a variation, none, and a blank one (older rows).
  for (const [time, variation] of [["10:00", "'2Η ΣΥΝΕΔΡΙΑ'"], ["11:00", "NULL"], ["12:00", "'  '"]]) {
    sql(DB, `INSERT INTO appointment_services (appointment_id, service_id, staff_id, start_time, duration_override, price_override, variation_name, shop_id)
             VALUES ('${ids.appt}', '${ids.service}', '${ids.staff}', TIMESTAMP '${DAY} ${time}' AT TIME ZONE 'Europe/Athens', 60, 30, ${variation}, '${SHOP}')`);
  }
});
after(() => {
  server?.stop();
  dropTestDb(DB);
});

const variations = ["2Η ΣΥΝΕΔΡΙΑ", null, null];
const names = () => [ids.serviceName, ids.serviceName, ids.serviceName];

test("HV1 the client card's history: the visit's services and each line, in time order", async () => {
  const r = await fd("GET", `/api/v1/clients/${ids.client}/full`);
  assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 200));
  const visit = r.data.history.find((a) => a.id === ids.appt);
  assert.equal(visit.service_names, names().join(", "));
  assert.deepEqual(visit.services_paid.map((s) => s.name), names());
  assert.deepEqual(visit.services_paid.map((s) => s.variation), variations);
});

test("HV2 the booking dialog's past visits", async () => {
  const r = await fd("GET", `/api/v1/clients/${ids.client}/past-appointments?limit=10&status=all`);
  assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 200));
  const visit = r.data.find((a) => a.id === ids.appt);
  assert.equal(visit.service_names, names().join(", "));
  assert.deepEqual(visit.services_paid.map((s) => s.name), names());
  assert.deepEqual(visit.services_paid.map((s) => s.variation), variations);
});

test("HV3 the booking dialog's list of the client's other bookings that day", async () => {
  const r = await fd("GET", `/api/v1/clients/${ids.client}/appointments-on-date?date=${DAY}`);
  assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 200));
  const services = r.data.find((a) => a.id === ids.appt).services;
  assert.deepEqual(services.map((s) => s.service_name), names());
  assert.deepEqual(services.map((s) => s.variation), variations);
});
