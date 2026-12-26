import { NextResponse } from "next/server";
import { prisma } from "@/lib/db";
import { DomainError, withAnyPermission } from "@/lib/auth/api-guard";
import { readDocumentObject } from "@/lib/storage/document-storage";

export const GET = withAnyPermission(
  ["h1_register:read", "pos:bill", "inventory:grn"],
  async ({ tenantScope }, _request: Request, context: { params: Promise<{ id: string }> }) => {
    const { id } = await context.params;
    const doc = await prisma.uploadedDocument.findFirst({
      where: tenantScope({ id }),
    });
    if (!doc) {
      throw new DomainError("Document not found.", 404);
    }

    let bytes: Buffer;
    try {
      bytes = await readDocumentObject({
        storageBackend: doc.storageBackend,
        storageKey: doc.storageKey,
      });
    } catch {
      throw new DomainError("Stored document could not be retrieved.", 404);
    }

    const safeDownloadName = doc.originalFilename.replace(/[^a-zA-Z0-9._-]/g, "_");
    return new NextResponse(new Uint8Array(bytes), {
      status: 200,
      headers: {
        "Content-Type": doc.mimeType,
        "Content-Disposition": `inline; filename="${safeDownloadName}"`,
        "X-Content-Type-Options": "nosniff",
        "Cache-Control": "private, max-age=300",
      },
    });
  },
);
