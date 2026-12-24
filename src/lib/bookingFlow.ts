/** Pure helpers for the booking + payment flow (kept testable, no I/O). */
export const KOLKATA_OFFSET = "+05:30";

/** "2026-12-20" + "2:00 PM" -> "2026-12-20T14:00:00+05:30", or null when invalid. */
export function toKolkataTimestamp(date: string, time: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const m = /^(\d{1,2}):(\d{2})\s?(AM|PM)$/i.exec(time.trim());
  if (!m) return null;
  let h = Number(m[1]); const min = Number(m[2]);
  if (h < 1 || h > 12 || min > 59) return null;
  const pm = m[3].toUpperCase() === "PM";
  if (h === 12) h = pm ? 12 : 0; else if (pm) h += 12;
  const [y, mo, d] = date.split("-").map(Number);
  const check = new Date(Date.UTC(y, mo - 1, d));
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) return null;
  return `${date}T${String(h).padStart(2, "0")}:${String(min).padStart(2, "0")}:00${KOLKATA_OFFSET}`;
}

/** Build a validated appointment interval in the platform's booking timezone. */
export function toKolkataInterval(date: string, time: string, durationHours: number): { startsAt: string; endsAt: string } | null {
  if (!Number.isInteger(durationHours) || durationHours < 1 || durationHours > 8) return null;
  const startsAt = toKolkataTimestamp(date, time);
  if (!startsAt) return null;
  const endsAt = new Date(new Date(startsAt).getTime() + durationHours * 60 * 60 * 1000).toISOString();
  return { startsAt, endsAt };
}

export interface BookingPaymentOrder {
  order_id: string;
  key_id: string;
  amount: number;
  currency: string;
}

const bookingOrderStorageKey = (bookingId: string) => `tart_booking_order_${bookingId}`;

/** Reuse a still-live Razorpay order when the user retries checkout for the same hold. */
export function readCachedBookingOrder(bookingId: string, holdExpiresAt: string): BookingPaymentOrder | null {
  if (new Date(holdExpiresAt).getTime() <= Date.now()) return null;
  try {
    const raw = sessionStorage.getItem(bookingOrderStorageKey(bookingId));
    if (!raw) return null;
    const value = JSON.parse(raw) as BookingPaymentOrder;
    if (!value.order_id || !value.key_id || !Number.isSafeInteger(value.amount) || value.amount <= 0 || value.currency !== "INR") return null;
    return value;
  } catch {
    return null;
  }
}

export function cacheBookingOrder(bookingId: string, order: BookingPaymentOrder): void {
  try {
    sessionStorage.setItem(bookingOrderStorageKey(bookingId), JSON.stringify(order));
  } catch {
    // The order remains usable in this page even when browser storage is blocked.
  }
}

export function clearCachedBookingOrder(bookingId: string): void {
  try {
    sessionStorage.removeItem(bookingOrderStorageKey(bookingId));
  } catch {
    // Ignore unavailable browser storage.
  }
}

const BOOKING_ATTEMPT_STORAGE_KEY = "tart_booking_attempt_v1";

/** Reuse an idempotency key for the same form across retries and page reloads. */
export function getBookingIdempotencyKey(fingerprint: string): string {
  try {
    const stored = sessionStorage.getItem(BOOKING_ATTEMPT_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as { fingerprint?: string; key?: string };
      if (parsed.fingerprint === fingerprint && typeof parsed.key === "string" && parsed.key.length >= 16) {
        return parsed.key;
      }
    }
    const key = crypto.randomUUID();
    sessionStorage.setItem(BOOKING_ATTEMPT_STORAGE_KEY, JSON.stringify({ fingerprint, key }));
    return key;
  } catch {
    return crypto.randomUUID();
  }
}

/** Clear only the matching attempt after verified completion or a confirmed expired hold. */
export function clearBookingIdempotencyKey(fingerprint: string): void {
  try {
    const stored = sessionStorage.getItem(BOOKING_ATTEMPT_STORAGE_KEY);
    if (!stored) return;
    const parsed = JSON.parse(stored) as { fingerprint?: string };
    if (parsed.fingerprint === fingerprint) sessionStorage.removeItem(BOOKING_ATTEMPT_STORAGE_KEY);
  } catch {
    // Storage may be unavailable; the next attempt will generate a fresh key.
  }
}

export interface BookingInput { date: string; time: string; style: string; placement: string; description: string }

/** Returns an error message, or null when the booking input is valid. */
export function validateBookingInput(input: BookingInput, now: Date = new Date(), windowDays = 60): string | null {
  const ts = toKolkataTimestamp(input.date, input.time);
  if (!ts) return "Please choose a valid date and time";
  const at = new Date(ts).getTime();
  if (at <= now.getTime()) return "Please choose a time in the future";
  if (at > now.getTime() + windowDays * 86400000) return `Bookings can be made up to ${windowDays} days ahead`;
  if (!input.style.trim() || input.style.length > 100) return "Please choose a style";
  if (!input.placement.trim() || input.placement.length > 100) return "Please choose a placement";
  if (!input.description.trim() || input.description.length > 2000) return "Please describe your idea (up to 2000 characters)";
  return null;
}

/** Payment counts as successful only when the verify call had no error and returned success:true. */
export function isVerifiedPayment(res: { data?: unknown; error?: unknown } | null | undefined): boolean {
  if (!res || res.error) return false;
  const d = res.data as { success?: unknown } | null | undefined;
  return !!d && d.success === true;
}
