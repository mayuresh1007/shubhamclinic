import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withPermission } from "@/lib/auth/api-guard";

export const GET = withPermission("patients:write", async ({ tenantScope }, request: Request) => {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").trim();

  if (!query) {
    const recent = await prisma.patient.findMany({
      where: tenantScope({}),
      orderBy: { createdAt: "desc" },
      take: 15,
      include: {
        _count: { select: { consultations: true } },
      },
    });
    return NextResponse.json({ patients: recent });
  }

  const patients = await prisma.patient.findMany({
    where: tenantScope({
      OR: [
        { phone: { contains: query } },
        { uhid: { contains: query, mode: Prisma.QueryMode.insensitive } },
        { fullName: { contains: query, mode: Prisma.QueryMode.insensitive } },
      ],
    } satisfies Prisma.PatientWhereInput),
    orderBy: [{ phone: "asc" }, { createdAt: "asc" }],
    take: 25,
    include: {
      _count: { select: { consultations: true } },
    },
  });

  return NextResponse.json({ patients });
});
