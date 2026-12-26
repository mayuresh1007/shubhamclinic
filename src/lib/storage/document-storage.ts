import crypto from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";

export const ALLOWED_UPLOAD_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
] as const;

export const MAX_UPLOAD_BYTES = 5 * 1024 * 1024; // 5 MB

export type StorageBackend = "NEON_S3" | "LOCAL_DEV";

const LOCAL_UPLOAD_ROOT = path.resolve(process.cwd(), ".local-uploads");

function extFromMime(mimeType: string): string {
  switch (mimeType) {
    case "image/jpeg":
      return ".jpg";
    case "image/png":
      return ".png";
    case "image/webp":
      return ".webp";
    case "application/pdf":
      return ".pdf";
    default:
      return ".bin";
  }
}

export function sanitizeOriginalFilename(name: string): string {
  const base = path.basename(name).replace(/[^a-zA-Z0-9._-]/g, "_");
  return base.slice(0, 120) || "document";
}

export function buildStorageKey(tenantId: string, purpose: string, mimeType: string): string {
  const safeTenant = tenantId.replace(/[^a-zA-Z0-9_-]/g, "");
  const safePurpose = purpose.toLowerCase().replace(/[^a-z0-9_-]/g, "");
  const id = crypto.randomUUID();
  return `${safeTenant}/${safePurpose}/${id}${extFromMime(mimeType)}`;
}

function resolveSafeLocalPath(storageKey: string): string {
  const normalized = storageKey.replace(/\\/g, "/").replace(/^\/+/, "");
  const fullPath = path.resolve(LOCAL_UPLOAD_ROOT, normalized);
  if (!fullPath.startsWith(LOCAL_UPLOAD_ROOT + path.sep)) {
    throw new Error("Invalid storage key path.");
  }
  return fullPath;
}

/**
 * Pluggable document storage adapter.
 * Uses Neon Object Storage S3-compatible PUT/GET when `NEON_STORAGE_ENDPOINT`
 * & credentials are configured; otherwise persists privately under `.local-uploads/`
 * outside `public/` and serves strictly through authenticated `/api/pharmacy/uploads/[id]`.
 */
export async function storeDocumentObject(input: {
  tenantId: string;
  purpose: string;
  mimeType: string;
  data: Buffer;
}): Promise<{ storageBackend: StorageBackend; storageKey: string }> {
  const storageKey = buildStorageKey(input.tenantId, input.purpose, input.mimeType);

  const endpoint = process.env.NEON_STORAGE_ENDPOINT?.trim();
  const bucket = process.env.NEON_STORAGE_BUCKET?.trim();
  const accessToken = process.env.NEON_STORAGE_TOKEN?.trim();

  if (endpoint && bucket && accessToken) {
    const url = `${endpoint.replace(/\/+$/, "")}/${bucket}/${storageKey}`;
    const res = await fetch(url, {
      method: "PUT",
      headers: {
        Authorization: `Bearer ${accessToken}`,
        "Content-Type": input.mimeType,
      },
      body: new Uint8Array(input.data),
    });
    if (!res.ok) {
      throw new Error(`Neon Object Storage upload failed (${res.status}).`);
    }
    return { storageBackend: "NEON_S3", storageKey };
  }

  const dest = resolveSafeLocalPath(storageKey);
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, input.data);
  return { storageBackend: "LOCAL_DEV", storageKey };
}

export async function readDocumentObject(input: {
  storageBackend: string;
  storageKey: string;
}): Promise<Buffer> {
  if (input.storageBackend === "NEON_S3") {
    const endpoint = process.env.NEON_STORAGE_ENDPOINT?.trim();
    const bucket = process.env.NEON_STORAGE_BUCKET?.trim();
    const accessToken = process.env.NEON_STORAGE_TOKEN?.trim();
    if (!endpoint || !bucket || !accessToken) {
      throw new Error("Neon Object Storage credentials missing for document retrieval.");
    }
    const url = `${endpoint.replace(/\/+$/, "")}/${bucket}/${input.storageKey}`;
    const res = await fetch(url, {
      headers: { Authorization: `Bearer ${accessToken}` },
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch stored document (${res.status}).`);
    }
    return Buffer.from(await res.arrayBuffer());
  }

  const src = resolveSafeLocalPath(input.storageKey);
  return readFile(src);
}
