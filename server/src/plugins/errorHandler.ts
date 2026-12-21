import type { FastifyError, FastifyReply, FastifyRequest } from "fastify";
import { ZodError } from "zod";

export class AppError extends Error {
  constructor(
    public statusCode: number,
    public code: string,
    message: string,
    public details?: unknown,
  ) {
    super(message);
    this.name = "AppError";
  }
}

export function errorHandler(error: FastifyError | Error, _req: FastifyRequest, reply: FastifyReply) {
  if (error instanceof AppError) {
    return reply.status(error.statusCode).send({
      data: null,
      error: {
        code: error.code,
        message: error.message,
        details: error.details ?? [],
      },
    });
  }

  if (error instanceof ZodError) {
    return reply.status(400).send({
      data: null,
      error: {
        code: "VALIDATION_ERROR",
        message: "Request validation failed",
        details: error.issues.map((i) => ({ path: i.path.join("."), message: i.message })),
      },
    });
  }

  const fastifyErr = error as FastifyError;
  const status = fastifyErr.statusCode && fastifyErr.statusCode >= 400 ? fastifyErr.statusCode : 500;

  if (status >= 500) {
    console.error("[server:error]", error);
  }

  return reply.status(status).send({
    data: null,
    error: {
      code: fastifyErr.code ?? "INTERNAL_ERROR",
      message: status >= 500 ? "Internal server error" : error.message,
      details: [],
    },
  });
}
