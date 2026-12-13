import { assertEquals, assertNotEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  isMatchingRazorpayOrder,
  razorpayReceiptForAttempt,
  stablePaymentAttemptId,
} from "./payment-attempt.ts";

Deno.test("payment attempt identity is deterministic for the same user, type and key", async () => {
  const input = "tart-payment-v1|user-1|cover_charge|booking:booking-1";
  const [first, second] = await Promise.all([
    stablePaymentAttemptId(input),
    stablePaymentAttemptId(input),
  ]);
  assertEquals(first, second);
  assertNotEquals(first, await stablePaymentAttemptId(input + "-different"));
  assertEquals(/^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(first), true);
});

Deno.test("Razorpay receipt is stable and within the provider 40-character limit", () => {
  const receipt = razorpayReceiptForAttempt("12345678-1234-5123-8123-123456789012");
  assertEquals(receipt, "tart_12345678123451238123123456789012");
  assertEquals(receipt.length <= 40, true);
});

Deno.test("provider order recovery rejects any receipt, amount, currency or ownership mismatch", () => {
  const expected = {
    receipt: "tart_12345678123451238123123456789012",
    amountMinor: 4900,
    userId: "user-1",
    paymentId: "12345678-1234-5123-8123-123456789012",
    paymentType: "cover_charge",
  };
  const valid = {
    id: "order_test_1",
    receipt: expected.receipt,
    amount: 4900,
    currency: "INR",
    notes: {
      user_id: expected.userId,
      payment_attempt_id: expected.paymentId,
      payment_type: expected.paymentType,
    },
  };
  assertEquals(isMatchingRazorpayOrder(valid, expected), true);
  assertEquals(isMatchingRazorpayOrder({ ...valid, receipt: "other" }, expected), false);
  assertEquals(isMatchingRazorpayOrder({ ...valid, amount: 4901 }, expected), false);
  assertEquals(isMatchingRazorpayOrder({ ...valid, currency: "USD" }, expected), false);
  assertEquals(isMatchingRazorpayOrder({ ...valid, notes: { ...valid.notes, user_id: "user-2" } }, expected), false);
  assertEquals(isMatchingRazorpayOrder({ ...valid, notes: { ...valid.notes, payment_attempt_id: "other" } }, expected), false);
  assertEquals(isMatchingRazorpayOrder(null, expected), false);
});
