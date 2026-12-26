import { describe, expect, it } from "vitest";
import { normalizeSaltKey } from "@/lib/domain/salt-normalizer";

describe("normalizeSaltKey", () => {
  it("matches identical salts across brand pharmacopoeia suffixes and spacing", () => {
    expect(normalizeSaltKey("Paracetamol IP 650 mg")).toBe(
      normalizeSaltKey("Paracetamol 650mg"),
    );
    expect(normalizeSaltKey("Pantoprazole Sodium IP 40 mg")).toBe(
      normalizeSaltKey("Pantoprazole 40mg"),
    );
  });

  it("is order-independent for fixed-dose combinations", () => {
    expect(normalizeSaltKey("Amoxycillin 500 mg + Clavulanic Acid 125 mg")).toBe(
      normalizeSaltKey("Clavulanic Acid 125mg + Amoxycillin 500mg"),
    );
  });

  it("differentiates different strengths so substitutes are clinically safe", () => {
    expect(normalizeSaltKey("Paracetamol IP 650 mg")).not.toBe(
      normalizeSaltKey("Paracetamol IP 500 mg"),
    );
  });
});
