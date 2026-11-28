// A client's gender: required for a new client (front desk and portal
// sign-up), kept when an edit doesn't send it, only Γυναίκα / Άνδρας. Plus the
// two scripts that fill it in for the clients from before. GDS1–GDS5.
//
// Run: node --test tests/server/clientGender.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { ROOT, SHOP, api, createTestDb, dropTestDb, sql, startServer, token } from "../offline/helpers.mjs";

const require = createRequire(import.meta.url);
require("dotenv").config({ path: path.join(ROOT, ".env"), quiet: true });
const jwt = require("jsonwebtoken");
const XLSX = require("xlsx");

const DB = "client_gender_test";
const PORT = 3222;
let server;
let uri;
let fd;
let admin;
const genderOf = (id) => sql(DB, `SELECT COALESCE(gender, '-') FROM clients WHERE id = '${id}'`);

before(async () => {
  uri = createTestDb(DB);
  const one = (role) => sql(DB, `SELECT id FROM users WHERE shop_id='${SHOP}' AND role='${role}' ORDER BY id LIMIT 1`);
  server = await startServer(uri, PORT);
  fd = api(PORT, token(one("frontdesk"), "frontdesk"));
  admin = api(PORT, token(one("admin"), "admin"));
});
after(() => {
  server?.stop();
  dropTestDb(DB);
});

const newClient = (extra = {}) => fd("POST", "/api/v1/clients", { first_name: "Eleni", last_name: "Gendertest", allow_same_phone: true, ...extra });

test("GDS1 a new client needs a gender, Γυναίκα or Άνδρας only", async () => {
  assert.equal((await newClient()).data.error, "gender_required");
  assert.equal((await newClient({ gender: "other" })).status, 400);
  assert.equal(Number(sql(DB, "SELECT count(*) FROM clients WHERE last_name = 'GENDERTEST'")), 0);
  const r = await newClient({ gender: "female" });
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.equal(genderOf(r.data.client.id), "female");
});

test("GDS2 an edit keeps the gender unless it sends one; a wrong one is refused", async () => {
  const id = (await newClient({ gender: "female" })).data.client.id;
  const base = { first_name: "Eleni", last_name: "Gendertest" };
  assert.equal((await fd("PUT", `/api/v1/clients/${id}`, base)).status, 200);
  assert.equal(genderOf(id), "female");
  assert.equal((await fd("PUT", `/api/v1/clients/${id}`, { ...base, gender: "x" })).data.error, "invalid_gender");
  assert.equal((await fd("PUT", `/api/v1/clients/${id}`, { ...base, gender: "male" })).status, 200);
  assert.equal(genderOf(id), "male");
});

test("GDS3 signing up from an invitation needs the gender, and saves it on the client", async () => {
  const id = sql(DB, `INSERT INTO clients (shop_id, first_name, last_name) VALUES ('${SHOP}', 'ANNA', 'SIGNUPGENDER') RETURNING id`).split("\n")[0];
  const invite = jwt.sign({ email: "gender.signup@example.test", clientId: id, shopId: SHOP }, process.env.JWT_SECRET);
  const anyone = api(PORT, "none", { reauth: false });
  const without = await anyone("POST", "/api/v1/signup", { token: invite, password: "abcdefg1" });
  assert.equal(without.data.error, "gender_required");
  assert.equal(Number(sql(DB, "SELECT count(*) FROM users WHERE username = 'gender.signup@example.test'")), 0);
  const ok = await anyone("POST", "/api/v1/signup", { token: invite, password: "abcdefg1", gender: "female" });
  assert.equal(ok.status, 200, JSON.stringify(ok.data));
  assert.equal(genderOf(id), "female");
});

test("GDS4 the clients export has the gender", async () => {
  const r = await admin("GET", "/api/v1/clients/export");
  assert.equal(r.status, 200, JSON.stringify(r.data).slice(0, 200));
  const rows = Array.isArray(r.data) ? r.data : r.data.clients;
  assert.ok(rows.some((c) => c.last_name === "GENDERTEST" && c.gender === "female"));
});

test("GDS5 the fill-in scripts: guess to Excel, then save the checked column by id (dry run first)", () => {
  const a = sql(DB, `INSERT INTO clients (shop_id, first_name, last_name) VALUES ('${SHOP}', 'ΕΛΕΝΗ', 'ΠΑΠΑΔΟΠΟΥΛΟΥ') RETURNING id`).split("\n")[0];
  const b = sql(DB, `INSERT INTO clients (shop_id, first_name, last_name) VALUES ('${SHOP}', 'ΝΙΚΗ', 'ΠΑΠΑΣ') RETURNING id`).split("\n")[0];
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "gender-"));
  const file = path.join(dir, "g.xlsx");
  const env = { ...process.env, POSTGRES_URI: uri };
  const run = (script, ...args) => execFileSync(process.execPath, [path.join(ROOT, "scripts", script), ...args], { env, encoding: "utf8" });
  try {
    run("guess_genders.js", file);
    const book = XLSX.readFile(file);
    const rows = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { defval: "" });
    const rowA = rows.find((r) => r.id === a);
    const rowB = rows.find((r) => r.id === b);
    assert.equal(rowA["Φύλο"], "Γυναίκα");
    assert.equal(rowA["Βεβαιότητα"], "Σίγουρο");
    assert.equal(rowB["Φύλο"], "", "a tie is left empty");
    assert.equal(rowB["Βεβαιότητα"], "Έλεγχος");
    assert.equal(rows[0]["Βεβαιότητα"], "Έλεγχος", "the ones to check come first");
    assert.ok(!rows.some((r) => r.last_name === "GENDERTEST"), "clients with a gender aren't listed");
    // The person checking types an answer for the tie.
    rowB["Φύλο"] = "Γ";
    const only = [rowA, rowB];
    const out = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(out, XLSX.utils.json_to_sheet(only), "x");
    XLSX.writeFile(out, file);
    run("import_genders.js", file);
    assert.equal(genderOf(a), "-", "a dry run saves nothing");
    run("import_genders.js", file, "--commit");
    assert.equal(genderOf(a), "female");
    assert.equal(genderOf(b), "female");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
