import type { Metadata } from "next";
import type { ReactNode } from "react";
import { Providers } from "@/components/providers";
import { getServerStoreBrand } from "@/lib/domain/tenant-brand-server";
import "./globals.css";

export async function generateMetadata(): Promise<Metadata> {
  const brand = await getServerStoreBrand();
  return {
    title: brand.appTitle,
    description:
      "Indian Clinic OPD, Pharmacy POS, FEFO Inventory, Rule 65 GST Billing & Schedule H1/X Compliance.",
  };
}

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen antialiased">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
