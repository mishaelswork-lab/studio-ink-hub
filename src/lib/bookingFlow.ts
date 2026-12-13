const INDIA_OFFSET = "+05:30";
export const BOOKING_DURATION_MINUTES = 60;

/**
 * Convert the booking form's India-local date/time into an explicit UTC interval.
 * The database remains authoritative for availability and overlap validation.
 */
export function buildBookingInterval(
  date: string,
  time: string,
  now = Date.now(),
): { startsAt: string; endsAt: string } {
  const dateMatch = /^(\d{4})-(\d{2})-(\d{2})$/.exec(date);
  const timeMatch = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(time);
  if (!dateMatch || !timeMatch) throw new Error("Please select a valid appointment date and time");

  const [, year, month, day] = dateMatch;
  const dateCheck = new Date(Date.UTC(Number(year), Number(month) - 1, Number(day)));
  if (
    dateCheck.getUTCFullYear() !== Number(year) ||
    dateCheck.getUTCMonth() !== Number(month) - 1 ||
    dateCheck.getUTCDate() !== Number(day)
  ) throw new Error("Please select a valid appointment date");

  const hour12 = Number(timeMatch[1]);
  const minute = Number(timeMatch[2]);
  if (hour12 < 1 || hour12 > 12 || minute < 0 || minute > 59) {
    throw new Error("Please select a valid appointment time");
  }
  let hour24 = hour12 % 12;
  if (timeMatch[3].toUpperCase() === "PM") hour24 += 12;

  const localStart = new Date(
    `${date}T${String(hour24).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00${INDIA_OFFSET}`,
  );
  if (localStart.getTime() <= now) throw new Error("Please choose a future appointment time");

  const localEnd = new Date(localStart.getTime() + BOOKING_DURATION_MINUTES * 60_000);
  return { startsAt: localStart.toISOString(), endsAt: localEnd.toISOString() };
}
