import Link from "next/link";
import { ArrowRight } from "lucide-react";
import type { UserRole } from "@prisma/client";

/**
 * Isolated OWNER-only workspace switcher shown solely when running in COMBINED
 * single-host mode. Hidden on dedicated CLINIC / PHARMACY subdomains and for all
 * single-domain staff roles.
 */
export function CrossAppSwitch({
  target,
  role,
  enabled,
}: {
  target: "CLINIC" | "PHARMACY";
  role: UserRole;
  enabled: boolean;
}) {
  if (!enabled || role !== "OWNER") {
    return null;
  }

  const href = target === "PHARMACY" ? "/pharmacy" : "/clinic";
  const label = target === "PHARMACY" ? "Medical Store" : "Clinic OPD";

  return (
    <Link
      href={href}
      className="hidden items-center gap-1 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1.5 text-xs font-medium text-slate-700 transition-colors hover:bg-slate-100 hover:text-slate-900 md:inline-flex"
      title={`Switch Owner view to ${label}`}
    >
      <span>{label}</span>
      <ArrowRight className="h-3 w-3" />
    </Link>
  );
}
