// Small helpers shared across the routes.

const safeUUID = (id) => {
  if (!id || typeof id !== "string") return null;
  const cleanId = id.trim();
  return cleanId.length === 36 ? cleanId : null;
};

// Ways of paying with real money. "CASH" is cash in another currency: reports
// count it with cash, but the cash filter, which matches "cash" exactly, never
// hides it.
const MONEY_METHODS = ["cash", "CASH", "card", "bank-transfer"];

// Client and service names are kept in capitals, the Greek way (no accents).
// A client's gender as the screens send it: "female" or "male"; anything
// else (or nothing) is null.
const GENDERS = ["female", "male"];
const genderOf = (value) => (GENDERS.includes(value) ? value : null);

const upperName = (name) => (typeof name === "string" ? name.trim().toLocaleUpperCase("el") : name);

// --- VISIBILITY HELPER ---
// If user is 'super_admin', return empty string (no filter).
// If user is standard (staff, admin, manager), filter out 'completed' unless 'save_receipt' is true.
const getVisibilityClause = (user, tableAlias = "a") => {
  if (user.role === "super_admin") {
    return "";
  }
  return ` AND ${tableAlias}.save_receipt = true`;
};

// The client row if it is this shop's walk-in client, otherwise null.
const walkInClientRow = async (db, clientId, shopId) => {
  if (!safeUUID(clientId)) return null;
  const { rows } = await db.query(
    `SELECT c.first_name, c.last_name, c.email, c.phone
     FROM shops s JOIN clients c ON c.id = s.walk_in_client_id
     WHERE s.id = $1 AND c.id = $2`,
    [shopId, clientId],
  );
  return rows[0] || null;
};

const clientInShop = async (db, clientId, shopId) =>
  (await db.query("SELECT 1 FROM clients WHERE id = $1 AND shop_id = $2", [clientId, shopId])).rowCount > 0;

// One password rule for every login (staff, admins, owners' shop admins,
// clients): at least 8 characters, at least one of them a digit. The screens
// check the same (client/src/utils/password.ts). Passwords set before the rule
// keep working; it applies when one is set or changed.
const PASSWORD_RULE = "Password must be at least 8 characters and include a number";
const passwordProblem = (password) =>
  typeof password === "string" && password.length >= 8 && /\d/.test(password) ? null : PASSWORD_RULE;

module.exports = {
  genderOf,
  MONEY_METHODS,
  passwordProblem,
  safeUUID,
  upperName,
  getVisibilityClause,
  walkInClientRow,
  clientInShop,
};
