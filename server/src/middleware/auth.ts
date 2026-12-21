import type { FastifyRequest } from "fastify";
import { verifyAccessToken } from "../lib/jwt.js";
import { AppError } from "../plugins/errorHandler.js";

declare module "fastify" {
  interface FastifyRequest {
    authUser?: {
      id: string;
      email: string;
      fullName: string;
    };
  }
}

export async function requireAuth(request: FastifyRequest): Promise<void> {
  const header = request.headers.authorization;
  if (!header?.startsWith("Bearer ")) {
    throw new AppError(401, "UNAUTHORIZED", "Missing or invalid authorization header");
  }

  const token = header.slice("Bearer ".length).trim();
  try {
    const payload = verifyAccessToken(token);
    request.authUser = {
      id: payload.sub,
      email: payload.email,
      fullName: payload.fullName,
    };
  } catch {
    throw new AppError(401, "UNAUTHORIZED", "Access token is invalid or expired");
  }
}
