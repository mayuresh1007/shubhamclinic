import { describe, expect, it } from "vitest";
import { isBatchExpired } from "@/lib/domain/fefo";
import {
  getIstCalendarDayStartMs,
  getIstDateParts,
  getIstDateString,
  getIstDayBoundsUtc,
} from "@/lib/domain/ist-date";

describe("IST (Asia/Kolkata) calendar day helpers", () => {
  it("shifts UTC late-evening instants into the next IST day (00:00–05:30 IST window)", () => {
    // 2026-12-24 20:00:00 UTC === 2026-12-25 01:30:00 IST
    const lateUtc = new Date("2026-12-24T20:00:00.000Z");
    expect(getIstDateString(lateUtc)).toBe("2026-12-25");
    expect(getIstDateParts(lateUtc)).toMatchObject({
      year: 2026,
      month: 12,
      day: 25,
      hour: 1,
      minute: 30,
    });
    expect(getIstCalendarDayStartMs(lateUtc)).toBe(Date.UTC(2026, 11, 25));
  });

  it("computes exact UTC bounds for a full IST calendar day", () => {
    const { dateString, start, end } = getIstDayBoundsUtc("2026-12-25");
    expect(dateString).toBe("2026-12-25");
    expect(start.toISOString()).toBe("2026-12-24T18:30:00.000Z");
    expect(end.toISOString()).toBe("2026-12-25T18:29:59.999Z");
  });

  it("blocks a batch expiring today in IST even at 01:30 AM IST (when UTC is previous day)", () => {
    const at130AmIst = new Date("2026-12-24T20:00:00.000Z"); // 2026-12-25 01:30 IST
    const batchExpiringDec25 = new Date("2026-12-25T00:00:00.000Z");
    const batchExpiringDec26 = new Date("2026-12-26T00:00:00.000Z");

    expect(isBatchExpired(batchExpiringDec25, at130AmIst)).toBe(true);
    expect(isBatchExpired(batchExpiringDec26, at130AmIst)).toBe(false);
  });
});
