import { assertEquals } from "https://deno.land/std@0.224.0/assert/mod.ts";
import {
  hexToBytes,
  isCapturedGatewayPaymentMatch,
  verifyRazorpaySignature,
} from "./razorpay.ts";

async function sign(orderId: string, paymentId: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw", new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" }, false, ["sign"],
  );
  const signature = await crypto.subtle.sign(
    "HMAC", key, new TextEncoder().encode(orderId + "|" + paymentId),
  );
  return Array.from(new Uint8Array(signature), (b) => b.toString(16).padStart(2, "0")).join("");
}

Deno.test("Razorpay signature accepts exact order/payment pair", async () => {
  const signature = await sign("order_test_123", "pay_test_456", "test_secret");
  assertEquals(await verifyRazorpaySignature("order_test_123", "pay_test_456", signature, "test_secret"), true);
});

Deno.test("Razorpay signature rejects tampering and malformed hex", async () => {
  const signature = await sign("order_test_123", "pay_test_456", "test_secret");
  assertEquals(await verifyRazorpaySignature("order_other", "pay_test_456", signature, "test_secret"), false);
  assertEquals(await verifyRazorpaySignature("order_test_123", "pay_other", signature, "test_secret"), false);
  assertEquals(await verifyRazorpaySignature("order_test_123", "pay_test_456", "not-hex", "test_secret"), false);
});

Deno.test("gateway payment must match order, amount, INR and captured status", () => {
  const captured = { order_id: "order_1", amount: 4900, currency: "INR", status: "captured" };
  assertEquals(isCapturedGatewayPaymentMatch(captured, "order_1", 4900), true);
  assertEquals(isCapturedGatewayPaymentMatch({ ...captured, order_id: "order_2" }, "order_1", 4900), false);
  assertEquals(isCapturedGatewayPaymentMatch({ ...captured, amount: 4901 }, "order_1", 4900), false);
  assertEquals(isCapturedGatewayPaymentMatch({ ...captured, currency: "USD" }, "order_1", 4900), false);
  assertEquals(isCapturedGatewayPaymentMatch({ ...captured, status: "authorized" }, "order_1", 4900), false);
  assertEquals(isCapturedGatewayPaymentMatch({ ...captured, amount: "NaN" }, "order_1", 4900), false);
});

Deno.test("hex parser requires exactly 32 bytes", () => {
  assertEquals(hexToBytes("a".repeat(64))?.length, 32);
  assertEquals(hexToBytes("abc"), null);
});
