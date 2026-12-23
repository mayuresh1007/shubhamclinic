"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Lock, Stethoscope } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

const DEMO_ACCOUNTS = [
  { label: "Owner (Mayuresh)", email: "mayuresh@shivalay.in", password: "shivalay@123" },
  { label: "Doctor (Dr. Shubham)", email: "shubham@shivalay.in", password: "shivalay@123" },
  { label: "Receptionist", email: "reception@aarogyacare.example", password: "ChangeMe@2026!" },
  { label: "Pharmacist", email: "pharmacist@aarogyacare.example", password: "ChangeMe@2026!" },
  { label: "Inventory Mgr", email: "inventory@aarogyacare.example", password: "ChangeMe@2026!" },
  { label: "Accountant", email: "accountant@aarogyacare.example", password: "ChangeMe@2026!" },
] as const;

function defaultRouteForRole(role?: string): string {
  switch (role) {
    case "PHARMACIST":
      return "/pharmacy";
    case "INVENTORY_MANAGER":
      return "/pharmacy/grn";
    case "ACCOUNTANT":
      return "/pharmacy/h1-register";
    default:
      return "/clinic";
  }
}

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("mayuresh@shivalay.in");
  const [password, setPassword] = useState("shivalay@123");
  const [error, setError] = useState<string | null>(null);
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
      const data = (await res.json()) as { error?: string; user?: { role?: string } };
      if (!res.ok) {
        setError(data.error ?? "Sign-in failed.");
        return;
      }
      const nextParam = new URLSearchParams(window.location.search).get("next");
      router.push(nextParam && nextParam.startsWith("/") ? nextParam : defaultRouteForRole(data.user?.role));
      router.refresh();
    } catch {
      setError("Network error while signing in.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-slate-50 px-4 py-10">
      <Card className="w-full max-w-md">
        <CardHeader>
          <div className="mb-2 flex items-center gap-2 text-teal-700">
            <Stethoscope className="h-5 w-5" />
            <span className="text-sm font-semibold">Bramhanath Care Clinic &amp; Medicals</span>
          </div>
          <CardTitle>Staff Sign In</CardTitle>
          <CardDescription>
            Role-based access enforced per tenant at the API and Edge boundary.
          </CardDescription>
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
                placeholder="mayuresh@shivalay.in"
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

          {process.env.NODE_ENV !== "production" && (
            <div className="mt-6 border-t border-slate-200 pt-4">
              <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
                Demo Role Quick-Fill (Dev Only)
              </p>
              <div className="grid grid-cols-2 gap-2">
                {DEMO_ACCOUNTS.map((acct) => (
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
        </CardContent>
      </Card>
    </main>
  );
}
