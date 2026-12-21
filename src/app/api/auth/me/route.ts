import { NextResponse } from "next/server";
import { getVerifiedServerSession } from "@/lib/auth/server-session";

export async function GET() {
  const session = await getVerifiedServerSession();
  if (!session) {
    return NextResponse.json({ error: "Authentication required." }, { status: 401 });
  }

  return NextResponse.json({
    user: {
      id: session.userId,
      tenantId: session.tenantId,
      role: session.role,
      fullName: session.fullName,
      email: session.email,
      doctorQualification: session.doctorQualification,
      medicalCouncilRegNo: session.medicalCouncilRegNo,
    },
  });
}
