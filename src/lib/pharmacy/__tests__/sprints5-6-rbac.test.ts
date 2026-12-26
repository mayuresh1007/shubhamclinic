import { describe, expect, it } from "vitest";
import { hasPermission } from "@/lib/auth/rbac";
import { computeDailyClosingSummary } from "@/lib/pharmacy/daily-closing";
import { buildCsvDocument, escapeCsvCell } from "@/lib/pharmacy/csv-export";
import {
  buildStorageKey,
  sanitizeOriginalFilename,
} from "@/lib/storage/document-storage";

describe("Sprints 5 & 6 RBAC and Compliance Hygiene", () => {
  it("enforces pos:return strictly for OWNER and PHARMACIST", () => {
    expect(hasPermission("OWNER", "pos:return")).toBe(true);
    expect(hasPermission("PHARMACIST", "pos:return")).toBe(true);
    expect(hasPermission("DOCTOR", "pos:return")).toBe(false);
    expect(hasPermission("RECEPTIONIST", "pos:return")).toBe(false);
    expect(hasPermission("INVENTORY_MANAGER", "pos:return")).toBe(false);
    expect(hasPermission("ACCOUNTANT", "pos:return")).toBe(false);
  });

  it("allows h1_register:read for pharmacy/audit roles and blocks RECEPTIONIST", () => {
    expect(hasPermission("OWNER", "h1_register:read")).toBe(true);
    expect(hasPermission("PHARMACIST", "h1_register:read")).toBe(true);
    expect(hasPermission("DOCTOR", "h1_register:read")).toBe(true);
    expect(hasPermission("INVENTORY_MANAGER", "h1_register:read")).toBe(true);
    expect(hasPermission("ACCOUNTANT", "h1_register:read")).toBe(true);
    expect(hasPermission("RECEPTIONIST", "h1_register:read")).toBe(false);
  });

  it("restricts purchase_rates:read (COGS / Gross Profit / Net Profit) strictly to OWNER", () => {
    expect(hasPermission("OWNER", "purchase_rates:read")).toBe(true);
    expect(hasPermission("PHARMACIST", "purchase_rates:read")).toBe(false);
    expect(hasPermission("ACCOUNTANT", "purchase_rates:read")).toBe(false);
    expect(hasPermission("INVENTORY_MANAGER", "purchase_rates:read")).toBe(false);
    expect(hasPermission("DOCTOR", "purchase_rates:read")).toBe(false);
    expect(hasPermission("RECEPTIONIST", "purchase_rates:read")).toBe(false);

    const summaryNonOwner = computeDailyClosingSummary({
      invoices: [
        {
          invoiceType: "SALE",
          grandTotal: "500.00",
          cashAmount: "500.00",
          upiAmount: "0.00",
          cardAmount: "0.00",
          creditAmount: "0.00",
          items: [{ qtyUnits: 10, snapshotLandedUnitCost: "30.00" }],
        },
      ],
      expensesPaise: 5000n,
      includeProfit: false,
    });
    expect(summaryNonOwner.cogsTotal).toBeUndefined();
    expect(summaryNonOwner.grossProfit).toBeUndefined();
    expect(summaryNonOwner.netProfit).toBeUndefined();
    expect(summaryNonOwner.expectedCash).toBe("500.00");

    const summaryOwner = computeDailyClosingSummary({
      invoices: [
        {
          invoiceType: "SALE",
          grandTotal: "500.00",
          cashAmount: "500.00",
          upiAmount: "0.00",
          cardAmount: "0.00",
          creditAmount: "0.00",
          items: [{ qtyUnits: 10, snapshotLandedUnitCost: "30.00" }],
        },
      ],
      expensesPaise: 5000n,
      includeProfit: true,
    });
    expect(summaryOwner.cogsTotal).toBe("300.00");
    expect(summaryOwner.grossProfit).toBe("200.00");
    expect(summaryOwner.netProfit).toBe("150.00");
  });

  it("prevents CSV formula injection and preserves UTF-8 BOM", () => {
    expect(escapeCsvCell("=CMD|' /C calc'!A0")).toBe("'=CMD|' /C calc'!A0");
    expect(escapeCsvCell("+SUM(A1:A2)")).toBe("'+SUM(A1:A2)");
    expect(escapeCsvCell("-100")).toBe("'-100");
    expect(escapeCsvCell("@evil")).toBe("'@evil");
    expect(escapeCsvCell('Patient "A", Pune')).toBe('"Patient ""A"", Pune"');

    const doc = buildCsvDocument(["Name", "Note"], [["Aarav", "=1+1"]]);
    expect(doc.startsWith("\uFEFF")).toBe(true);
    expect(doc).toContain("'=1+1");
  });

  it("sanitizes uploaded filenames and builds tenant-scoped storage keys", () => {
    expect(sanitizeOriginalFilename("../../etc/passwd")).toBe("passwd");
    expect(sanitizeOriginalFilename("rx scan (final)!.jpg")).toBe("rx_scan__final__.jpg");
    const key = buildStorageKey("tenant_demo/../../bad", "RX_X", "application/pdf");
    expect(key.endsWith(".pdf")).toBe(true);
    expect(key).not.toContain("..");
    expect(key.startsWith("tenant_demobad/rx_x/")).toBe(true);
  });
});
