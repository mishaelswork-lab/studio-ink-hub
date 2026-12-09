export interface RazorpayGatewayPayment {
  order_id?: unknown;
  amount?: unknown;
  currency?: unknown;
  status?: unknown;
}
export function hexToBytes(hex: string): Uint8Array | null {
  if (!/^[0-9a-f]{64}$/i.test(hex)) return null;
  return new Uint8Array(hex.match(/.{2}/g)!.map((byte) => parseInt(byte, 16)));
}
export async function verifyRazorpaySignature(
  orderId: string, paymentId: string, suppliedSignature: string, keySecret: string,
): Promise<boolean> {
  const signatureBytes = hexToBytes(suppliedSignature);
  if (!signatureBytes || !orderId || !paymentId || !keySecret) return false;
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(keySecret),
    { name: "HMAC", hash: "SHA-256" }, false, ["verify"],
  );
  const signatureBuffer = new ArrayBuffer(signatureBytes.byteLength);
  new Uint8Array(signatureBuffer).set(signatureBytes);
  return await crypto.subtle.verify(
    "HMAC", key, signatureBuffer,
    new TextEncoder().encode(orderId + "|" + paymentId),
  );
}
export function isCapturedGatewayPaymentMatch(
  payment: RazorpayGatewayPayment, expectedOrderId: string, expectedAmountMinor: number,
): boolean {
  return payment.order_id === expectedOrderId
    && Number.isSafeInteger(Number(payment.amount))
    && Number(payment.amount) === expectedAmountMinor
    && payment.currency === "INR"
    && payment.status === "captured";
}
