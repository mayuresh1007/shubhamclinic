import { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withPermission } from "@/lib/auth/api-guard";

function sortFamilyGrouped<
  T extends {
    id: string;
    familyGroupId: string | null;
    phone: string | null;
    relationLabel: string | null;
    uhid: string;
    createdAt: Date;
  },
>(rows: T[]): T[] {
  return [...rows].sort((a, b) => {
    const groupA = a.familyGroupId ?? a.phone ?? a.uhid;
    const groupB = b.familyGroupId ?? b.phone ?? b.uhid;
    if (groupA !== groupB) {
      return groupA.localeCompare(groupB);
    }
    const aSelf = a.relationLabel?.toLowerCase() === "self" ? 0 : 1;
    const bSelf = b.relationLabel?.toLowerCase() === "self" ? 0 : 1;
    if (aSelf !== bSelf) return aSelf - bSelf;
    return a.createdAt.getTime() - b.createdAt.getTime();
  });
}

export const GET = withPermission("patients:write", async ({ tenantScope }, request: Request) => {
  const { searchParams } = new URL(request.url);
  const query = (searchParams.get("q") ?? "").trim();
  const familyOfId = (searchParams.get("familyOf") ?? "").trim();

  // Direct family view (works even for patients with no mobile number)
  if (familyOfId) {
    const anchor = await prisma.patient.findFirst({
      where: tenantScope({ id: familyOfId }),
      select: { id: true, familyGroupId: true, phone: true },
    });
    if (!anchor) {
      return NextResponse.json({ patients: [] });
    }
    const orFilters: Prisma.PatientWhereInput[] = [{ id: anchor.id }];
    if (anchor.familyGroupId) {
      orFilters.push({ familyGroupId: anchor.familyGroupId });
    }
    if (anchor.phone) {
      orFilters.push({ phone: anchor.phone });
    }
    const family = await prisma.patient.findMany({
      where: tenantScope({ OR: orFilters }),
      take: 40,
      include: {
        _count: { select: { consultations: true } },
      },
    });
    return NextResponse.json({ patients: sortFamilyGrouped(family) });
  }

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

  const directMatches = await prisma.patient.findMany({
    where: tenantScope({
      OR: [
        { phone: { contains: query } },
        { uhid: { contains: query, mode: Prisma.QueryMode.insensitive } },
        { fullName: { contains: query, mode: Prisma.QueryMode.insensitive } },
      ],
    } satisfies Prisma.PatientWhereInput),
    orderBy: [{ createdAt: "asc" }],
    take: 25,
    include: {
      _count: { select: { consultations: true } },
    },
  });

  if (directMatches.length === 0) {
    return NextResponse.json({ patients: [] });
  }

  // Expand linked family members (by familyGroupId or matching non-null phone)
  const familyGroupIds = Array.from(
    new Set(
      directMatches
        .map((p) => p.familyGroupId)
        .filter((id): id is string => Boolean(id)),
    ),
  );
  const phones = Array.from(
    new Set(
      directMatches
        .map((p) => p.phone)
        .filter((ph): ph is string => Boolean(ph)),
    ),
  );

  if (familyGroupIds.length === 0 && phones.length === 0) {
    return NextResponse.json({ patients: directMatches });
  }

  const siblingOr: Prisma.PatientWhereInput[] = [];
  if (familyGroupIds.length > 0) {
    siblingOr.push({ familyGroupId: { in: familyGroupIds } });
  }
  if (phones.length > 0) {
    siblingOr.push({ phone: { in: phones } });
  }

  const siblings = await prisma.patient.findMany({
    where: tenantScope({ OR: siblingOr }),
    take: 40,
    include: {
      _count: { select: { consultations: true } },
    },
  });

  const mergedMap = new Map<string, (typeof directMatches)[number]>();
  for (const row of [...directMatches, ...siblings]) {
    mergedMap.set(row.id, row);
  }

  return NextResponse.json({
    patients: sortFamilyGrouped(Array.from(mergedMap.values())),
  });
});
