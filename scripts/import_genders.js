#!/usr/bin/env node
/**
 * Step 2 of filling in the clients' gender: reads the Excel file made by
 * scripts/guess_genders.js (after checking it) and saves the "Φύλο" column,
 * by client id. Dry run by default: it prints what it would do; add --commit
 * to save.
 *
 * "Φύλο" may say Γυναίκα / Άνδρας, Γ / Α, F / M, female / male (any case or
 * accents). An empty cell leaves that client as they are. A client that has a
 * gender already isn't changed unless --overwrite is given.
 *
 * Usage: node scripts/import_genders.js <file.xlsx> [--commit] [--overwrite]
 */
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const XLSX = require("xlsx");
const { Pool } = require("pg");
const { plain } = require("./gender_guess");

const SHOP_ID = "00000000-0000-0000-0000-000000000001";
const FILE = process.argv.slice(2).find((a) => !a.startsWith("--"));
const COMMIT = process.argv.includes("--commit");
const OVERWRITE = process.argv.includes("--overwrite");

/** "female" / "male" from what was typed, null when empty, undefined when unreadable. */
const readGender = (value) => {
  const v = plain(value).trim();
  if (!v) return null;
  if (["ΓΥΝΑΙΚΑ", "Γ", "F", "FEMALE", "WOMAN", "Θ", "ΘΗΛΥ"].includes(v)) return "female";
  if (["ΑΝΔΡΑΣ", "Α", "M", "MALE", "MAN", "Α΄", "ΑΡΡΕΝ"].includes(v)) return "male";
  return undefined;
};

(async () => {
  if (!FILE) {
    console.error("Usage: node scripts/import_genders.js <file.xlsx> [--commit] [--overwrite]");
    process.exit(1);
  }
  const book = XLSX.readFile(FILE);
  const rows = XLSX.utils.sheet_to_json(book.Sheets[book.SheetNames[0]], { defval: "" });
  const pool = new Pool({ connectionString: process.env.POSTGRES_URI });
  const client = await pool.connect();
  const tally = { female: 0, male: 0, empty: 0, unreadable: [], unknownClient: [], kept: 0 };
  try {
    await client.query("BEGIN");
    for (const [i, row] of rows.entries()) {
      const gender = readGender(row["Φύλο"]);
      if (gender === null) {
        tally.empty++;
        continue;
      }
      if (gender === undefined) {
        tally.unreadable.push(`row ${i + 2}: "${row["Φύλο"]}"`);
        continue;
      }
      const { rows: found } = await client.query("SELECT gender FROM clients WHERE id = $1 AND shop_id = $2", [String(row.id), SHOP_ID]);
      if (!found[0]) {
        tally.unknownClient.push(`row ${i + 2}: ${row.id}`);
        continue;
      }
      if (found[0].gender && !OVERWRITE) {
        tally.kept++;
        continue;
      }
      await client.query("UPDATE clients SET gender = $1 WHERE id = $2 AND shop_id = $3", [gender, String(row.id), SHOP_ID]);
      tally[gender]++;
    }
    await client.query(COMMIT ? "COMMIT" : "ROLLBACK");
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  } finally {
    client.release();
    await pool.end();
  }
  console.log(`${COMMIT ? "Saved" : "Would save (dry run; add --commit)"}: ${tally.female} Γυναίκα, ${tally.male} Άνδρας`);
  console.log(`  left empty: ${tally.empty}   already had one (kept): ${tally.kept}`);
  if (tally.unreadable.length) console.log(`  unreadable "Φύλο" (skipped): ${tally.unreadable.length}\n    ${tally.unreadable.slice(0, 20).join("\n    ")}`);
  if (tally.unknownClient.length) console.log(`  unknown client id (skipped): ${tally.unknownClient.length}\n    ${tally.unknownClient.slice(0, 20).join("\n    ")}`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
