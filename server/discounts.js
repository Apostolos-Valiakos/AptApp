const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

// Total discount for a base amount. `value` is a percentage for "percent"/"code",
// a currency amount for "fixed". Never exceeds the base.
const discountTotal = (type, value, base) => {
  const v = Number(value) || 0;
  if (!type || v <= 0 || base <= 0) return 0;
  const raw = type === "fixed" ? v : (base * v) / 100;
  return round2(Math.min(raw, base));
};

// A product line's own discount (the booking dialog's products tab): "percent"
// (at most 100) or "fixed" (euros off the line), else none.
const LINE_DISCOUNT_TYPES = ["percent", "fixed"];
const lineDiscountOf = (p) => {
  const type = LINE_DISCOUNT_TYPES.includes(p?.discount_type) ? p.discount_type : null;
  const value = Number(p?.discount_value) || 0;
  return type && value > 0 ? { type, value: type === "percent" ? Math.min(value, 100) : value } : null;
};

/** A product line after its own discount: price × quantity less it, never below 0 (client utils/money.ts mirrors it). */
const productLineTotal = (p) => {
  const gross = round2((Number(p?.price) || 0) * (Number(p?.quantity) || 1));
  const d = lineDiscountOf(p);
  if (!d || gross <= 0) return gross;
  const off = d.type === "fixed" ? d.value : (gross * d.value) / 100;
  return round2(gross - Math.min(round2(off), gross));
};

// Splits `total` across lines proportionally to their amounts, in integer cents
// (largest-remainder method), so allocations sum exactly and never exceed a line.
const allocate = (amounts, total) => {
  const cents = amounts.map((a) => Math.max(0, Math.round(a * 100)));
  const sum = cents.reduce((a, b) => a + b, 0);
  const totalC = Math.min(Math.round(total * 100), sum);
  if (sum <= 0 || totalC <= 0) return amounts.map(() => 0);
  const base = cents.map((c) => Math.floor((c * totalC) / sum));
  let left = totalC - base.reduce((a, b) => a + b, 0);
  const order = cents
    .map((c, i) => ({ i, frac: (c * totalC) % sum }))
    .sort((x, y) => y.frac - x.frac);
  for (const { i } of order) {
    if (left <= 0) break;
    if (base[i] < cents[i]) {
      base[i] += 1;
      left -= 1;
    }
  }
  return base.map((c) => c / 100);
};

// Applies a discount to service prices and/or product lines, per scope:
// "services" (default), "products", or "total" (both). Product lines count
// after their own discount (productLineTotal): the booking's comes on top. Returns discounted
// copies plus the list prices, so reports keep working off price_override /
// total_price while list prices stay recoverable for editing.
const applyDiscount = ({ type, value, scope }, services, products, { includeProducts = true } = {}) => {
  const svcAmounts = services.map((s) => Number(s.price_override) || 0);
  const prodAmounts = products.map(productLineTotal);
  const useServices = scope !== "products";
  const useProducts = scope !== "services" && includeProducts;
  const svcBase = useServices ? svcAmounts : svcAmounts.map(() => 0);
  const prodBase = useProducts ? prodAmounts : prodAmounts.map(() => 0);
  const base =
    svcBase.reduce((a, b) => a + b, 0) + prodBase.reduce((a, b) => a + b, 0);
  const total = discountTotal(type, value, base);
  const allocs = allocate([...svcBase, ...prodBase], total);
  const svcAlloc = allocs.slice(0, services.length);
  const prodAlloc = allocs.slice(services.length);

  return {
    services: services.map((s, i) => ({
      ...s,
      list_price: svcAmounts[i],
      price_override: round2(svcAmounts[i] - svcAlloc[i]),
    })),
    productLineTotals: prodAmounts.map((a, i) => round2(a - prodAlloc[i])),
    discountAmount: round2(allocs.reduce((a, b) => a + b, 0)),
  };
};

module.exports = { round2, discountTotal, allocate, applyDiscount, productLineTotal, lineDiscountOf };
