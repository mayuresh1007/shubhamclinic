/**
 * Canonical India Standard Time (IST / Asia/Kolkata, UTC+05:30, no DST) helpers.
 * Use these everywhere calendar dates govern Indian compliance:
 * - FEFO batch expiry blocking (`expiryDate <= today` in IST)
 * - OPD token queue date windows & day-end shop closing
 * - Indian Financial Year rollover (April 1 00:00 IST)
 */
export const IST_TIMEZONE = "Asia/Kolkata";
export const IST_OFFSET_MS = (5 * 60 + 30) * 60 * 1000; // +05:30 = 19,800,000 ms

export interface IstDateParts {
  year: number;
  month: number; // 1-12
  day: number; // 1-31
  hour: number; // 0-23
  minute: number; // 0-59
  second: number; // 0-59
}

export function getIstDateParts(date: Date = new Date()): IstDateParts {
  const shifted = new Date(date.getTime() + IST_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: shifted.getUTCHours(),
    minute: shifted.getUTCMinutes(),
    second: shifted.getUTCSeconds(),
  };
}

/**
 * Returns canonical `YYYY-MM-DD` for the given instant in IST (`Asia/Kolkata`).
 */
export function getIstDateString(date: Date = new Date()): string {
  const { year, month, day } = getIstDateParts(date);
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

/**
 * Returns UTC epoch milliseconds corresponding to `YYYY-MM-DDT00:00:00.000Z`
 * for the IST calendar date of `instant`. Ideal for comparing against `@db.Date`
 * values loaded from Postgres (which Prisma returns as UTC midnight).
 */
export function getIstCalendarDayStartMs(instant: Date = new Date()): number {
  const { year, month, day } = getIstDateParts(instant);
  return Date.UTC(year, month - 1, day);
}

/**
 * Returns UTC epoch milliseconds for a pure calendar `@db.Date` value
 * (e.g. `inventory_batches.expiryDate`) without shifting by timezone.
 */
export function getDbDateKeyMs(dbDate: Date): number {
  return Date.UTC(dbDate.getUTCFullYear(), dbDate.getUTCMonth(), dbDate.getUTCDate());
}

/**
 * Given an optional `YYYY-MM-DD` IST calendar date string (or default today in IST),
 * returns exact UTC instant bounds `[start, end]` covering `00:00:00.000+05:30`
 * through `23:59:59.999+05:30`.
 */
export function getIstDayBoundsUtc(dateStr?: string | null): {
  dateString: string;
  start: Date;
  end: Date;
} {
  const dateString =
    dateStr && /^\d{4}-\d{2}-\d{2}$/.test(dateStr.trim())
      ? dateStr.trim()
      : getIstDateString();

  const [yStr, mStr, dStr] = dateString.split("-");
  const year = Number(yStr);
  const month = Number(mStr);
  const day = Number(dStr);

  const utcMidnightOfIstDate = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  const start = new Date(utcMidnightOfIstDate - IST_OFFSET_MS);
  const end = new Date(start.getTime() + 24 * 60 * 60 * 1000 - 1);

  return { dateString, start, end };
}

/**
 * Formats an instant cleanly in IST (`Asia/Kolkata`) using `en-IN` locale.
 */
export function formatIstDateTime(
  date: Date | string,
  options?: Intl.DateTimeFormatOptions,
): string {
  const parsed = typeof date === "string" ? new Date(date) : date;
  return parsed.toLocaleString("en-IN", {
    timeZone: IST_TIMEZONE,
    ...options,
  });
}

export function formatIstDate(
  date: Date | string,
  options?: Intl.DateTimeFormatOptions,
): string {
  const parsed = typeof date === "string" ? new Date(date) : date;
  return parsed.toLocaleDateString("en-IN", {
    timeZone: IST_TIMEZONE,
    ...options,
  });
}
