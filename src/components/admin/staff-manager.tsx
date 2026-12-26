"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import { KeyRound, ShieldAlert, UserPlus } from "lucide-react";
import type { UserRole } from "@prisma/client";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

interface StaffRow {
  id: string;
  email: string;
  fullName: string;
  role: UserRole;
  phone: string | null;
  doctorQualification: string | null;
  medicalCouncilRegNo: string | null;
  tokenVersion: number;
  isActive: boolean;
  createdAt: string;
}

const ROLES: readonly UserRole[] = [
  "OWNER",
  "DOCTOR",
  "RECEPTIONIST",
  "PHARMACIST",
  "INVENTORY_MANAGER",
  "ACCOUNTANT",
];

export function StaffManager({ currentUserId }: { currentUserId: string }) {
  const [users, setUsers] = useState<StaffRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("PHARMACIST");
  const [phone, setPhone] = useState("");
  const [doctorQualification, setDoctorQualification] = useState("");
  const [medicalCouncilRegNo, setMedicalCouncilRegNo] = useState("");

  const loadUsers = useCallback(async () => {
    setError(null);
    const res = await fetch("/api/admin/staff");
    const data = (await res.json()) as { error?: string; users?: StaffRow[] };
    if (!res.ok || !data.users) {
      setError(data.error ?? "Failed to load staff.");
    } else {
      setUsers(data.users);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadUsers();
  }, [loadUsers]);

  async function handleCreate(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setStatus(null);
    setSaving(true);
    try {
      const res = await fetch("/api/admin/staff", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          fullName,
          email,
          password,
          role,
          phone,
          doctorQualification,
          medicalCouncilRegNo,
        }),
      });
      const data = (await res.json()) as { error?: string; user?: StaffRow };
      if (!res.ok || !data.user) {
        setError(data.error ?? "Failed to create staff account.");
        return;
      }
      setStatus(`Created account for ${data.user.fullName} (${data.user.role}).`);
      setFullName("");
      setEmail("");
      setPassword("");
      setPhone("");
      setDoctorQualification("");
      setMedicalCouncilRegNo("");
      await loadUsers();
    } finally {
      setSaving(false);
    }
  }

  async function patchUser(id: string, body: Record<string, unknown>, message: string) {
    setError(null);
    setStatus(null);
    const res = await fetch(`/api/admin/staff/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    const data = (await res.json()) as { error?: string };
    if (!res.ok) {
      setError(data.error ?? "Action failed.");
      return;
    }
    setStatus(message);
    await loadUsers();
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <div className="rounded-xl border border-slate-200 bg-white px-5 py-4 shadow-sm">
        <h1 className="text-lg font-bold text-slate-900">Staff Accounts &amp; Session Control</h1>
        <p className="text-xs text-slate-600">
          Add accounts, assign RBAC roles, or revoke active cookies immediately via{" "}
          <code>tokenVersion++</code>.
        </p>
      </div>

      {error && (
        <div className="rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800" role="alert">
          {error}
        </div>
      )}
      {status && (
        <div className="rounded-lg border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm text-emerald-900" role="status">
          {status}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <Card className="lg:col-span-4">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <UserPlus className="h-4 w-4 text-teal-700" />
              <span>Add Staff Member</span>
            </CardTitle>
            <CardDescription>Passwords are stored with scrypt per-user salt.</CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleCreate} className="space-y-3">
              <div className="space-y-1">
                <Label htmlFor="st-name">Full Name *</Label>
                <Input id="st-name" required value={fullName} onChange={(e) => setFullName(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="st-email">Email *</Label>
                <Input id="st-email" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
              <div className="space-y-1">
                <Label htmlFor="st-pass">Initial Password (min 8 chars) *</Label>
                <Input id="st-pass" type="password" minLength={8} required value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="st-role">Role</Label>
                  <select
                    id="st-role"
                    value={role}
                    onChange={(e) => setRole(e.target.value as UserRole)}
                    className="h-9 w-full rounded-md border border-slate-300 bg-white px-2 text-xs"
                  >
                    {ROLES.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="st-phone">Phone</Label>
                  <Input id="st-phone" value={phone} onChange={(e) => setPhone(e.target.value)} />
                </div>
              </div>
              {role === "DOCTOR" && (
                <div className="grid grid-cols-2 gap-2">
                  <div className="space-y-1">
                    <Label htmlFor="st-qual">Qualification</Label>
                    <Input id="st-qual" value={doctorQualification} onChange={(e) => setDoctorQualification(e.target.value)} placeholder="MBBS, MD" />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="st-reg">Reg. No.</Label>
                    <Input id="st-reg" value={medicalCouncilRegNo} onChange={(e) => setMedicalCouncilRegNo(e.target.value)} />
                  </div>
                </div>
              )}
              <Button type="submit" className="w-full" disabled={saving}>
                <UserPlus className="h-4 w-4" />
                <span>{saving ? "Adding..." : "Create Staff Account"}</span>
              </Button>
            </form>
          </CardContent>
        </Card>

        <Card className="lg:col-span-8">
          <CardHeader>
            <CardTitle className="text-base">Store Staff Directory ({users.length})</CardTitle>
          </CardHeader>
          <CardContent>
            {loading ? (
              <p className="py-6 text-center text-sm text-slate-500">Loading staff accounts...</p>
            ) : (
              <div className="divide-y divide-slate-100">
                {users.map((u) => {
                  const isSelf = u.id === currentUserId;
                  return (
                    <div key={u.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-semibold text-slate-900">{u.fullName}</span>
                          <Badge variant={u.isActive ? "secondary" : "destructive"} className="text-[10px]">
                            {u.isActive ? u.role : "INACTIVE"}
                          </Badge>
                          {isSelf && <Badge variant="outline" className="text-[10px]">You</Badge>}
                        </div>
                        <p className="text-xs text-slate-500">
                          {u.email} {u.phone ? `· ${u.phone}` : ""} · Session v{u.tokenVersion}
                        </p>
                        {(u.doctorQualification || u.medicalCouncilRegNo) && (
                          <p className="text-[11px] text-teal-800">
                            {u.doctorQualification ?? ""} {u.medicalCouncilRegNo ? `· Reg: ${u.medicalCouncilRegNo}` : ""}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() =>
                            void patchUser(
                              u.id,
                              { revokeSessions: true },
                              `Revoked all active sessions for ${u.fullName}.`,
                            )
                          }
                        >
                          <KeyRound className="h-3.5 w-3.5" />
                          <span>Revoke Sessions</span>
                        </Button>

                        {!isSelf && (
                          <Button
                            type="button"
                            size="sm"
                            variant={u.isActive ? "destructive" : "outline"}
                            onClick={() =>
                              void patchUser(
                                u.id,
                                { isActive: !u.isActive },
                                `${u.fullName} marked ${u.isActive ? "inactive" : "active"}.`,
                              )
                            }
                          >
                            <ShieldAlert className="h-3.5 w-3.5" />
                            <span>{u.isActive ? "Deactivate" : "Reactivate"}</span>
                          </Button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    </main>
  );
}
