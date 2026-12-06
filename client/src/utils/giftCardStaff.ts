// A gift card sold at the till is booked on a staff member named Δωροκάρτες
// (or Δωροκάρτα), found by name like the sauna and hammam (utils/placeStaff.ts).
// Every line on it lasts 10 minutes: the server saves that whatever is sent
// (server/domain/bookings.js fixGiftCardDurations); the screens show it.
import { foldText } from "./text";

export const GIFT_CARD_MINUTES = 10;

export const isGiftCardStaffName = (name: string | null | undefined) => /^δωροκαρτ(εσ|α)$/.test(foldText(name));

/** Whether `staffId` is the gift-card staff member among `staff`. */
export const isGiftCardStaff = (staffId: unknown, staff: any[] | null | undefined) =>
  staffId != null && (staff || []).some((s) => String(s?.id) === String(staffId) && isGiftCardStaffName(s?.name));
