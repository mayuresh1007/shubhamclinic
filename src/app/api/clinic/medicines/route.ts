import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withPermission } from "@/lib/auth/api-guard";

export const GET = withPermission("prescriptions:write", async ({ tenantScope }, request: Request) => {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").trim();

  const medicines = await prisma.medicine.findMany({
    where: tenantScope({
      isActive: true,
      ...(query
        ? {
            OR: [
              { brandName: { contains: query, mode: Prisma.QueryMode.insensitive } },
              { genericName: { contains: query, mode: Prisma.QueryMode.insensitive } },
              { skuCode: { contains: query, mode: Prisma.QueryMode.insensitive } },
            ],
          }
        : {}),
    } satisfies Prisma.MedicineWhereInput),
    // Never expose purchase rates or distributor margins
    select: {
      id: true,
      skuCode: true,
      brandName: true,
      genericName: true,
      composition: true,
      dosageForm: true,
      packLabel: true,
      unitsPerStrip: true,
      scheduleType: true,
    },
    orderBy: { brandName: "asc" },
    take: 25,
  });

  return NextResponse.json({ medicines });
});
