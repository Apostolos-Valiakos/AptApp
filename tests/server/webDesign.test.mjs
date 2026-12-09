// The computer redesign (docs/redesign/WEB_REDESIGN_PLAN.md step 1, WD1): each
// user's choice of the new or the classic design, kept on their account, and
// the shop's menu on top or on the side, set with the shop's colour.
//
// Run: node --test tests/server/webDesign.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { SHOP, api, createTestDb, dropTestDb, sql, startServer, token } from "../offline/helpers.mjs";

const DB = "web_design_test";
const PORT = 3229;
let server;
const ids = {};

before(async () => {
  const uri = createTestDb(DB);
  ids.admin = sql(DB, `SELECT id FROM users WHERE shop_id = '${SHOP}' AND role = 'admin' LIMIT 1`);
  ids.other = sql(DB, `SELECT id FROM users WHERE shop_id = '${SHOP}' AND id <> '${ids.admin}' AND role <> 'client' LIMIT 1`);
  server = await startServer(uri, PORT);
  // The copy of the dev data may hold someone's own choices: start from the
  // defaults (after the server has run the migrations).
  sql(DB, `UPDATE users SET ui_design = 'classic', ui_phone_design = 'new'`);
  sql(DB, `UPDATE shops SET nav_layout = 'top'`);
});
after(() => {
  server?.stop();
  dropTestDb(DB);
});

const as = (role, id = ids.admin) => api(PORT, token(id, role));

test("WD1 every user starts on the classic design and switches only their own account", async () => {
  const admin = as("admin");
  const other = as("frontdesk", ids.other);
  assert.equal((await admin("GET", "/api/v1/profile/design")).data.design, "classic");
  assert.equal((await other("GET", "/api/v1/profile/design")).data.design, "classic");

  const r = await admin("PUT", "/api/v1/profile/design", { design: "new" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal((await admin("GET", "/api/v1/profile/design")).data.design, "new");
  assert.equal((await admin("GET", "/api/v1/profile")).data.ui_design, "new", "the profile carries it too");
  assert.equal((await other("GET", "/api/v1/profile/design")).data.design, "classic", "another user is untouched");

  assert.equal((await admin("PUT", "/api/v1/profile/design", { design: "classic" })).status, 200);
  assert.equal((await admin("GET", "/api/v1/profile/design")).data.design, "classic");
});

test("WD1 only the two designs are accepted, and clients have no such switch", async () => {
  for (const design of ["dark", "", null, undefined]) {
    const r = await as("admin")("PUT", "/api/v1/profile/design", { design });
    assert.equal(r.status, 400, String(design));
    assert.equal(r.data.error, "invalid_design");
  }
  assert.equal((await as("client")("PUT", "/api/v1/profile/design", { design: "new" })).status, 403);
});

test("WD1 the shop's menu is on top until changed; admins, super admins and front desk change it, as the colour", async () => {
  const before = (await as("admin")("GET", "/api/v1/shop")).data;
  assert.equal(before.nav_layout, "top");

  for (const role of ["admin", "super_admin", "frontdesk"]) {
    const r = await as(role)("PUT", "/api/v1/shop/theme", { navLayout: "side" });
    assert.equal(r.status, 200, `${role}: ${JSON.stringify(r.data)}`);
    assert.equal(r.data.navLayout, "side");
    assert.equal(r.data.primaryColor, before.primary_color, "the colour stays when only the menu changes");
    assert.equal((await as(role)("PUT", "/api/v1/shop/theme", { navLayout: "top" })).status, 200);
  }
  assert.equal((await as("staff")("PUT", "/api/v1/shop/theme", { navLayout: "side" })).status, 403);

  const colourOnly = await as("admin")("PUT", "/api/v1/shop/theme", { primaryColor: "#123456" });
  assert.equal(colourOnly.data.navLayout, "top", "the menu stays when only the colour changes");
  const bad = await as("admin")("PUT", "/api/v1/shop/theme", { navLayout: "bottom" });
  assert.equal(bad.status, 400);
  assert.equal(bad.data.error, "invalid_nav_layout");
  assert.equal((await as("admin")("PUT", "/api/v1/shop/theme", {})).status, 400);
});

test("WD9b the phone has its own choice: the new phone design until switched, apart from the computer's", async () => {
  const admin = as("admin");
  const other = as("frontdesk", ids.other);
  assert.equal((await admin("GET", "/api/v1/profile/design")).data.phone_design, "new");

  const r = await admin("PUT", "/api/v1/profile/design", { phone_design: "classic" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.deepEqual(r.data, { design: "classic", phone_design: "classic" });
  assert.equal((await admin("GET", "/api/v1/profile")).data.ui_phone_design, "classic", "the profile carries it too");
  assert.equal((await other("GET", "/api/v1/profile/design")).data.phone_design, "new", "another user is untouched");

  // Changing the computer's leaves the phone's, and the other way round.
  assert.deepEqual((await admin("PUT", "/api/v1/profile/design", { design: "new" })).data, { design: "new", phone_design: "classic" });
  assert.deepEqual((await admin("PUT", "/api/v1/profile/design", { phone_design: "new" })).data, { design: "new", phone_design: "new" });

  assert.equal((await admin("PUT", "/api/v1/profile/design", { phone_design: "dark" })).status, 400);
  assert.equal((await admin("PUT", "/api/v1/profile/design", {})).status, 400);
  assert.equal((await as("client")("PUT", "/api/v1/profile/design", { phone_design: "classic" })).status, 403);
  await admin("PUT", "/api/v1/profile/design", { design: "classic" });
});
