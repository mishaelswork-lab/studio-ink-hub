import { describe, it, expect } from "vitest";
import { toKolkataTimestamp, toKolkataInterval, validateBookingInput, isVerifiedPayment } from "@/lib/bookingFlow";

const now = new Date("2026-12-10T04:00:00Z"); // 09:30 IST
const base = { date: "2026-12-20", time: "2:00 PM", style: "Fine line", placement: "Arm", description: "Small rose" };

describe("booking flow rules", () => {
  it("builds explicit Asia/Kolkata timestamps", () => {
    expect(toKolkataTimestamp("2026-12-20", "2:00 PM")).toBe("2026-12-20T14:00:00+05:30");
    expect(toKolkataTimestamp("2026-12-20", "12:00 PM")).toBe("2026-12-20T12:00:00+05:30");
    expect(toKolkataTimestamp("2026-12-20", "12:00 AM")).toBe("2026-12-20T00:00:00+05:30");
  });
  it("rejects invalid dates and times", () => {
    expect(toKolkataTimestamp("2026-02-30", "2:00 PM")).toBeNull();
    expect(toKolkataTimestamp("20-12-2026", "2:00 PM")).toBeNull();
    expect(toKolkataTimestamp("2026-12-20", "25:00")).toBeNull();
  });
  it("builds a valid appointment interval for the selected duration", async () => {
    expect(toKolkataInterval("2026-12-20", "2:00 PM", 2)).toEqual({
      startsAt: "2026-12-20T14:00:00+05:30",
      endsAt: "2026-12-20T10:30:00.000Z",
    });
    expect(toKolkataInterval("2026-12-20", "2:00 PM", 0)).toBeNull();
    expect(toKolkataInterval("2026-12-20", "2:00 PM", 9)).toBeNull();
  });
  it("accepts a valid future booking", () => expect(validateBookingInput(base, now)).toBeNull());
  it("rejects past, too-far and empty bookings", () => {
    expect(validateBookingInput({ ...base, date: "2026-12-10", time: "9:00 AM" }, now)).toMatch(/future/);
    expect(validateBookingInput({ ...base, date: "2027-03-01" }, now)).toMatch(/60 days/);
    expect(validateBookingInput({ ...base, description: "  " }, now)).toMatch(/describe/);
  });
  it("treats payment as successful only on success:true without error", () => {
    expect(isVerifiedPayment({ data: { success: true } })).toBe(true);
    expect(isVerifiedPayment({ data: { success: true }, error: new Error("x") })).toBe(false);
    expect(isVerifiedPayment({ data: { error: "Unknown order" } })).toBe(false);
    expect(isVerifiedPayment({ data: { success: "true" } })).toBe(false);
    expect(isVerifiedPayment(null)).toBe(false);
  });
});
