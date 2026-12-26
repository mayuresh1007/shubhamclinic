import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, maskPhone, withPermission } from "@/lib/auth/api-guard";
import { tenantSettingsUpdateSchema } from "@/lib/validation/admin";

function serializeTenant(tenant: {
  id: string;
  name: string;
  legalName: string;
  gstin: string;
  stateCode: string;
  drugLicense20: string;
  drugLicense20B: string;
  drugLicense21: string;
  drugLicense21B: string;
  address: string;
  city: string;
  pincode: string;
  phone: string;
  email: string | null;
  currentFiscalYear: string;
  invoicePrefix: string;
  opdPrefix: string;
  debitNotePrefix: string;
  creditNotePrefix: string;
  poPrefix: string;
  setupCompletedAt: Date | null;
  upiVpa: string | null;
  upiPayeeName: string | null;
  defaultPrintFormat: string;
  defaultOpdFee: Prisma.Decimal;
  lowMarginThresholdPct: Prisma.Decimal;
  rateHikeAlertPct: Prisma.Decimal;
  nearExpiryAlertDays: number;
  updatedAt: Date;
}) {
  return {
    id: tenant.id,
    name: tenant.name,
    legalName: tenant.legalName,
    gstin: tenant.gstin,
    stateCode: tenant.stateCode,
    drugLicense20: tenant.drugLicense20,
    drugLicense20B: tenant.drugLicense20B,
    drugLicense21: tenant.drugLicense21,
    drugLicense21B: tenant.drugLicense21B,
    address: tenant.address,
    city: tenant.city,
    pincode: tenant.pincode,
    phone: tenant.phone,
    email: tenant.email,
    currentFiscalYear: tenant.currentFiscalYear,
    invoicePrefix: tenant.invoicePrefix,
    opdPrefix: tenant.opdPrefix,
    debitNotePrefix: tenant.debitNotePrefix,
    creditNotePrefix: tenant.creditNotePrefix,
    poPrefix: tenant.poPrefix,
    setupCompletedAt: tenant.setupCompletedAt?.toISOString() ?? null,
    upiVpa: tenant.upiVpa,
    upiPayeeName: tenant.upiPayeeName,
    defaultPrintFormat: tenant.defaultPrintFormat,
    defaultOpdFee: tenant.defaultOpdFee.toFixed(2),
    lowMarginThresholdPct: Number(tenant.lowMarginThresholdPct.toString()),
    rateHikeAlertPct: Number(tenant.rateHikeAlertPct.toString()),
    nearExpiryAlertDays: tenant.nearExpiryAlertDays,
    updatedAt: tenant.updatedAt.toISOString(),
  };
}

export const GET = withPermission("tenant:manage", async ({ session }) => {
  const [tenant, globalCatalogCount, medicineCount, distributorCount] = await Promise.all([
    prisma.tenant.findUnique({ where: { id: session.tenantId } }),
    prisma.globalMedicineCatalog.count(),
    prisma.medicine.count({ where: { tenantId: session.tenantId, isActive: true } }),
    prisma.distributor.count({ where: { tenantId: session.tenantId, isActive: true } }),
  ]);

  if (!tenant) {
    throw new DomainError("Store profile not found.", 404);
  }

  return NextResponse.json({
    settings: serializeTenant(tenant),
    stats: {
      globalCatalogCount,
      medicineCount,
      distributorCount,
    },
  });
});

export const PATCH = withPermission("tenant:manage", async ({ session }, request: Request) => {
  const body = await request.json();
  const input = tenantSettingsUpdateSchema.parse(body);

  const updated = await prisma.$transaction(async (tx) => {
    const existing = await tx.tenant.findUnique({ where: { id: session.tenantId } });
    if (!existing) {
      throw new DomainError("Store profile not found.", 404);
    }

    const nextSetupCompletedAt = input.markSetupCompleted
      ? (existing.setupCompletedAt ?? new Date())
      : existing.setupCompletedAt;

    const saved = await tx.tenant.update({
      where: { id: session.tenantId },
      data: {
        name: input.name,
        legalName: input.legalName,
        gstin: input.gstin,
        stateCode: input.stateCode,
        drugLicense20: input.drugLicense20,
        drugLicense20B: input.drugLicense20B,
        drugLicense21: input.drugLicense21,
        drugLicense21B: input.drugLicense21B,
        address: input.address,
        city: input.city,
        pincode: input.pincode,
        phone: input.phone,
        email: input.email,
        invoicePrefix: input.invoicePrefix,
        opdPrefix: input.opdPrefix,
        debitNotePrefix: input.debitNotePrefix,
        creditNotePrefix: input.creditNotePrefix,
        poPrefix: input.poPrefix,
        defaultPrintFormat: input.defaultPrintFormat,
        defaultOpdFee: new Prisma.Decimal(input.defaultOpdFee),
        upiVpa: input.upiVpa,
        upiPayeeName: input.upiPayeeName,
        lowMarginThresholdPct: new Prisma.Decimal(input.lowMarginThresholdPct.toFixed(2)),
        rateHikeAlertPct: new Prisma.Decimal(input.rateHikeAlertPct.toFixed(2)),
        nearExpiryAlertDays: input.nearExpiryAlertDays,
        setupCompletedAt: nextSetupCompletedAt,
      },
    });

    await tx.auditLog.create({
      data: {
        tenantId: session.tenantId,
        actorId: session.userId,
        actorRole: session.role,
        action: "TENANT_SETTINGS_UPDATED",
        entityType: "tenants",
        entityId: saved.id,
        beforeJson: {
          name: existing.name,
          gstin: existing.gstin,
          phoneMasked: maskPhone(existing.phone),
          invoicePrefix: existing.invoicePrefix,
          opdPrefix: existing.opdPrefix,
          defaultPrintFormat: existing.defaultPrintFormat,
        },
        afterJson: {
          name: saved.name,
          gstin: saved.gstin,
          phoneMasked: maskPhone(saved.phone),
          invoicePrefix: saved.invoicePrefix,
          opdPrefix: saved.opdPrefix,
          defaultPrintFormat: saved.defaultPrintFormat,
          defaultOpdFee: saved.defaultOpdFee.toFixed(2),
          hasUpiVpa: Boolean(saved.upiVpa),
          setupCompletedAt: saved.setupCompletedAt?.toISOString() ?? null,
        },
      },
    });

    return saved;
  });

  return NextResponse.json({ settings: serializeTenant(updated) });
});
