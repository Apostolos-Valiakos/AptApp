// Paying a booking in full with a way chosen per service and product (the
// payment step's item list), so the cash and card filters hide only what was
// really paid that way. The server keeps the choice in
// appointment_item_methods (migration 0035).
import { round2, productLineTotal } from "./money";
import type { DiscountState } from "./discount";
import { computeDiscountAmount } from "./discount";

/** The ways an item can be paid. */
export const ITEM_METHODS = ["cash", "card", "bank-transfer"];

export type ItemLine = {
  key: string;
  kind: "service" | "product";
  item_id: string;
  /** Which of its kind it is in the booking (1 for the first "Sauna"). */
  occurrence: number;
  label: string;
  /** What it costs after the booking's discount. */
  amount: number;
  /** An item the cash/card filters hide now: counted, not shown or sent. */
  hidden: boolean;
  /** The way that paid it, for a hidden one. */
  paidWith: string | null;
};

// Splits `total` across `amounts` in proportion, in whole cents, the largest
// remainders first, as the server's discounts.js allocate does.
const allocate = (amounts: number[], total: number) => {
  const cents = amounts.map((a) => Math.max(0, Math.round(a * 100)));
  const sum = cents.reduce((a, b) => a + b, 0);
  const totalC = Math.min(Math.round(total * 100), sum);
  if (sum <= 0 || totalC <= 0) return amounts.map(() => 0);
  const base = cents.map((c) => Math.floor((c * totalC) / sum));
  let left = totalC - base.reduce((a, b) => a + b, 0);
  const order = cents.map((c, i) => ({ i, frac: (c * totalC) % sum })).sort((x, y) => y.frac - x.frac);
  for (const { i } of order) {
    if (left <= 0) break;
    if (base[i] < cents[i]) {
      base[i] += 1;
      left -= 1;
    }
  }
  return base.map((c) => c / 100);
};

/**
 * The booking's services and products as the server prices them: each after
 * its share of the booking's discount (server discounts.js applyDiscount).
 */
export const bookingItemLines = (
  services: any[],
  products: any[],
  discount: DiscountState,
  isHidden: (row: any) => boolean,
): ItemLine[] => {
  const svcAmounts = services.map((s) => Number(s.price_override) || 0);
  const prodAmounts = products.map(productLineTotal);
  const svcBase = discount.scope === "products" ? svcAmounts.map(() => 0) : svcAmounts;
  const prodBase = discount.scope === "services" ? prodAmounts.map(() => 0) : prodAmounts;
  const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
  const off = computeDiscountAmount(discount, sum(svcBase), sum(prodBase));
  const allocs = allocate([...svcBase, ...prodBase], off);

  // A service's place among the same service, by start time as the server counts.
  const byStart = services
    .map((s, i) => ({ s, i }))
    .sort((a, b) => new Date(a.s.start_time).getTime() - new Date(b.s.start_time).getTime() || a.i - b.i);
  const serviceOccurrence = new Map<number, number>();
  const seen = new Map<string, number>();
  for (const { s, i } of byStart) {
    const n = (seen.get(s.service_id) || 0) + 1;
    seen.set(s.service_id, n);
    serviceOccurrence.set(i, n);
  }
  const productSeen = new Map<string, number>();

  return [
    ...services.map((s, i): ItemLine => ({
      key: `service:${i}`,
      kind: "service",
      item_id: s.service_id,
      occurrence: serviceOccurrence.get(i) || 1,
      label: s._label || "",
      amount: round2(svcAmounts[i] - allocs[i]),
      hidden: isHidden(s),
      paidWith: s._paidWith || null,
    })),
    ...products.map((p, i): ItemLine => {
      const n = (productSeen.get(p.product_id) || 0) + 1;
      productSeen.set(p.product_id, n);
      return {
        key: `product:${i}`,
        kind: "product",
        item_id: p.product_id,
        occurrence: n,
        label: p._label || p.name || "",
        amount: round2(prodAmounts[i] - allocs[services.length + i]),
        hidden: isHidden(p),
        paidWith: p._paidWith || null,
      };
    }),
  ].filter((line) => line.item_id);
};

/**
 * What each way is charged now, paying the items in full: what its items
 * cost, less what was paid that way before. Money paid before in a way no
 * item has now (or more than its items) comes off the main way first, then
 * the other.
 */
export const itemCharges = (
  lines: { amount: number; method: string }[],
  paidBefore: Record<string, number>,
  main: string,
): Record<string, number> => {
  const owed: Record<string, number> = {};
  for (const line of lines) owed[line.method] = round2((owed[line.method] || 0) + line.amount);
  const before: Record<string, number> = {};
  for (const [method, paid] of Object.entries(paidBefore || {})) {
    const way = method === "CASH" ? "cash" : method;
    before[way] = round2((before[way] || 0) + (Number(paid) || 0));
  }
  let surplus = 0;
  const due: Record<string, number> = {};
  for (const [method, cost] of Object.entries(owed)) {
    due[method] = round2(Math.max(0, cost - (before[method] || 0)));
    surplus += Math.max(0, (before[method] || 0) - cost);
  }
  for (const [method, paid] of Object.entries(before)) {
    if (!(method in owed)) surplus += paid;
  }
  const order = [main, ...Object.keys(due).filter((m) => m !== main)];
  for (const method of order) {
    if (!(method in due) || surplus <= 0) continue;
    const take = Math.min(surplus, due[method]);
    due[method] = round2(due[method] - take);
    surplus = round2(surplus - take);
  }
  return due;
};
