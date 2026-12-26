import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withPermission } from "@/lib/auth/api-guard";
import { formatIstDateTime, getIstDateString, getIstDayBoundsUtc } from "@/lib/domain/ist-date";
import { buildCsvDocument } from "@/lib/pharmacy/csv-export";

function getThreeYearsAgoIstDateString(): string {
  const todayStr = getIstDateString();
  const [y, m, d] = todayStr.split("-").map(Number);
  return `${String((y ?? 2026) - 3).padStart(4, "0")}-${String(m ?? 1).padStart(2, "0")}-${String(d ?? 1).padStart(2, "0")}`;
}

export const GET = withPermission("h1_register:read", async ({ tenantScope }, request: Request) => {
  const url = new URL(request.url);
  const q = url.searchParams.get("q")?.trim() ?? "";
  const fromParam = url.searchParams.get("from")?.trim() || getThreeYearsAgoIstDateString();
  const toParam = url.searchParams.get("to")?.trim() || getIstDateString();
  const format = (url.searchParams.get("format") ?? "json").toLowerCase();

  const pageRaw = Number(url.searchParams.get("page") ?? "1");
  const page = Number.isFinite(pageRaw) && pageRaw >= 1 ? Math.floor(pageRaw) : 1;
  const pageSizeRaw = Number(url.searchParams.get("pageSize") ?? "50");
  const pageSize =
    Number.isFinite(pageSizeRaw) && pageSizeRaw >= 1 ? Math.min(Math.floor(pageSizeRaw), 200) : 50;

  const fromBounds = getIstDayBoundsUtc(fromParam);
  const toBounds = getIstDayBoundsUtc(toParam);

  const searchFilter: Prisma.ScheduleXRecordWhereInput = q
    ? {
        OR: [
          { patientName: { contains: q, mode: Prisma.QueryMode.insensitive } },
          { doctorName: { contains: q, mode: Prisma.QueryMode.insensitive } },
          { doctorRegNo: { contains: q, mode: Prisma.QueryMode.insensitive } },
          { medicineName: { contains: q, mode: Prisma.QueryMode.insensitive } },
          { batchNumber: { contains: q, mode: Prisma.QueryMode.insensitive } },
          { salesInvoice: { invoiceNumber: { contains: q, mode: Prisma.QueryMode.insensitive } } },
        ],
      }
    : {};

  const where = tenantScope({
    dispensedAt: {
      gte: fromBounds.start,
      lte: toBounds.end,
    },
    ...searchFilter,
  });

  if (format === "csv") {
    const csvRows = await prisma.scheduleXRecord.findMany({
      where,
      orderBy: [{ dispensedAt: "desc" }],
      take: 5000,
      include: {
        salesInvoice: { select: { invoiceNumber: true } },
        recordedBy: { select: { fullName: true } },
      },
    });

    const csv = buildCsvDocument(
      [
        "Dispensed At (IST)",
        "Invoice No",
        "Patient Name",
        "Patient Age",
        "Patient Address",
        "ID Proof Type",
        "ID Proof Last 4",
        "Doctor Name",
        "Doctor Qualification",
        "Council Reg No",
        "Medicine Name",
        "Batch Number",
        "Dispensed Qty (Units)",
        "Duplicate Rx Retained",
        "Rx Document ID",
        "Rx Image URL",
        "Recorded By",
      ],
      csvRows.map((rec) => [
        formatIstDateTime(rec.dispensedAt),
        rec.salesInvoice.invoiceNumber,
        rec.patientName,
        rec.patientAge,
        rec.patientAddress,
        rec.patientIdProofType,
        rec.patientIdProofLast4,
        rec.doctorName,
        rec.doctorQualification,
        rec.doctorRegNo,
        rec.medicineName,
        rec.batchNumber,
        rec.dispensedQtyUnits,
        rec.duplicateRxRetained ? "YES" : "NO",
        rec.prescriptionDocumentId ?? "",
        rec.prescriptionImageUrl ?? "",
        rec.recordedBy.fullName,
      ]),
    );

    return new NextResponse(csv, {
      status: 200,
      headers: {
        "Content-Type": "text/csv; charset=utf-8",
        "Content-Disposition": `attachment; filename="schedule-x-register-${toBounds.dateString}.csv"`,
        "X-Content-Type-Options": "nosniff",
      },
    });
  }

  const [total, records] = await Promise.all([
    prisma.scheduleXRecord.count({ where }),
    prisma.scheduleXRecord.findMany({
      where,
      orderBy: [{ dispensedAt: "desc" }],
      skip: (page - 1) * pageSize,
      take: pageSize,
      include: {
        salesInvoice: {
          select: { id: true, invoiceNumber: true },
        },
        recordedBy: {
          select: { fullName: true, role: true },
        },
      },
    }),
  ]);

  return NextResponse.json({
    records,
    pagination: {
      page,
      pageSize,
      total,
      totalPages: Math.max(1, Math.ceil(total / pageSize)),
      from: fromBounds.dateString,
      to: toBounds.dateString,
    },
  });
});
