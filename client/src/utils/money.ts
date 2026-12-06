// The money rules shared by every screen (and the offline calendar), the
// same as the server's: an appointment costs its services at their charged
// price (price_override, else the catalogue price) plus its products.

export const round2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

/** The VAT added to a product's bulk price (fixed; the server's domain/bonus.js uses the same). */
export const BULK_VAT_PERCENT = 24;
/** A bulk price (before VAT) with the VAT, to the cent. */
export const bulkWithVat = (bulk: number) => round2((Number(bulk) * (100 + BULK_VAT_PERCENT)) / 100);

/**
 * A product line after its own discount (the booking dialog's products tab):
 * `price` × `quantity`, less `discount_value` percent (`discount_type`
 * "percent") or that many euros ("fixed"), never below zero. Mirrors the
 * server's discounts.js productLineTotal. The booking's discount (the payment
 * tab), when it includes products, comes on top of this.
 */
export const productLineTotal = (p: any) => {
  const gross = round2((Number(p?.price) || 0) * (Number(p?.quantity) || 1));
  const value = Number(p?.discount_value) || 0;
  if (!p?.discount_type || value <= 0 || gross <= 0) return gross;
  const off = p.discount_type === "fixed" ? value : (gross * Math.min(value, 100)) / 100;
  return round2(gross - Math.min(round2(off), gross));
};

/** Total of service lines (`price_override` ?? `price`) and product lines (after their own discount). */
export const appointmentTotal = (services: any[] = [], products: any[] = []) =>
  round2(
    services.reduce((sum, s) => sum + Number(s?.price_override ?? s?.price ?? 0), 0) +
      products.reduce((sum, p) => sum + productLineTotal(p), 0),
  );

/** "paid" once the paid amount covers the total (to the cent), "partial" if anything is paid. */
export const paymentStatus = (total: number, paid: number): "paid" | "partial" | "unpaid" =>
  paid <= 0 ? "unpaid" : paid + 0.005 >= total ? "paid" : "partial";

/**
 * How a payment at the till is shared out. Packages and gift cards sold with
 * it (`extras`) are paid first: by the first way of paying, and what it
 * doesn't cover by the second. Only the rest of each goes to what's owed.
 */
export const paymentShares = (amountNow: number, extras: number, secondAmount: number | null) => {
  const extrasOnFirst = Math.min(amountNow, extras);
  const extrasOnSecond = round2(extras - extrasOnFirst);
  return {
    extrasOnSecond,
    owedOnFirst: round2(amountNow - extrasOnFirst),
    owedOnSecond: secondAmount === null ? 0 : round2(Math.max(0, secondAmount - extrasOnSecond)),
  };
};
