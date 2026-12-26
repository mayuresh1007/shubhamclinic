"use client";

import { useEffect } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  BellRing,
  CalendarCheck2,
  ClipboardCheck,
  ClipboardList,
  Database,
  FileSpreadsheet,
  LogOut,
  PackagePlus,
  Pill,
  RotateCcw,
  Settings,
  ShieldAlert,
  Users,
} from "lucide-react";
import type { UserRole } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { GuidedTour } from "@/components/onboarding/guided-tour";
import { CrossAppSwitch } from "@/components/shared/cross-app-switch";
import { resolveStoreBrand } from "@/lib/domain/store-brand";

const ALERT_ROLES: readonly UserRole[] = [
  "OWNER",
  "PHARMACIST",
  "INVENTORY_MANAGER",
  "ACCOUNTANT",
];

const PHARMACY_NAV_LINKS = [
  {
    href: "/pharmacy",
    label: "Pharmacy POS",
    icon: Pill,
    roles: ["OWNER", "PHARMACIST"] as const,
  },
  {
    href: "/pharmacy/returns",
    label: "Returns",
    icon: RotateCcw,
    roles: ["OWNER", "PHARMACIST"] as const,
  },
  {
    href: "/pharmacy/close-shop",
    label: "Close",
    icon: CalendarCheck2,
    roles: ["OWNER", "PHARMACIST", "ACCOUNTANT"] as const,
  },
  {
    href: "/pharmacy/grn",
    label: "GRN",
    icon: PackagePlus,
    roles: ["OWNER", "INVENTORY_MANAGER"] as const,
  },
  {
    href: "/pharmacy/opening-stock",
    label: "Opening",
    icon: FileSpreadsheet,
    roles: ["OWNER", "INVENTORY_MANAGER"] as const,
  },
  {
    href: "/pharmacy/stock-audit",
    label: "Audit",
    icon: ClipboardList,
    roles: ["OWNER", "INVENTORY_MANAGER"] as const,
  },
  {
    href: "/pharmacy/medicines",
    label: "Medicines",
    icon: Database,
    roles: ["OWNER", "INVENTORY_MANAGER"] as const,
  },
  {
    href: "/pharmacy/alerts",
    label: "Alerts",
    icon: BellRing,
    roles: ["OWNER", "PHARMACIST", "INVENTORY_MANAGER", "ACCOUNTANT"] as const,
  },
  {
    href: "/pharmacy/h1-register",
    label: "H1/X",
    icon: ShieldAlert,
    roles: ["OWNER", "PHARMACIST", "INVENTORY_MANAGER", "ACCOUNTANT"] as const,
  },
  {
    href: "/admin/staff",
    label: "Staff",
    icon: Users,
    roles: ["OWNER"] as const,
  },
  {
    href: "/admin/audit-logs",
    label: "Logs",
    icon: ClipboardCheck,
    roles: ["OWNER", "ACCOUNTANT"] as const,
  },
  {
    href: "/setup",
    label: "Setup",
    icon: Settings,
    roles: ["OWNER"] as const,
  },
] as const;

export function PharmacyNav({
  fullName,
  role,
  brandName,
  showCrossAppSwitch = false,
}: {
  fullName: string;
  role: UserRole;
  brandName?: string | null;
  showCrossAppSwitch?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const queryClient = useQueryClient();
  const storeTitle = brandName?.trim() || resolveStoreBrand().medicalStoreName;

  const canSeeAlerts = ALERT_ROLES.includes(role);
  const homeHref =
    role === "INVENTORY_MANAGER"
      ? "/pharmacy/grn"
      : role === "ACCOUNTANT"
        ? "/pharmacy/h1-register"
        : "/pharmacy";

  const alertsSummaryQuery = useQuery<{
    total: number;
    critical: number;
  }>({
    queryKey: ["pharmacy-alerts-summary", role],
    enabled: canSeeAlerts,
    staleTime: 2 * 60_000,
    gcTime: 10 * 60_000,
    queryFn: async () => {
      const res = await fetch("/api/pharmacy/alerts");
      if (!res.ok) return { total: 0, critical: 0 };
      const data = (await res.json()) as {
        summary?: {
          outOfStockCount: number;
          expiredBatchCount: number;
          totalAlertCount: number;
        };
      };
      if (!data.summary) return { total: 0, critical: 0 };
      return {
        total: data.summary.totalAlertCount,
        critical: data.summary.outOfStockCount + data.summary.expiredBatchCount,
      };
    },
  });

  const alertBadge = alertsSummaryQuery.data ?? { total: 0, critical: 0 };

  useEffect(() => {
    if (!canSeeAlerts) return;
    const onInventoryUpdated = () => {
      void queryClient.invalidateQueries({ queryKey: ["pharmacy-alerts-summary"] });
    };
    window.addEventListener("pharmacy-inventory-updated", onInventoryUpdated);
    return () => {
      window.removeEventListener("pharmacy-inventory-updated", onInventoryUpdated);
    };
  }, [canSeeAlerts, queryClient]);

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <header className="print:hidden border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
        <div className="flex flex-wrap items-center gap-4">
          <Link href={homeHref} className="flex items-center gap-2 font-semibold text-slate-900">
            <Pill className="h-5 w-5 text-slate-900" />
            <span>{storeTitle}</span>
          </Link>

          <nav className="flex flex-wrap items-center gap-1" aria-label="Medical Store workspace">
            {PHARMACY_NAV_LINKS.filter((item) =>
              (item.roles as readonly UserRole[]).includes(role),
            ).map((item) => {
              const Icon = item.icon;
              const isActive =
                item.href === "/pharmacy"
                  ? pathname === "/pharmacy" || pathname.startsWith("/pharmacy/invoices")
                  : pathname === item.href || pathname.startsWith(`${item.href}/`);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                    isActive
                      ? "bg-slate-900 text-white"
                      : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{item.label}</span>
                  {item.href === "/pharmacy/alerts" && alertBadge.total > 0 && (
                    <span
                      className={`ml-0.5 inline-flex min-w-[1.25rem] items-center justify-center rounded-full px-1.5 py-0.5 text-[11px] font-bold leading-none ${
                        alertBadge.critical > 0
                          ? "bg-red-600 text-white"
                          : "bg-amber-500 text-white"
                      }`}
                      title={`${alertBadge.total} active stock/expiry alert(s)`}
                    >
                      {alertBadge.total}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="flex items-center gap-3">
          <CrossAppSwitch target="CLINIC" role={role} enabled={showCrossAppSwitch} />
          <GuidedTour pathname={pathname} role={role} />
          <div className="hidden text-right sm:block">
            <div className="text-sm font-medium text-slate-900">{fullName}</div>
            <div className="text-xs text-slate-500">{role}</div>
          </div>
          <Badge className="sm:hidden">{role}</Badge>
          <Button variant="outline" size="sm" onClick={handleLogout}>
            <LogOut className="h-3.5 w-3.5" />
            <span>Sign out</span>
          </Button>
        </div>
      </div>
    </header>
  );
}
