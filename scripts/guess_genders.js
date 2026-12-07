#!/usr/bin/env node
/**
 * Step 1 of filling in the gender of the clients from before it was required:
 * guesses each one's from their name (scripts/gender_guess.js) and writes an
 * Excel file to check. Nothing in the database changes.
 *
 * The file has one row per client still without a gender: id, names, phone,
 * the guess, how sure it is, and a "Φύλο" column filled with the guess when it
 * isn't in doubt. Unsure rows come first. Fill in or correct "Φύλο" (Γυναίκα /
 * Άνδρας, or Γ / Α), then: node scripts/import_genders.js <file> [--commit]
 *
 * Usage: node scripts/guess_genders.js [output.xlsx]   (default: clients_gender.xlsx)
 */
require("dotenv").config({ path: require("path").join(__dirname, "..", ".env") });
const path = require("path");
const XLSX = require("xlsx");
const { Pool } = require("pg");
const { guessGender } = require("./gender_guess");

const SHOP_ID = "00000000-0000-0000-0000-000000000001";
const OUT = path.resolve(process.argv[2] || "clients_gender.xlsx");
const LABEL = { female: "Γυναίκα", male: "Άνδρας" };
const CERTAINTY = { check: "Έλεγχος", likely: "Πιθανό", sure: "Σίγουρο" };
const ORDER = { check: 0, likely: 1, sure: 2 };

(async () => {
  const pool = new Pool({ connectionString: process.env.POSTGRES_URI });
  // Real clients only: not the walk-in placeholder, not deleted ones.
  const { rows } = await pool.query(
    `SELECT c.id, c.first_name, c.last_name, c.phone
     FROM clients c
     WHERE c.shop_id = $1 AND c.gender IS NULL AND NOT COALESCE(c.is_deleted, false)
       AND c.id IS DISTINCT FROM (SELECT walk_in_client_id FROM shops WHERE id = $1)
     ORDER BY c.last_name, c.first_name`,
    [SHOP_ID],
  );
  await pool.end();

  const sheet = rows
    .map((c) => ({ c, g: guessGender(c.first_name, c.last_name) }))
    .sort((a, b) => ORDER[a.g.certainty] - ORDER[b.g.certainty])
    .map(({ c, g }) => ({
      id: c.id,
      "Όνομα": c.first_name || "",
      "Επώνυμο": c.last_name || "",
      "Τηλέφωνο": c.phone || "",
      "Πρόταση": g.gender ? LABEL[g.gender] : "",
      "Βεβαιότητα": CERTAINTY[g.certainty],
      // The column to check: the guess when there is one, else empty to fill in.
      "Φύλο": g.gender ? LABEL[g.gender] : "",
    }));

  const book = XLSX.utils.book_new();
  const ws = XLSX.utils.json_to_sheet(sheet);
  ws["!cols"] = [{ wch: 38 }, { wch: 18 }, { wch: 20 }, { wch: 14 }, { wch: 10 }, { wch: 11 }, { wch: 10 }];
  XLSX.utils.book_append_sheet(book, ws, "Φύλο πελατών");
  XLSX.writeFile(book, OUT);

  const count = (k) => sheet.filter((r) => r["Βεβαιότητα"] === CERTAINTY[k]).length;
  console.log(`${sheet.length} clients without a gender → ${OUT}`);
  console.log(`  to check: ${count("check")}   likely: ${count("likely")}   sure: ${count("sure")}`);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
