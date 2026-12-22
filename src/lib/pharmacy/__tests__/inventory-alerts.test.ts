import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import type { UserRole } from "@prisma/client";
import { middleware } from "@/middleware";
import {
  computeSellableUnits,
  evaluateInventoryAlerts,
  getMedicineStockStatus,
  type AlertBatchInput,
  type AlertMedicineInput,
} from "../inventory-alerts";

const mockGetVerifiedServerSession = vi.fn();
vi.mock("@/lib/auth/server-session", () => ({
  getVerifiedServerSession: () => mockGetVerifiedServerSession(),
}));

import { withAnyPermission } from "@/lib/auth/api-guard";

const TODAY = new Date("2026-12-22T00:00:00.000Z");

function makeMed(
  overrides: Partial<AlertMedicineInput> & { id: string; brandName: string },
): AlertMedicineInput {
  return {
    skuCode: "MED-001",
    genericName: "Paracetamol",
    packLabel: "Strip of 15",
    unitsPerStrip: 15,
    reorderLevelUnits: 30,
    batches: [],
    ...overrides,
  };
}

describe("Inventory low-stock & near-expiry alert engine", () => {
  it("excludes expired, inactive, and doctor-sample batches from sellable stock", () => {
    const batches: AlertBatchInput[] = [
      {
        id: "b-expired",
        batchNumber: "EXP-1",
        expiryDate: new Date("2026-12-22T00:00:00.000Z"), // expires today -> blocked!
        availableUnits: 100,
        isActive: true,
        isSample: false,
        rackLocation: "QUARANTINE",
      },
      {
        id: "b-sample",
        batchNumber: "SMP-1",
        expiryDate: new Date("2027-08-01T00:00:00.000Z"),
        availableUnits: 50,
        isActive: true,
        isSample: true,
        rackLocation: "SAMPLES",
      },
      {
        id: "b-inactive",
        batchNumber: "INACT-1",
        expiryDate: new Date("2027-08-01T00:00:00.000Z"),
        availableUnits: 40,
        isActive: false,
        isSample: false,
        rackLocation: null,
      },
      {
        id: "b-valid",
        batchNumber: "VAL-1",
        expiryDate: new Date("2027-06-01T00:00:00.000Z"),
        availableUnits: 12,
        isActive: true,
        isSample: false,
        rackLocation: "A-01",
      },
    ];
    const sellable = computeSellableUnits(batches, TODAY);

    expect(sellable).toBe(12);
    expect(getMedicineStockStatus(sellable, 30)).toBe("LOW_STOCK");
    expect(getMedicineStockStatus(0, 30)).toBe("OUT_OF_STOCK");
    expect(getMedicineStockStatus(30, 30)).toBe("LOW_STOCK");
    expect(getMedicineStockStatus(31, 30)).toBe("OK");
  });

  it("classifies out-of-stock, low-stock, expired quarantine, and near-expiry batches accurately", () => {
    const meds: AlertMedicineInput[] = [
      makeMed({
        id: "m-dolo",
        skuCode: "MED-001",
        brandName: "Dolo 650",
        unitsPerStrip: 15,
        reorderLevelUnits: 150,
        batches: [
          {
            id: "b1",
            batchNumber: "EXP-OLD",
            expiryDate: new Date("2026-10-01T00:00:00.000Z"),
            availableUnits: 30, // expired batch must NOT prevent low stock alert!
            isActive: true,
            isSample: false,
            rackLocation: "Q-1",
          },
          {
            id: "b2",
            batchNumber: "B26-LOW",
            expiryDate: new Date("2027-02-15T00:00:00.000Z"), // 55 days away -> near expiry
            availableUnits: 20,
            isActive: true,
            isSample: false,
            rackLocation: "A-01",
          },
        ],
      }),
      makeMed({
        id: "m-azithral",
        skuCode: "MED-021",
        brandName: "Azithral 500",
        unitsPerStrip: 5,
        reorderLevelUnits: 25,
        batches: [
          {
            id: "b3",
            batchNumber: "SMP-AZI",
            expiryDate: new Date("2027-09-01T00:00:00.000Z"),
            availableUnits: 15, // sample only -> 0 sellable!
            isActive: true,
            isSample: true,
            rackLocation: "SAMPLES",
          },
        ],
      }),
      makeMed({
        id: "m-healthy",
        skuCode: "MED-002",
        brandName: "Crocin 500",
        unitsPerStrip: 20,
        reorderLevelUnits: 40,
        batches: [
          {
            id: "b4",
            batchNumber: "B28-OK",
            expiryDate: new Date("2028-01-01T00:00:00.000Z"),
            availableUnits: 200,
            isActive: true,
            isSample: false,
            rackLocation: "A-02",
          },
        ],
      }),
    ];

    const report = evaluateInventoryAlerts(meds, { today: TODAY, nearExpiryDays: 90 });

    expect(report.lowStockItems).toHaveLength(2);
    // Out of stock comes first
    expect(report.lowStockItems[0]?.brandName).toBe("Azithral 500");
    expect(report.lowStockItems[0]?.status).toBe("OUT_OF_STOCK");
    expect(report.lowStockItems[0]?.sellableUnits).toBe(0);

    // Dolo has 20 sellable <= 150 reorder -> LOW_STOCK despite 30 expired units
    expect(report.lowStockItems[1]?.brandName).toBe("Dolo 650");
    expect(report.lowStockItems[1]?.status).toBe("LOW_STOCK");
    expect(report.lowStockItems[1]?.sellableUnits).toBe(20);
    expect(report.lowStockItems[1]?.suggestedRestockStrips).toBeGreaterThanOrEqual(9);

    expect(report.expiredBatches).toHaveLength(1);
    expect(report.expiredBatches[0]?.batchNumber).toBe("EXP-OLD");

    expect(report.nearExpiryBatches).toHaveLength(1);
    expect(report.nearExpiryBatches[0]?.batchNumber).toBe("B26-LOW");
    expect(report.nearExpiryBatches[0]?.daysRemaining).toBe(55);

    expect(report.summary).toEqual({
      outOfStockCount: 1,
      lowStockCount: 1,
      expiredBatchCount: 1,
      nearExpiryBatchCount: 1,
      totalAlertCount: 4,
    });
  });

  it("enforces RBAC & tenant isolation on pharmacy alerts API", async () => {
    process.env.SESSION_SECRET = "unit-test-hmac-secret-with-more-than-32-chars!!";
    mockGetVerifiedServerSession.mockReset();

    const makeSession = (role: UserRole, tenantId = "tenant_a") => ({
      userId: `u_${role.toLowerCase()}`,
      tenantId,
      role,
      fullName: `User ${role}`,
      email: `${role.toLowerCase()}@example.com`,
      doctorQualification: null,
      medicalCouncilRegNo: null,
      tokenVersion: 0,
      iat: 1,
      exp: 9999999999,
    });

    const alertsHandler = withAnyPermission(
      ["pos:bill", "inventory:grn", "inventory:adjust", "reports:gst"],
      async ({ tenantScope }) => NextResponse.json({ scoped: tenantScope({ tenantId: "evil" }) }),
    );

    mockGetVerifiedServerSession.mockResolvedValue(null);
    expect((await alertsHandler()).status).toBe(401);

    for (const denied of ["DOCTOR", "RECEPTIONIST"] as const) {
      mockGetVerifiedServerSession.mockResolvedValue(makeSession(denied));
      expect((await alertsHandler()).status).toBe(403);
    }

    for (const allowed of ["OWNER", "INVENTORY_MANAGER", "PHARMACIST", "ACCOUNTANT"] as const) {
      mockGetVerifiedServerSession.mockResolvedValue(makeSession(allowed, "tenant_verified"));
      const res = await alertsHandler();
      expect(res.status).toBe(200);
      const body = (await res.json()) as { scoped: { tenantId: string } };
      expect(body.scoped.tenantId).toBe("tenant_verified");
    }

    // Verify Next.js middleware also protects /pharmacy/alerts & /api/pharmacy/alerts
    const unauthPage = await middleware(new NextRequest("http://localhost:3000/pharmacy/alerts"));
    expect(unauthPage.status).toBe(307);
    const unauthApi = await middleware(new NextRequest("http://localhost:3000/api/pharmacy/alerts"));
    expect(unauthApi.status).toBe(401);
  });
});
