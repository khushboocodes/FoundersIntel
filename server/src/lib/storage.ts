import fs from "node:fs/promises";
import path from "node:path";
import crypto from "node:crypto";
import { env } from "../config/env.js";

const ALLOWED_MIME_TYPES = new Set([
  "application/pdf",
  "text/csv",
  "text/plain",
  "application/json",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "image/png",
  "image/jpeg",
]);

export const MAX_FILE_SIZE_BYTES = 15 * 1024 * 1024; // 15 MB

export function isAllowedMimeType(mimeType: string): boolean {
  return ALLOWED_MIME_TYPES.has(mimeType);
}

export async function saveFileLocally(params: {
  organizationId: string;
  originalName: string;
  buffer: Buffer;
}): Promise<string> {
  const safeName = path.basename(params.originalName).replace(/[^a-zA-Z0-9._-]/g, "_");
  const key = `${params.organizationId}/${crypto.randomUUID()}-${safeName}`;
  const fullPath = path.resolve(env.UPLOAD_DIR, key);
  await fs.mkdir(path.dirname(fullPath), { recursive: true });
  await fs.writeFile(fullPath, params.buffer);
  return key;
}

export async function readLocalFile(storageKey: string): Promise<Buffer> {
  const root = path.resolve(env.UPLOAD_DIR);
  const fullPath = path.resolve(root, storageKey);
  if (!fullPath.startsWith(root + path.sep)) {
    throw new Error("Invalid storage path");
  }
  return fs.readFile(fullPath);
}

export async function deleteLocalFile(storageKey: string): Promise<void> {
  const root = path.resolve(env.UPLOAD_DIR);
  const fullPath = path.resolve(root, storageKey);
  if (!fullPath.startsWith(root + path.sep)) return;
  await fs.unlink(fullPath).catch(() => {});
}
