"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import QRCode from "qrcode";
import { QrCode } from "lucide-react";
import { buildUpiPayUri, isValidUpiVpa } from "@/lib/domain/upi";
import { paiseToRupees } from "@/lib/domain/billing-math";

export function UpiQrPanel({
  upiVpa,
  upiPayeeName,
  amountPaise,
  referenceNote,
}: {
  upiVpa: string | null;
  upiPayeeName: string;
  amountPaise: bigint;
  referenceNote?: string;
}) {
  const [dataUrl, setDataUrl] = useState<string | null>(null);
  const [uri, setUri] = useState<string | null>(null);

  useEffect(() => {
    if (!upiVpa || !isValidUpiVpa(upiVpa) || amountPaise <= 0n) {
      setDataUrl(null);
      setUri(null);
      return;
    }

    let cancelled = false;
    try {
      const nextUri = buildUpiPayUri({
        vpa: upiVpa,
        payeeName: upiPayeeName || "Medical Store",
        amountPaise,
        transactionNote: referenceNote || "Pharmacy Bill",
      });
      setUri(nextUri);
      void QRCode.toDataURL(nextUri, {
        width: 180,
        margin: 1,
        color: { dark: "#0f172a", light: "#ffffff" },
      }).then((url) => {
        if (!cancelled) setDataUrl(url);
      });
    } catch {
      setDataUrl(null);
      setUri(null);
    }

    return () => {
      cancelled = true;
    };
  }, [upiVpa, upiPayeeName, amountPaise, referenceNote]);

  if (!upiVpa) {
    return (
      <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
        Set your Store UPI ID in{" "}
        <Link href="/setup" className="font-semibold underline">
          /setup
        </Link>{" "}
        to show a live scannable UPI QR code.
      </div>
    );
  }

  if (amountPaise <= 0n || !dataUrl) {
    return null;
  }

  return (
    <div className="flex flex-col items-center gap-2 rounded-lg border border-teal-200 bg-white p-3 text-center">
      <div className="flex items-center gap-1.5 text-xs font-semibold text-teal-900">
        <QrCode className="h-3.5 w-3.5" />
        <span>Scan &amp; Pay ₹{paiseToRupees(amountPaise)}</span>
      </div>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={dataUrl}
        alt={`UPI QR for ₹${paiseToRupees(amountPaise)}`}
        className="h-36 w-36 rounded border border-slate-200 bg-white p-1"
      />
      <p className="font-mono text-[10px] text-slate-500">{upiVpa}</p>
      {uri && (
        <a
          href={uri}
          className="text-[11px] font-medium text-teal-700 hover:underline"
        >
          Open UPI App Link
        </a>
      )}
    </div>
  );
}
