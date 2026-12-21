import type { FastifyInstance } from "fastify";
import { prisma } from "../../lib/prisma.js";
import {
  deleteLocalFile,
  isAllowedMimeType,
  MAX_FILE_SIZE_BYTES,
  readLocalFile,
  saveFileLocally,
} from "../../lib/storage.js";
import { recordAuditEvent } from "../../lib/audit.js";
import { AppError } from "../../plugins/errorHandler.js";
import { requireAuth } from "../../middleware/auth.js";
import { requirePermission } from "../../middleware/tenant.js";

export async function fileRoutes(app: FastifyInstance) {
  app.addHook("preHandler", requireAuth);

  app.get("/", { preHandler: [requirePermission("files:read")] }, async (request) => {
    const docs = await prisma.document.findMany({
      where: { organizationId: request.tenant!.organizationId },
      orderBy: { createdAt: "desc" },
    });
    return { data: docs, error: null };
  });

  app.post("/upload", { preHandler: [requirePermission("files:write")] }, async (request, reply) => {
    const file = await request.file();
    if (!file) throw new AppError(400, "FILE_MISSING", "No file uploaded");
    if (!isAllowedMimeType(file.mimetype)) {
      throw new AppError(400, "UNSUPPORTED_FILE_TYPE", `Unsupported MIME type: ${file.mimetype}`);
    }

    const buffer = await file.toBuffer();
    if (buffer.byteLength > MAX_FILE_SIZE_BYTES) {
      throw new AppError(400, "FILE_TOO_LARGE", "File exceeds 15 MB limit");
    }

    const orgId = request.tenant!.organizationId;
    const category = ((file.fields?.category as { value?: string } | undefined)?.value) ?? "report";
    const storageKey = await saveFileLocally({
      organizationId: orgId,
      originalName: file.filename,
      buffer,
    });

    const doc = await prisma.document.create({
      data: {
        organizationId: orgId,
        uploadedById: request.authUser!.id,
        fileName: file.filename,
        mimeType: file.mimetype,
        sizeBytes: buffer.byteLength,
        storageKey,
        category,
      },
    });

    await recordAuditEvent({
      organizationId: orgId,
      actorUserId: request.authUser!.id,
      action: "file.uploaded",
      resourceType: "document",
      resourceId: doc.id,
    });

    return reply.status(201).send({ data: doc, error: null });
  });

  app.get("/:id/download", { preHandler: [requirePermission("files:read")] }, async (request, reply) => {
    const { id } = request.params as { id: string };
    const doc = await prisma.document.findFirst({
      where: { id, organizationId: request.tenant!.organizationId },
    });
    if (!doc) throw new AppError(404, "FILE_NOT_FOUND", "Document not found");

    const buffer = await readLocalFile(doc.storageKey);
    reply.header("Content-Type", doc.mimeType);
    reply.header("Content-Disposition", `attachment; filename="${doc.fileName}"`);
    return reply.send(buffer);
  });

  app.delete("/:id", { preHandler: [requirePermission("files:write")] }, async (request) => {
    const { id } = request.params as { id: string };
    const doc = await prisma.document.findFirst({
      where: { id, organizationId: request.tenant!.organizationId },
    });
    if (!doc) throw new AppError(404, "FILE_NOT_FOUND", "Document not found");

    await deleteLocalFile(doc.storageKey);
    await prisma.document.delete({ where: { id: doc.id } });
    return { data: { deleted: true }, error: null };
  });
}
