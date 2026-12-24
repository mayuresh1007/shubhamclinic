import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withPermission } from "@/lib/auth/api-guard";

export const GET = withPermission("h1_register:read", async ({ session, tenantScope }, request: Request) => {
  const { searchParams } = new URL(request.url);
  const mineOnly = searchParams.get("scope") === "mine";

  const filter =
    mineOnly && session.medicalCouncilRegNo
      ? { doctorRegNo: session.medicalCouncilRegNo }
      : {};

  const records = await prisma.scheduleH1Record.findMany({
    where: tenantScope(filter),
    orderBy: [{ dispensedAt: "desc" }],
    take: 50,
    include: {
      salesInvoice: {
        select: { invoiceNumber: true },
      },
      recordedBy: {
        select: { fullName: true, role: true },
      },
    },
  });

  return NextResponse.json({ records });
});
