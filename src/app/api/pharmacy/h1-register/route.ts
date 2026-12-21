import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { withPermission } from "@/lib/auth/api-guard";

export const GET = withPermission("h1_register:read", async ({ tenantScope }) => {
  const records = await prisma.scheduleH1Record.findMany({
    where: tenantScope({}),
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
