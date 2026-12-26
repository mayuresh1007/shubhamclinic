import { Prisma, type UserRole } from "@prisma/client";
import { prisma } from "../src/lib/db";
import { hashPassword } from "../src/lib/auth/password";
import {
  calculateGrnScheme,
  calculateGstInclusiveLine,
  calculateInvoiceTotals,
  computeUnitMrpPaise,
  paiseToRupees,
  rupeesToPaise,
} from "../src/lib/domain/billing-math";
import { formatSequentialDocNumber } from "../src/lib/domain/invoice-number";
import { normalizeSaltKey } from "../src/lib/domain/salt-normalizer";
import { getMedicalStoreDisplayName } from "../src/lib/domain/tenant-display";
import { GLOBAL_MEDICINE_CATALOG_SEED } from "./seed-data/global-catalog";
import { DEMO_TENANT_SEED, SEED_MEDICINES } from "./seed-data/medicines";

function addMonthsUtc(base: Date, months: number): Date {
  return new Date(
    Date.UTC(base.getUTCFullYear(), base.getUTCMonth() + months, 28),
  );
}

function dec(paise: bigint): Prisma.Decimal {
  return new Prisma.Decimal(paiseToRupees(paise));
}

async function main() {
  const demoPassword = process.env.SEED_DEMO_PASSWORD || "ChangeMe@2026!";
  const passwordHash = hashPassword(demoPassword);
  const now = new Date();
  const fiscalYear = DEMO_TENANT_SEED.currentFiscalYear;

  console.log(`Seeding tenant: ${DEMO_TENANT_SEED.name}...`);

  // 1. Tenant
  const tenant = await prisma.tenant.upsert({
    where: { gstin: DEMO_TENANT_SEED.gstin },
    update: {
      name: DEMO_TENANT_SEED.name,
      legalName: DEMO_TENANT_SEED.legalName,
      stateCode: DEMO_TENANT_SEED.stateCode,
      drugLicense20: DEMO_TENANT_SEED.drugLicense20,
      drugLicense20B: DEMO_TENANT_SEED.drugLicense20B,
      drugLicense21: DEMO_TENANT_SEED.drugLicense21,
      drugLicense21B: DEMO_TENANT_SEED.drugLicense21B,
      address: DEMO_TENANT_SEED.address,
      city: DEMO_TENANT_SEED.city,
      pincode: DEMO_TENANT_SEED.pincode,
      phone: DEMO_TENANT_SEED.phone,
      email: DEMO_TENANT_SEED.email,
    },
    create: {
      id: DEMO_TENANT_SEED.id,
      name: DEMO_TENANT_SEED.name,
      legalName: DEMO_TENANT_SEED.legalName,
      gstin: DEMO_TENANT_SEED.gstin,
      stateCode: DEMO_TENANT_SEED.stateCode,
      drugLicense20: DEMO_TENANT_SEED.drugLicense20,
      drugLicense20B: DEMO_TENANT_SEED.drugLicense20B,
      drugLicense21: DEMO_TENANT_SEED.drugLicense21,
      drugLicense21B: DEMO_TENANT_SEED.drugLicense21B,
      address: DEMO_TENANT_SEED.address,
      city: DEMO_TENANT_SEED.city,
      pincode: DEMO_TENANT_SEED.pincode,
      phone: DEMO_TENANT_SEED.phone,
      email: DEMO_TENANT_SEED.email,
      currentFiscalYear: fiscalYear,
      invoicePrefix: DEMO_TENANT_SEED.invoicePrefix,
      opdPrefix: DEMO_TENANT_SEED.opdPrefix,
      lastInvoiceSeq: 1,
      lastOpdSeq: 1,
    },
  });

  // 2. RBAC Users (including default Owner Mayuresh & Doctor Dr. Shubham)
  const userSpecs: Array<{
    email: string;
    fullName: string;
    role: UserRole;
    phone: string;
    password?: string;
    doctorQualification?: string;
    medicalCouncilRegNo?: string;
  }> = [
    {
      email: "owner@aarogyacare.example",
      fullName: "Rajesh Kulkarni",
      role: "OWNER",
      phone: "9820010001",
    },
    {
      email: "mayuresh@shivalay.in",
      fullName: "Mayuresh",
      role: "OWNER",
      phone: "8999517710",
      password: "shivalay@123",
    },
    {
      email: "doctor@aarogyacare.example",
      fullName: "Dr. Ananya Deshmukh",
      role: "DOCTOR",
      phone: "9820010002",
      doctorQualification: "MBBS, MD (General Medicine)",
      medicalCouncilRegNo: "MMC-2016-045812",
    },
    {
      email: "shubham@shivalay.in",
      fullName: "Dr. Shubham Kumbhar",
      role: "DOCTOR",
      phone: "8867420516",
      password: "shivalay@123",
      doctorQualification: "BAMS",
      medicalCouncilRegNo: "8867420516",
    },
    {
      email: "reception@aarogyacare.example",
      fullName: "Sneha Joshi",
      role: "RECEPTIONIST",
      phone: "9820010003",
    },
    {
      email: "pharmacist@aarogyacare.example",
      fullName: "Vikram Patil",
      role: "PHARMACIST",
      phone: "9820010004",
    },
    {
      email: "inventory@aarogyacare.example",
      fullName: "Mahesh Shinde",
      role: "INVENTORY_MANAGER",
      phone: "9820010005",
    },
    {
      email: "accountant@aarogyacare.example",
      fullName: "Priya Nair",
      role: "ACCOUNTANT",
      phone: "9820010006",
    },
  ];

  const usersByRole = {} as Record<
    UserRole,
    {
      id: string;
      fullName: string;
      doctorQualification: string | null;
      medicalCouncilRegNo: string | null;
    }
  >;

  for (const spec of userSpecs) {
    const specPasswordHash = spec.password
      ? hashPassword(spec.password)
      : passwordHash;
    const user = await prisma.user.upsert({
      where: { tenantId_email: { tenantId: tenant.id, email: spec.email } },
      update: {
        fullName: spec.fullName,
        role: spec.role,
        phone: spec.phone,
        ...(spec.password ? { passwordHash: specPasswordHash } : {}),
        doctorQualification: spec.doctorQualification ?? null,
        medicalCouncilRegNo: spec.medicalCouncilRegNo ?? null,
        isActive: true,
      },
      create: {
        tenantId: tenant.id,
        email: spec.email,
        passwordHash: specPasswordHash,
        fullName: spec.fullName,
        role: spec.role,
        phone: spec.phone,
        doctorQualification: spec.doctorQualification ?? null,
        medicalCouncilRegNo: spec.medicalCouncilRegNo ?? null,
      },
    });
    usersByRole[spec.role] = user;
  }

  // 3. 2 Distributors (intra-state MH + inter-state GJ)
  const mhDistributor = await prisma.distributor.upsert({
    where: {
      tenantId_gstin: { tenantId: tenant.id, gstin: "27AABCM5678K1Z2" },
    },
    update: {},
    create: {
      tenantId: tenant.id,
      name: "MedLine Pharma Distributors",
      gstin: "27AABCM5678K1Z2",
      stateCode: "27",
      drugLicenseNo: "MH-MUM-20B-2022-08811",
      phone: "9820099001",
      email: "orders@medlinepharma.example",
      address: "Plot 12, Lower Parel Pharma Hub, Mumbai 400013",
    },
  });

  await prisma.distributor.upsert({
    where: {
      tenantId_gstin: { tenantId: tenant.id, gstin: "24AABCG9012M1Z9" },
    },
    update: {},
    create: {
      tenantId: tenant.id,
      name: "Gujarat Healthcare Logistics",
      gstin: "24AABCG9012M1Z9",
      stateCode: "24",
      drugLicenseNo: "GJ-AMD-20B-2021-04422",
      phone: "9825099002",
      email: "billing@gjhealth.example",
      address: "GIDC Industrial Estate, Vatva, Ahmedabad 382445",
    },
  });

  // 3b. Global Indian Medicine Reference Catalog (no tenantId)
  console.log(
    `Seeding ${GLOBAL_MEDICINE_CATALOG_SEED.length} global Indian catalog medicines...`,
  );
  const globalCatalogByCode = new Map<
    string,
    { id: string; isChronic: boolean; defaultRefillDays: number | null }
  >();
  for (const item of GLOBAL_MEDICINE_CATALOG_SEED) {
    const row = await prisma.globalMedicineCatalog.upsert({
      where: { catalogCode: item.catalogCode },
      update: {
        brandName: item.brandName,
        genericName: item.genericName,
        normalizedSaltKey: item.normalizedSaltKey,
        manufacturer: item.manufacturer,
        composition: item.composition,
        hsnCode: item.hsnCode,
        gstRate: new Prisma.Decimal(String(item.gstRate)),
        scheduleType: item.scheduleType,
        dosageForm: item.dosageForm,
        packLabel: item.packLabel,
        unitsPerStrip: item.unitsPerStrip,
        barcode: item.barcode ?? null,
        isChronic: item.isChronic,
        defaultRefillDays: item.defaultRefillDays ?? null,
      },
      create: {
        catalogCode: item.catalogCode,
        brandName: item.brandName,
        genericName: item.genericName,
        normalizedSaltKey: item.normalizedSaltKey,
        manufacturer: item.manufacturer,
        composition: item.composition,
        hsnCode: item.hsnCode,
        gstRate: new Prisma.Decimal(String(item.gstRate)),
        scheduleType: item.scheduleType,
        dosageForm: item.dosageForm,
        packLabel: item.packLabel,
        unitsPerStrip: item.unitsPerStrip,
        barcode: item.barcode ?? null,
        isChronic: item.isChronic,
        defaultRefillDays: item.defaultRefillDays ?? null,
      },
      select: { id: true, isChronic: true, defaultRefillDays: true },
    });
    globalCatalogByCode.set(item.catalogCode, row);
  }

  // 4. 50 Realistic Indian Medicines + FEFO Batches
  console.log(
    `Seeding ${SEED_MEDICINES.length} Indian medicines and batches...`,
  );

  const seededMedMap = new Map<
    string,
    {
      id: string;
      brandName: string;
      hsnCode: string;
      unitsPerStrip: number;
      gstRate: number;
    }
  >();
  const seededBatchMap = new Map<
    string,
    {
      id: string;
      batchNumber: string;
      expiryDate: Date;
      mrpPerStrip: Prisma.Decimal;
      unitMrp: Prisma.Decimal;
    }
  >();

  for (let medIdx = 0; medIdx < SEED_MEDICINES.length; medIdx += 1) {
    const med = SEED_MEDICINES[medIdx]!;
    const catalogCode = `IN-CAT-${String(medIdx + 1).padStart(3, "0")}`;
    const globalRef = globalCatalogByCode.get(catalogCode);
    const saltKey = normalizeSaltKey(med.composition, med.genericName);

    const medicine = await prisma.medicine.upsert({
      where: {
        tenantId_skuCode: { tenantId: tenant.id, skuCode: med.skuCode },
      },
      update: {
        barcode: med.barcode,
        brandName: med.brandName,
        genericName: med.genericName,
        manufacturer: med.manufacturer,
        composition: med.composition,
        normalizedSaltKey: saltKey,
        hsnCode: med.hsnCode,
        gstRate: new Prisma.Decimal(String(med.gstRate)),
        scheduleType: med.scheduleType,
        dosageForm: med.dosageForm,
        packLabel: med.packLabel,
        unitsPerStrip: med.unitsPerStrip,
        reorderLevelUnits: med.reorderLevelUnits,
        defaultRackLocation: med.rackLocation,
        isChronic: globalRef?.isChronic ?? false,
        defaultRefillDays: globalRef?.defaultRefillDays ?? null,
        globalCatalogId: globalRef?.id ?? null,
      },
      create: {
        tenantId: tenant.id,
        skuCode: med.skuCode,
        barcode: med.barcode,
        brandName: med.brandName,
        genericName: med.genericName,
        manufacturer: med.manufacturer,
        composition: med.composition,
        normalizedSaltKey: saltKey,
        hsnCode: med.hsnCode,
        gstRate: new Prisma.Decimal(String(med.gstRate)),
        scheduleType: med.scheduleType,
        dosageForm: med.dosageForm,
        packLabel: med.packLabel,
        unitsPerStrip: med.unitsPerStrip,
        reorderLevelUnits: med.reorderLevelUnits,
        defaultRackLocation: med.rackLocation,
        isChronic: globalRef?.isChronic ?? false,
        defaultRefillDays: globalRef?.defaultRefillDays ?? null,
        globalCatalogId: globalRef?.id ?? null,
      },
    });

    seededMedMap.set(med.skuCode, {
      id: medicine.id,
      brandName: medicine.brandName,
      hsnCode: medicine.hsnCode,
      unitsPerStrip: medicine.unitsPerStrip,
      gstRate: med.gstRate,
    });

    const mrpStripPaise = rupeesToPaise(med.mrpPerStrip);
    const unitMrpPaise = computeUnitMrpPaise(mrpStripPaise, med.unitsPerStrip);
    const purchaseStripPaise = rupeesToPaise(med.purchaseRatePerStrip);
    const landedUnitPaise = computeUnitMrpPaise(
      purchaseStripPaise,
      med.unitsPerStrip,
    );
    const totalUnits = med.initialStrips * med.unitsPerStrip;

    const primaryBatchNumber = `B26-${med.skuCode.replace("MED-", "")}A`;
    const primaryExpiry = addMonthsUtc(now, med.expiryMonthsFromNow);

    const primaryBatch = await prisma.inventoryBatch.upsert({
      where: {
        tenantId_medicineId_batchNumber: {
          tenantId: tenant.id,
          medicineId: medicine.id,
          batchNumber: primaryBatchNumber,
        },
      },
      update: {},
      create: {
        tenantId: tenant.id,
        medicineId: medicine.id,
        batchNumber: primaryBatchNumber,
        expiryDate: primaryExpiry,
        mrpPerStrip: dec(mrpStripPaise),
        unitMrp: dec(unitMrpPaise),
        purchaseRatePerStrip: dec(purchaseStripPaise),
        landedUnitCost: dec(landedUnitPaise),
        initialUnits: totalUnits,
        availableUnits: totalUnits,
        isSample: false,
        rackLocation: med.rackLocation,
      },
    });

    seededBatchMap.set(med.skuCode, {
      id: primaryBatch.id,
      batchNumber: primaryBatch.batchNumber,
      expiryDate: primaryBatch.expiryDate,
      mrpPerStrip: primaryBatch.mrpPerStrip,
      unitMrp: primaryBatch.unitMrp,
    });

    if (med.dualBatch) {
      const secondaryBatchNumber = `B26-${med.skuCode.replace("MED-", "")}B`;
      const secondaryExpiry = addMonthsUtc(now, med.expiryMonthsFromNow + 10);
      await prisma.inventoryBatch.upsert({
        where: {
          tenantId_medicineId_batchNumber: {
            tenantId: tenant.id,
            medicineId: medicine.id,
            batchNumber: secondaryBatchNumber,
          },
        },
        update: {},
        create: {
          tenantId: tenant.id,
          medicineId: medicine.id,
          batchNumber: secondaryBatchNumber,
          expiryDate: secondaryExpiry,
          mrpPerStrip: dec(mrpStripPaise),
          unitMrp: dec(unitMrpPaise),
          purchaseRatePerStrip: dec(purchaseStripPaise),
          landedUnitCost: dec(landedUnitPaise),
          initialUnits: totalUnits,
          availableUnits: totalUnits,
          isSample: false,
          rackLocation: med.rackLocation,
        },
      });
    }
  }

  // Expired batch on Dolo 650 (verifies hard block on expired stock)
  const dolo = seededMedMap.get("MED-001")!;
  await prisma.inventoryBatch.upsert({
    where: {
      tenantId_medicineId_batchNumber: {
        tenantId: tenant.id,
        medicineId: dolo.id,
        batchNumber: "EXP-001-OLD",
      },
    },
    update: {},
    create: {
      tenantId: tenant.id,
      medicineId: dolo.id,
      batchNumber: "EXP-001-OLD",
      expiryDate: addMonthsUtc(now, -2),
      mrpPerStrip: new Prisma.Decimal("30.00"),
      unitMrp: new Prisma.Decimal("2.00"),
      purchaseRatePerStrip: new Prisma.Decimal("21.00"),
      landedUnitCost: new Prisma.Decimal("1.40"),
      initialUnits: 30,
      availableUnits: 30,
      isSample: false,
      rackLocation: "QUARANTINE",
    },
  });

  // Doctor sample batch on Pan 40 (verifies exclusion from ITC GSTR-2B)
  const pan40 = seededMedMap.get("MED-019")!;
  await prisma.inventoryBatch.upsert({
    where: {
      tenantId_medicineId_batchNumber: {
        tenantId: tenant.id,
        medicineId: pan40.id,
        batchNumber: "SMP-PAN40-01",
      },
    },
    update: {},
    create: {
      tenantId: tenant.id,
      medicineId: pan40.id,
      batchNumber: "SMP-PAN40-01",
      expiryDate: addMonthsUtc(now, 10),
      mrpPerStrip: new Prisma.Decimal("0.00"),
      unitMrp: new Prisma.Decimal("0.00"),
      purchaseRatePerStrip: new Prisma.Decimal("0.00"),
      landedUnitCost: new Prisma.Decimal("0.00"),
      initialUnits: 30,
      availableUnits: 30,
      isSample: true,
      rackLocation: "DOCTOR-SAMPLES",
    },
  });

  // 5. Sample GRN with 10 + 1 Free Scheme on Dolo 650
  const doloBatch = seededBatchMap.get("MED-001")!;
  const grnScheme = calculateGrnScheme({
    paidUnits: 150, // 10 strips of 15
    freeUnits: 15, // 1 free strip of 15
    totalInvoiceCostPaise: rupeesToPaise("240.00"),
    isSample: false,
  });
  const grnGstPaise = 1200n; // 5% of ₹240.00 = ₹12.00 -> CGST ₹6.00 + SGST ₹6.00
  const grnTotalPaise = 24000n + grnGstPaise;

  const grn = await prisma.purchaseInvoice.upsert({
    where: {
      tenantId_grnNumber: {
        tenantId: tenant.id,
        grnNumber: `GRN/${fiscalYear}/00001`,
      },
    },
    update: {},
    create: {
      tenantId: tenant.id,
      grnNumber: `GRN/${fiscalYear}/00001`,
      distributorId: mhDistributor.id,
      supplierInvoiceNo: "ML/26-27/1042",
      invoiceDate: now,
      isInterState: false,
      subtotal: dec(24000n),
      taxableValue: dec(24000n),
      cgstAmount: dec(grnGstPaise / 2n),
      sgstAmount: dec(grnGstPaise / 2n),
      igstAmount: dec(0n),
      roundOff: dec(0n),
      grandTotal: dec(grnTotalPaise),
      paymentStatus: "PAID",
      notes: "Demo 10+1 free scheme GRN for Dolo 650",
      createdById: usersByRole.INVENTORY_MANAGER.id,
      items: {
        create: {
          tenantId: tenant.id,
          medicineId: dolo.id,
          batchId: doloBatch.id,
          paidUnits: 150,
          freeUnits: 15,
          isSample: false,
          totalInvoiceCost: dec(24000n),
          landedUnitCost: dec(grnScheme.landedUnitCostPaise),
          mrpPerStrip: doloBatch.mrpPerStrip,
          gstRate: new Prisma.Decimal("5.00"),
          taxableValue: dec(24000n),
          cgstAmount: dec(grnGstPaise / 2n),
          sgstAmount: dec(grnGstPaise / 2n),
          igstAmount: dec(0n),
          lineTotal: dec(grnTotalPaise),
        },
      },
    },
  });

  // 6. Demo Patients with DPDP consent, allergies, chronic conditions & family profile
  const patient1 = await prisma.patient.upsert({
    where: { tenantId_uhid: { tenantId: tenant.id, uhid: "UHID-0001" } },
    update: {
      relationLabel: "Self",
      allergies: ["Sulfa Drugs"],
      chronicConditions: ["Type 2 Diabetes"],
    },
    create: {
      tenantId: tenant.id,
      uhid: "UHID-0001",
      fullName: "Aarav Mehta",
      age: 34,
      gender: "MALE",
      phone: "9820111222",
      address: "Flat 402, Sea Breeze CHS, Shivaji Park, Mumbai 400028",
      relationLabel: "Self",
      allergies: ["Sulfa Drugs"],
      chronicConditions: ["Type 2 Diabetes"],
      consentGivenAt: now,
      consentVersion: "DPDP-v1",
    },
  });

  const patientFamily = await prisma.patient.upsert({
    where: { tenantId_uhid: { tenantId: tenant.id, uhid: "UHID-0003" } },
    update: {
      relationLabel: "Spouse",
      allergies: ["Penicillin"],
      chronicConditions: ["Hypothyroidism"],
    },
    create: {
      tenantId: tenant.id,
      uhid: "UHID-0003",
      fullName: "Kavya Mehta",
      age: 31,
      gender: "FEMALE",
      phone: "9820111222",
      address: "Flat 402, Sea Breeze CHS, Shivaji Park, Mumbai 400028",
      relationLabel: "Spouse",
      allergies: ["Penicillin"],
      chronicConditions: ["Hypothyroidism"],
      consentGivenAt: now,
      consentVersion: "DPDP-v1",
    },
  });

  const patient2 = await prisma.patient.upsert({
    where: { tenantId_uhid: { tenantId: tenant.id, uhid: "UHID-0002" } },
    update: {
      relationLabel: "Self",
      allergies: [],
      chronicConditions: ["Asthma"],
    },
    create: {
      tenantId: tenant.id,
      uhid: "UHID-0002",
      fullName: "Meera Iyer",
      age: 29,
      gender: "FEMALE",
      phone: "9820111333",
      address: "14B, Gokhale Road North, Dadar West, Mumbai 400028",
      relationLabel: "Self",
      allergies: [],
      chronicConditions: ["Asthma"],
      consentGivenAt: now,
      consentVersion: "DPDP-v1",
    },
  });

  // 7. OPD Consultations (GST-Exempt Entry 74) & Token Queue + Prescription
  const opdReceiptNo = formatSequentialDocNumber(
    tenant.opdPrefix,
    fiscalYear,
    1,
  );
  const opdReceiptNo2 = formatSequentialDocNumber(
    tenant.opdPrefix,
    fiscalYear,
    2,
  );
  const opdReceiptNo3 = formatSequentialDocNumber(
    tenant.opdPrefix,
    fiscalYear,
    3,
  );
  const doctor = usersByRole.DOCTOR;

  const consultation = await prisma.consultation.upsert({
    where: {
      tenantId_fiscalYear_receiptNumber: {
        tenantId: tenant.id,
        fiscalYear,
        receiptNumber: opdReceiptNo,
      },
    },
    update: {
      tokenNumber: 1,
      queueType: "WALK_IN",
      queueStatus: "COMPLETED",
      cashAmount: new Prisma.Decimal("0.00"),
      upiAmount: new Prisma.Decimal("500.00"),
      vitalsJson: {
        bpSystolic: 122,
        bpDiastolic: 78,
        pulseBpm: 84,
        tempF: 100.4,
        spo2: 98,
        weightKg: 72,
      },
    },
    create: {
      tenantId: tenant.id,
      receiptNumber: opdReceiptNo,
      fiscalYear,
      patientId: patient1.id,
      doctorId: doctor.id,
      tokenNumber: 1,
      queueType: "WALK_IN",
      queueStatus: "COMPLETED",
      chiefComplaint: "Fever with sore throat for 2 days",
      diagnosis: "Acute bacterial pharyngitis",
      vitalsJson: {
        bpSystolic: 122,
        bpDiastolic: 78,
        pulseBpm: 84,
        tempF: 100.4,
        spo2: 98,
        weightKg: 72,
      },
      consultationFee: new Prisma.Decimal("500.00"),
      cashAmount: new Prisma.Decimal("0.00"),
      upiAmount: new Prisma.Decimal("500.00"),
      paymentMode: "UPI",
      paymentStatus: "PAID",
      snapshotDoctorName: doctor.fullName,
      snapshotDoctorQualification: doctor.doctorQualification,
      snapshotDoctorRegNo: doctor.medicalCouncilRegNo,
      snapshotPatientName: patient1.fullName,
    },
  });

  await prisma.consultation.upsert({
    where: {
      tenantId_fiscalYear_receiptNumber: {
        tenantId: tenant.id,
        fiscalYear,
        receiptNumber: opdReceiptNo2,
      },
    },
    update: {},
    create: {
      tenantId: tenant.id,
      receiptNumber: opdReceiptNo2,
      fiscalYear,
      patientId: patientFamily.id,
      doctorId: doctor.id,
      tokenNumber: 2,
      queueType: "APPOINTMENT",
      queueStatus: "IN_CONSULTATION",
      chiefComplaint: "Hypothyroidism review & fatigue",
      vitalsJson: {
        bpSystolic: 118,
        bpDiastolic: 74,
        pulseBpm: 76,
        tempF: 98.4,
        spo2: 99,
        weightKg: 58,
      },
      consultationFee: new Prisma.Decimal("500.00"),
      cashAmount: new Prisma.Decimal("200.00"),
      upiAmount: new Prisma.Decimal("300.00"),
      paymentMode: "SPLIT",
      paymentStatus: "PAID",
      snapshotDoctorName: doctor.fullName,
      snapshotDoctorQualification: doctor.doctorQualification,
      snapshotDoctorRegNo: doctor.medicalCouncilRegNo,
      snapshotPatientName: patientFamily.fullName,
    },
  });

  await prisma.consultation.upsert({
    where: {
      tenantId_fiscalYear_receiptNumber: {
        tenantId: tenant.id,
        fiscalYear,
        receiptNumber: opdReceiptNo3,
      },
    },
    update: {},
    create: {
      tenantId: tenant.id,
      receiptNumber: opdReceiptNo3,
      fiscalYear,
      patientId: patient2.id,
      doctorId: doctor.id,
      tokenNumber: 3,
      queueType: "WALK_IN",
      queueStatus: "WAITING",
      chiefComplaint: "Dry cough and wheezing since yesterday",
      consultationFee: new Prisma.Decimal("500.00"),
      cashAmount: new Prisma.Decimal("500.00"),
      upiAmount: new Prisma.Decimal("0.00"),
      paymentMode: "CASH",
      paymentStatus: "PAID",
      snapshotDoctorName: doctor.fullName,
      snapshotDoctorQualification: doctor.doctorQualification,
      snapshotDoctorRegNo: doctor.medicalCouncilRegNo,
      snapshotPatientName: patient2.fullName,
    },
  });

  await prisma.tenant.update({
    where: { id: tenant.id },
    data: { lastOpdSeq: 3 },
  });

  const prescription = await prisma.prescription.upsert({
    where: {
      tenantId_prescriptionNumber: {
        tenantId: tenant.id,
        prescriptionNumber: `RX/${fiscalYear}/00001`,
      },
    },
    update: {
      pharmacyHandoffStatus: "DISPENSED",
      instructionLanguage: "EN",
      diagnosis: "Acute bacterial pharyngitis",
      vitalsJson: {
        bpSystolic: 122,
        bpDiastolic: 78,
        pulseBpm: 84,
        tempF: 100.4,
        spo2: 98,
        weightKg: 72,
      },
    },
    create: {
      tenantId: tenant.id,
      prescriptionNumber: `RX/${fiscalYear}/00001`,
      consultationId: consultation.id,
      patientId: patient1.id,
      doctorId: doctor.id,
      diagnosis: "Acute bacterial pharyngitis",
      vitalsJson: {
        bpSystolic: 122,
        bpDiastolic: 78,
        pulseBpm: 84,
        tempF: 100.4,
        spo2: 98,
        weightKg: 72,
      },
      instructionLanguage: "EN",
      status: "DISPENSED",
      pharmacyHandoffStatus: "DISPENSED",
      sentToPharmacyAt: now,
      notes: "Adequate hydration. Complete full antibiotic course.",
      itemsJson: [
        {
          skuCode: "MED-001",
          medicineName: "Dolo 650",
          genericName: "Paracetamol",
          pattern: "SOS",
          mealTiming: "AFTER_FOOD",
          durationDays: 3,
          qtyUnits: 6,
          instructionEn: "1 tab SOS (when needed) after food for 3 days",
          instructionMr: "गरज भासल्यास १ गोळी (SOS) — जेवणानंतर — 3 दिवस",
          instructionHi: "ज़रूरत पड़ने पर 1 गोली (SOS) — खाने के बाद — 3 दिन",
        },
        {
          skuCode: "MED-041",
          medicineName: "Taxim-O 200",
          genericName: "Cefixime",
          pattern: "1-0-1",
          mealTiming: "AFTER_FOOD",
          durationDays: 5,
          qtyUnits: 10,
          instructionEn: "1 tab Morning & Night (1-0-1) after food for 5 days",
          instructionMr: "सकाळी १ व रात्री १ गोळी (1-0-1) — जेवणानंतर — 5 दिवस",
          instructionHi: "सुबह 1 व रात को 1 गोली (1-0-1) — खाने के बाद — 5 दिन",
        },
      ],
    },
  });

  // 8. Finalized Pharmacy Sales Invoice (Rule 65 + loose tablets + Schedule H1)
  const invNo = formatSequentialDocNumber(tenant.invoicePrefix, fiscalYear, 1);
  const taxim = seededMedMap.get("MED-041")!;
  const taximBatch = seededBatchMap.get("MED-041")!;

  const doloUnitMrp = computeUnitMrpPaise(rupeesToPaise("33.75"), 15);
  const doloLine = calculateGstInclusiveLine({
    stripMrpPaise: rupeesToPaise("33.75"),
    unitsPerStrip: 15,
    qtyUnits: 6, // loose 6 tablets
    billedLineGrossPaise: doloUnitMrp * 6n,
    gstRatePercent: 5,
    isInterState: false,
  });

  const taximUnitMrp = computeUnitMrpPaise(rupeesToPaise("118.00"), 10);
  const taximLine = calculateGstInclusiveLine({
    stripMrpPaise: rupeesToPaise("118.00"),
    unitsPerStrip: 10,
    qtyUnits: 10, // full strip
    billedLineGrossPaise: taximUnitMrp * 10n,
    gstRatePercent: 5,
    isInterState: false,
  });

  const totals = calculateInvoiceTotals([doloLine, taximLine]);

  const existingInvoice = await prisma.salesInvoice.findUnique({
    where: {
      tenantId_fiscalYear_invoiceNumber: {
        tenantId: tenant.id,
        fiscalYear,
        invoiceNumber: invNo,
      },
    },
  });

  let invoiceId: string;
  if (!existingInvoice) {
    const createdInvoice = await prisma.salesInvoice.create({
      data: {
        tenantId: tenant.id,
        invoiceNumber: invNo,
        fiscalYear,
        invoiceType: "SALE",
        patientId: patient1.id,
        consultationId: consultation.id,
        prescriptionId: prescription.id,
        isInterState: false,
        paymentMode: "UPI",
        taxableValue: dec(totals.taxablePaise),
        discountAmount: dec(totals.discountPaise),
        cgstAmount: dec(totals.cgstPaise),
        sgstAmount: dec(totals.sgstPaise),
        igstAmount: dec(totals.igstPaise),
        roundOff: dec(totals.roundOffPaise),
        grandTotal: dec(totals.grandTotalPaise),
        snapshotStoreName: getMedicalStoreDisplayName(tenant.name),
        snapshotStoreGstin: tenant.gstin,
        snapshotDl20: tenant.drugLicense20,
        snapshotDl20B: tenant.drugLicense20B,
        snapshotDl21: tenant.drugLicense21,
        snapshotDl21B: tenant.drugLicense21B,
        snapshotPatientName: patient1.fullName,
        snapshotPatientAge: patient1.age,
        snapshotPatientAddress: patient1.address,
        snapshotDoctorName: doctor.fullName,
        snapshotDoctorQualification: doctor.doctorQualification,
        snapshotDoctorRegNo: doctor.medicalCouncilRegNo,
        createdById: usersByRole.PHARMACIST.id,
        items: {
          create: [
            {
              tenantId: tenant.id,
              medicineId: dolo.id,
              batchId: doloBatch.id,
              qtyUnits: 6,
              isLoose: true,
              snapshotMedicineName: dolo.brandName,
              snapshotHsnCode: dolo.hsnCode,
              snapshotBatchNumber: doloBatch.batchNumber,
              snapshotExpiryDate: doloBatch.expiryDate,
              snapshotUnitsPerStrip: dolo.unitsPerStrip,
              snapshotMrpPerStrip: doloBatch.mrpPerStrip,
              unitMrp: dec(doloLine.unitMrpPaise),
              unitBilledPrice: dec(doloLine.unitMrpPaise),
              discountAmount: dec(doloLine.discountPaise),
              gstRate: new Prisma.Decimal("5.00"),
              taxableValue: dec(doloLine.taxablePaise),
              cgstAmount: dec(doloLine.cgstPaise),
              sgstAmount: dec(doloLine.sgstPaise),
              igstAmount: dec(doloLine.igstPaise),
              lineTotal: dec(doloLine.billedLineGrossPaise),
            },
            {
              tenantId: tenant.id,
              medicineId: taxim.id,
              batchId: taximBatch.id,
              qtyUnits: 10,
              isLoose: false,
              snapshotMedicineName: taxim.brandName,
              snapshotHsnCode: taxim.hsnCode,
              snapshotBatchNumber: taximBatch.batchNumber,
              snapshotExpiryDate: taximBatch.expiryDate,
              snapshotUnitsPerStrip: taxim.unitsPerStrip,
              snapshotMrpPerStrip: taximBatch.mrpPerStrip,
              unitMrp: dec(taximLine.unitMrpPaise),
              unitBilledPrice: dec(taximLine.unitMrpPaise),
              discountAmount: dec(taximLine.discountPaise),
              gstRate: new Prisma.Decimal("5.00"),
              taxableValue: dec(taximLine.taxablePaise),
              cgstAmount: dec(taximLine.cgstPaise),
              sgstAmount: dec(taximLine.sgstPaise),
              igstAmount: dec(taximLine.igstPaise),
              lineTotal: dec(taximLine.billedLineGrossPaise),
            },
          ],
        },
      },
      include: { items: true },
    });

    invoiceId = createdInvoice.id;
    const h1Line = createdInvoice.items.find(
      (item) => item.medicineId === taxim.id,
    );
    if (h1Line) {
      await prisma.scheduleH1Record.create({
        data: {
          tenantId: tenant.id,
          salesInvoiceId: createdInvoice.id,
          salesInvoiceItemId: h1Line.id,
          medicineId: taxim.id,
          batchId: taximBatch.id,
          patientName: patient1.fullName,
          patientAge: patient1.age,
          patientAddress: patient1.address,
          doctorName: doctor.fullName,
          doctorQualification: doctor.doctorQualification ?? "MBBS",
          doctorRegNo: doctor.medicalCouncilRegNo ?? "MMC-UNKNOWN",
          medicineName: taxim.brandName,
          batchNumber: taximBatch.batchNumber,
          dispensedQtyUnits: 10,
          recordedById: usersByRole.PHARMACIST.id,
        },
      });
    }

    // Seed append-only audit log entries for initial compliance records
    await prisma.auditLog.createMany({
      data: [
        {
          tenantId: tenant.id,
          actorId: usersByRole.INVENTORY_MANAGER.id,
          actorRole: "INVENTORY_MANAGER",
          action: "GRN_POSTED",
          entityType: "purchase_invoices",
          entityId: grn.id,
          afterJson: {
            grnNumber: grn.grnNumber,
            freeScheme: "10+1",
            isSample: false,
          },
          reason: "Initial demo seed",
        },
        {
          tenantId: tenant.id,
          actorId: usersByRole.DOCTOR.id,
          actorRole: "DOCTOR",
          action: "CONSULTATION_CREATED",
          entityType: "consultations",
          entityId: consultation.id,
          afterJson: { receiptNumber: opdReceiptNo, gstExemptEntry74: true },
          reason: "Initial demo seed",
        },
        {
          tenantId: tenant.id,
          actorId: usersByRole.PHARMACIST.id,
          actorRole: "PHARMACIST",
          action: "INVOICE_CREATED",
          entityType: "sales_invoices",
          entityId: invoiceId,
          afterJson: {
            invoiceNumber: invNo,
            grandTotal: paiseToRupees(totals.grandTotalPaise),
          },
          reason: "Initial demo seed",
        },
      ],
    });
  } else {
    invoiceId = existingInvoice.id;
  }

  console.log(
    [
      "Seed complete:",
      `  Tenant: ${tenant.name} (${tenant.gstin})`,
      `  Users: ${userSpecs.length} RBAC accounts (password: ${demoPassword})`,
      `  Medicines: ${SEED_MEDICINES.length} (OTC / H / H1, 0% / 5% / 12% / 18% GST)`,
      `  Demo Invoice: ${invNo} (id: ${invoiceId})`,
      `  Demo OPD Receipt: ${opdReceiptNo}`,
    ].join("\n"),
  );
}

main()
  .catch((error) => {
    console.error("Seed failed:", error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
