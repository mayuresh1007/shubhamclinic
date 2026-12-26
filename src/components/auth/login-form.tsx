"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Lock, Pill, Stethoscope } from "lucide-react";
import type { AppSurface } from "@/lib/domain/app-surface";
import {
  getSurfaceMeta,
  isSafeInternalRedirect,
} from "@/lib/domain/app-surface";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export interface DemoAccountOption {
  label: string;
  email: string;
  password: string;
  group: "CLINIC" | "PHARMACY";
}

export function LoginForm({
  surface,
  tenantName,
  demoAccounts,
  initialError,
}: {
  surface: AppSurface;
  tenantName?: string | null;
  demoAccounts: readonly DemoAccountOption[];
  initialError?: string | null;
}) {
  const router = useRouter();
  const meta = getSurfaceMeta(surface, tenantName);
  const defaultAccount = demoAccounts[0];

  const [email, setEmail] = useState(
    surface === "PHARMACY"
      ? (defaultAccount?.email ?? "pharmacist@aarogyacare.example")
      : (defaultAccount?.email ?? "mayuresh@shivalay.in"),
  );
  const [password, setPassword] = useState(
    surface === "PHARMACY"
      ? (defaultAccount?.password ?? "ChangeMe@2026!")
      : (defaultAccount?.password ?? "shivalay@123"),
  );
  const [error, setError] = useState<string | null>(initialError ?? null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const data = (await res.json()) as {
        error?: string;
        defaultRoute?: string;
      };
      if (!res.ok) {
        setError(data.error ?? "Sign-in failed.");
        return;
      }
      const nextParam = new URLSearchParams(window.location.search).get("next");
      const destination = isSafeInternalRedirect(nextParam, surface)
        ? nextParam
        : (data.defaultRoute ?? (surface === "PHARMACY" ? "/pharmacy" : "/clinic"));
      router.push(destination);
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  const SurfaceIcon = surface === "PHARMACY" ? Pill : Stethoscope;
  const clinicDemos = demoAccounts.filter((a) => a.group === "CLINIC");
  const pharmacyDemos = demoAccounts.filter((a) => a.group === "PHARMACY");

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div
            className={`mb-2 flex items-center gap-2 ${
              surface === "PHARMACY" ? "text-slate-900" : "text-teal-700"
            }`}
          >
            <SurfaceIcon className="h-5 w-5" />
            <span className="text-sm font-semibold">{meta.title}</span>
          </div>
          <CardTitle>{meta.badge}</CardTitle>
          <CardDescription>{meta.subtitle}</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">Staff Email</Label>
              <Input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder={
                  surface === "PHARMACY" ? "pharmacist@aarogyacare.example" : "mayuresh@shivalay.in"
                }
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="password">Password</Label>
              <Input
                id="password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </div>

            {error && (
              <p className="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700" role="alert">
                {error}
              </p>
            )}

            <Button type="submit" className="w-full" disabled={loading}>
              <Lock className="h-4 w-4" />
              <span>{loading ? "Signing in..." : "Sign in"}</span>
            </Button>
          </form>

          {demoAccounts.length > 0 && (
            <div className="mt-6 space-y-3 border-t border-slate-200 pt-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Demo Role Quick-Fill (Dev Only)
              </p>

              {clinicDemos.length > 0 && (
                <div className="space-y-1.5">
                  {surface === "COMBINED" && (
                    <p className="text-[11px] font-medium text-teal-800">Clinic Workspace</p>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    {clinicDemos.map((acct) => (
                      <Button
                        key={acct.email}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEmail(acct.email);
                          setPassword(acct.password);
                        }}
                      >
                        {acct.label}
                      </Button>
                    ))}
                  </div>
                </div>
              )}

              {pharmacyDemos.length > 0 && (
                <div className="space-y-1.5">
                  {surface === "COMBINED" && (
                    <p className="text-[11px] font-medium text-slate-700">Medical Store Workspace</p>
                  )}
                  <div className="grid grid-cols-2 gap-2">
                    {pharmacyDemos.map((acct) => (
                      <Button
                        key={acct.email}
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setEmail(acct.email);
                          setPassword(acct.password);
                        }}
                      >
                        {acct.label}
                      </Button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </main>
  );
}
