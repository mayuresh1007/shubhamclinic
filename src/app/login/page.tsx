import { getRequestAppSurface } from "@/lib/auth/request-surface";
import { getServerStoreBrand } from "@/lib/domain/tenant-brand-server";
import { LoginForm, type DemoAccountOption } from "@/components/auth/login-form";

const ALL_DEMO_ACCOUNTS: readonly DemoAccountOption[] = [
  { label: "Owner (Mayuresh)", email: "mayuresh@shivalay.in", password: "shivalay@123", group: "CLINIC" },
  { label: "Doctor (Dr. Shubham)", email: "shubham@shivalay.in", password: "shivalay@123", group: "CLINIC" },
  {
    label: "Pharmacist",
    email: "pharmacist@aarogyacare.example",
    password: "ChangeMe@2026!",
    group: "PHARMACY",
  },
  {
    label: "Inventory Mgr",
    email: "inventory@aarogyacare.example",
    password: "ChangeMe@2026!",
    group: "PHARMACY",
  },
  {
    label: "Accountant",
    email: "accountant@aarogyacare.example",
    password: "ChangeMe@2026!",
    group: "PHARMACY",
  },
];

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  const [surface, params, brand] = await Promise.all([
    getRequestAppSurface(),
    searchParams,
    getServerStoreBrand(),
  ]);

  const demoAccounts =
    process.env.NODE_ENV === "production"
      ? []
      : surface === "CLINIC"
        ? ALL_DEMO_ACCOUNTS.filter((acct) => acct.group === "CLINIC")
        : surface === "PHARMACY"
          ? [
              ALL_DEMO_ACCOUNTS[0]!,
              ...ALL_DEMO_ACCOUNTS.filter((acct) => acct.group === "PHARMACY"),
            ].map((acct) => (acct.group === "CLINIC" ? { ...acct, group: "PHARMACY" as const } : acct))
          : ALL_DEMO_ACCOUNTS;

  const initialError =
    params.error === "wrong_app"
      ? surface === "CLINIC"
        ? "That account does not have access to the Clinic portal. Please sign in with a Clinic or Owner account."
        : "That account does not have access to the Medical Store portal. Please sign in with a Pharmacy or Owner account."
      : null;

  return (
    <LoginForm
      surface={surface}
      tenantName={brand.fullName}
      demoAccounts={demoAccounts}
      initialError={initialError}
    />
  );
}
