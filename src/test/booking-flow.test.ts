import { describe, expect, it } from "vitest";
import { BOOKING_DURATION_MINUTES, buildBookingInterval } from "@/lib/bookingFlow";

describe("booking interval", () => {
  it("creates a one-hour interval from India-local time", () => {
    const result = buildBookingInterval("2027-01-12", "2:30 PM", Date.parse("2027-01-01T00:00:00Z"));
    expect(result.startsAt).toBe("2027-01-12T09:00:00.000Z");
    expect(result.endsAt).toBe("2027-01-12T10:00:00.000Z");
    expect((Date.parse(result.endsAt) - Date.parse(result.startsAt)) / 60_000).toBe(BOOKING_DURATION_MINUTES);
  });

  it("handles midnight and noon correctly", () => {
    const now = Date.parse("2027-01-01T00:00:00Z");
    expect(buildBookingInterval("2027-01-12", "12:00 AM", now).startsAt).toBe("2027-01-11T18:30:00.000Z");
    expect(buildBookingInterval("2027-01-12", "12:00 PM", now).startsAt).toBe("2027-01-12T06:30:00.000Z");
  });

  it("rejects impossible dates and malformed times", () => {
    const now = Date.parse("2027-01-01T00:00:00Z");
    expect(() => buildBookingInterval("2027-02-30", "2:00 PM", now)).toThrow("valid appointment date");
    expect(() => buildBookingInterval("2027-01-12", "13:00 PM", now)).toThrow("valid appointment time");
    expect(() => buildBookingInterval("2027-01-12", "2:60 PM", now)).toThrow("valid appointment time");
  });

  it("rejects a start time that is not in the future", () => {
    const start = Date.parse("2027-01-12T08:30:00.000Z");
    expect(() => buildBookingInterval("2027-01-12", "2:00 PM", start)).toThrow("future appointment time");
  });
});
