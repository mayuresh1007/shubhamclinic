import { NextResponse } from "next/server";
import type { UploadPurpose } from "@prisma/client";
import { prisma } from "@/lib/db";
import { DomainError, withAnyPermission } from "@/lib/auth/api-guard";
import {
  ALLOWED_UPLOAD_MIME_TYPES,
  MAX_UPLOAD_BYTES,
  sanitizeOriginalFilename,
  storeDocumentObject,
} from "@/lib/storage/document-storage";

const ALLOWED_PURPOSES: readonly UploadPurpose[] = ["RX_H1", "RX_X", "GRN_SCAN", "OTHER"];

function matchesMagicBytes(buf: Buffer, mimeType: string): boolean {
  if (buf.length < 4) return false;
  switch (mimeType) {
    case "image/jpeg":
      return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    case "image/png":
      return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    case "image/webp":
      return (
        buf.length >= 12 &&
        buf.subarray(0, 4).toString("ascii") === "RIFF" &&
        buf.subarray(8, 12).toString("ascii") === "WEBP"
      );
    case "application/pdf":
      return buf.subarray(0, 4).toString("ascii") === "%PDF";
    default:
      return false;
  }
}

export const POST = withAnyPermission(
  ["pos:bill", "inventory:grn", "h1_register:write"],
  async ({ session }, request: Request) => {
    const formData = await request.formData();
    const rawFile = formData.get("file");
    const rawPurpose = String(formData.get("purpose") ?? "OTHER").toUpperCase() as UploadPurpose;

    if (!ALLOWED_PURPOSES.includes(rawPurpose)) {
      throw new DomainError("Invalid upload purpose.", 400);
    }
    if (!(rawFile instanceof File)) {
      throw new DomainError("Attach a JPEG, PNG, WEBP, or PDF file under field 'file'.", 400);
    }
    if (rawFile.size <= 0) {
      throw new DomainError("Uploaded file is empty.", 400);
    }
    if (rawFile.size > MAX_UPLOAD_BYTES) {
      throw new DomainError("Uploaded file exceeds the 5 MB limit.", 400);
    }
    if (!(ALLOWED_UPLOAD_MIME_TYPES as readonly string[]).includes(rawFile.type)) {
      throw new DomainError("Only JPEG, PNG, WEBP images or PDF documents are allowed.", 400);
    }

    const bytes = Buffer.from(await rawFile.arrayBuffer());
    if (!matchesMagicBytes(bytes, rawFile.type)) {
      throw new DomainError("File contents do not match the declared file type.", 400);
    }

    const stored = await storeDocumentObject({
      tenantId: session.tenantId,
      purpose: rawPurpose,
      mimeType: rawFile.type,
      data: bytes,
    });

    const originalFilename = sanitizeOriginalFilename(rawFile.name);
    const document = await prisma.uploadedDocument.create({
      data: {
        tenantId: session.tenantId,
        purpose: rawPurpose,
        storageBackend: stored.storageBackend,
        storageKey: stored.storageKey,
        originalFilename,
        mimeType: rawFile.type,
        sizeBytes: bytes.length,
        uploadedById: session.userId,
      },
      select: {
        id: true,
        purpose: true,
        originalFilename: true,
        mimeType: true,
        sizeBytes: true,
        storageBackend: true,
        createdAt: true,
      },
    });

    return NextResponse.json({ document }, { status: 201 });
  },
);
