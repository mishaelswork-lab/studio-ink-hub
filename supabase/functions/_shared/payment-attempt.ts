export type RazorpayOrderLike = {
  id?: unknown;
  amount?: unknown;
  currency?: unknown;
  receipt?: unknown;
  notes?: Record<string, unknown> | null;
};

export async function stablePaymentAttemptId(value: string): Promise<string> {
  const digest = new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)));
  digest[6] = (digest[6] & 0x0f) | 0x50;
  digest[8] = (digest[8] & 0x3f) | 0x80;
  const hex = Array.from(digest.slice(0, 16), (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export function razorpayReceiptForAttempt(paymentId: string): string {
  return `tart_${paymentId.replaceAll("-", "")}`;
}

export function isMatchingRazorpayOrder(
  order: RazorpayOrderLike | null,
  expected: { receipt: string; amountMinor: number; userId: string; paymentId: string; paymentType: string },
): order is RazorpayOrderLike & { id: string } {
  return !!order &&
    typeof order.id === "string" && order.id.length > 0 &&
    order.receipt === expected.receipt &&
    Number(order.amount) === expected.amountMinor &&
    order.currency === "INR" &&
    order.notes?.user_id === expected.userId &&
    order.notes?.payment_attempt_id === expected.paymentId &&
    order.notes?.payment_type === expected.paymentType;
}
