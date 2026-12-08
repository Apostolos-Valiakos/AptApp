// Settling a debt: payment or write-off, all of it or part.

// GET FULL CLIENT PROFILE (Info + History + File Metadata)
// Lightweight: last N past appointments for the booking sidebar
// ==================== DEBT ====================
const { MONEY_METHODS: DEBT_PAYMENT_METHODS } = require("./common");

// "payment" records money received; "write_off" cancels the debt without revenue.
const parseDebtResolution = (body) => {
  const mode = body.mode;
  if (mode === "write_off") return { method: "write-off", type: "write_off" };
  if (mode === "payment" && DEBT_PAYMENT_METHODS.includes(body.payment_method)) {
    return { method: body.payment_method, type: "payment" };
  }
  return null;
};

// How much of what's owed to settle: `amount` from the body (part of it), or
// everything when not sent. Null when it isn't a positive amount; above what's
// owed is refused by the caller.
const settleAmount = (body, owed) => {
  if (body.amount === undefined || body.amount === null || body.amount === "") return owed;
  const n = Math.round(Number(body.amount) * 100) / 100;
  return n > 0 ? n : null;
};

// The day a payment was received: `paid_on` (YYYY-MM-DD) lets the desk record
// money taken on an earlier day. Null means today (stored as now). Undefined
// when it isn't a real date or lies after today in Athens time, which the
// caller refuses. A write-off is always dated now.
const athensToday = () => new Date().toLocaleDateString("sv-SE", { timeZone: "Europe/Athens" });
const paidOn = (body, type) => {
  if (type !== "payment" || body.paid_on === undefined || body.paid_on === null || body.paid_on === "") return null;
  const v = String(body.paid_on);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const d = new Date(`${v}T00:00:00Z`);
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== v) return undefined;
  if (v > athensToday()) return undefined;
  return v === athensToday() ? null : v;
};

module.exports = {
  DEBT_PAYMENT_METHODS,
  paidOn,
  parseDebtResolution,
  settleAmount,
};
