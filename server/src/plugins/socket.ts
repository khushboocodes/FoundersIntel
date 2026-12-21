import type { Server as HttpServer } from "node:http";
import { Server as SocketIOServer } from "socket.io";
import { env } from "../config/env.js";
import { verifyAccessToken } from "../lib/jwt.js";
import { prisma } from "../lib/prisma.js";

let io: SocketIOServer | null = null;

export function initSocketServer(httpServer: HttpServer): SocketIOServer {
  io = new SocketIOServer(httpServer, {
    cors: {
      origin: env.CORS_ORIGIN.split(","),
      credentials: true,
    },
  });

  io.use(async (socket, next) => {
    try {
      const token = socket.handshake.auth?.token as string | undefined;
      if (!token) return next(new Error("Unauthorized"));
      const payload = verifyAccessToken(token);
      socket.data.userId = payload.sub;
      return next();
    } catch {
      return next(new Error("Unauthorized"));
    }
  });

  io.on("connection", (socket) => {
    const userId = socket.data.userId as string;
    socket.join(`user:${userId}`);

    socket.on("org:join", async (organizationId: string) => {
      if (!organizationId || typeof organizationId !== "string") return;
      const membership = await prisma.organizationMembership.findUnique({
        where: { organizationId_userId: { organizationId, userId } },
      });
      if (membership && membership.status === "active") {
        socket.join(`org:${organizationId}`);
      }
    });

    socket.on("org:leave", (organizationId: string) => {
      if (organizationId) socket.leave(`org:${organizationId}`);
    });
  });

  return io;
}

/** Broadcasts a real-time event to all connected members of an organization. */
export function emitOrgEvent(organizationId: string, event: string, payload: unknown): void {
  if (!io) return;
  io.to(`org:${organizationId}`).emit(event, payload);
}

/** Broadcasts a real-time event to a specific user's connected clients. */
export function emitUserEvent(userId: string, event: string, payload: unknown): void {
  if (!io) return;
  io.to(`user:${userId}`).emit(event, payload);
}
