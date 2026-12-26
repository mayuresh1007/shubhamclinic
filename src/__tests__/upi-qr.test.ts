import { describe, expect, it } from "vitest";
import { buildUpiPayUri, isValidUpiVpa } from "@/lib/domain/upi";

describe("UPI QR payment URI helper", () => {
  it("validates standard NPCI VPA handles", () => {
    expect(isValidUpiVpa("bramhanath.medical@okaxis")).toBe(true);
    expect(isValidUpiVpa("store-01@ybl")).toBe(true);
    expect(isValidUpiVpa("invalid-upi")).toBe(false);
    expect(isValidUpiVpa("@upi")).toBe(false);
  });

  it("builds exact-paisa upi://pay URIs without float math", () => {
    const uri = buildUpiPayUri({
      vpa: "bramhanath@upi",
      payeeName: "Bramhanath Medical",
      amountPaise: 14550n,
      transactionRef: "INV/26-27/00042",
      transactionNote: "Pharmacy Bill",
    });

    expect(uri.startsWith("upi://pay?")).toBe(true);
    const parsed = new URL(uri);
    expect(parsed.searchParams.get("pa")).toBe("bramhanath@upi");
    expect(parsed.searchParams.get("pn")).toBe("Bramhanath Medical");
    expect(parsed.searchParams.get("am")).toBe("145.50");
    expect(parsed.searchParams.get("cu")).toBe("INR");
    expect(parsed.searchParams.get("tr")).toBe("INV/26-27/00042");
  });

  it("rejects invalid VPA or negative amounts", () => {
    expect(() =>
      buildUpiPayUri({ vpa: "bad-vpa", payeeName: "Store", amountPaise: 100n }),
    ).toThrow();
    expect(() =>
      buildUpiPayUri({ vpa: "store@upi", payeeName: "Store", amountPaise: -1n }),
    ).toThrow();
  });
});
