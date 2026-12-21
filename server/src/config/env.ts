import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  PORT: z.coerce.number().default(4000),
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  DATABASE_URL: z
    .string()
    .default("postgresql://foundersintel:foundersintel_dev_password@localhost:5433/foundersintel?schema=public"),
  REDIS_URL: z.string().default("redis://localhost:6379"),
  JWT_ACCESS_SECRET: z
    .string()
    .min(16)
    .default("dev_access_secret_change_in_production_min_32_chars"),
  JWT_REFRESH_SECRET: z
    .string()
    .min(16)
    .default("dev_refresh_secret_change_in_production_min_32_chars"),
  JWT_ACCESS_EXPIRES_IN: z.string().default("15m"),
  JWT_REFRESH_EXPIRES_DAYS: z.coerce.number().default(7),
  SMTP_HOST: z.string().default("localhost"),
  SMTP_PORT: z.coerce.number().default(1025),
  SMTP_FROM: z.string().default("noreply@foundersintel.local"),
  STORAGE_DRIVER: z.enum(["local"]).default("local"),
  UPLOAD_DIR: z.string().default("./uploads"),
  AI_PROVIDER: z.enum(["ollama", "gemini", "groq"]).default("ollama"),
  OLLAMA_BASE_URL: z.string().default("http://127.0.0.1:11434"),
  OLLAMA_CHAT_MODEL: z.string().default("llama3.2:3b"),
  OLLAMA_REASONING_MODEL: z.string().default("qwen2.5:3b"),
  OLLAMA_EMBEDDING_MODEL: z.string().default("nomic-embed-text"),
  GEMINI_API_KEY: z.string().optional().default(""),
  GEMINI_MODEL: z.string().default("gemini-2.5-flash"),
  GEMINI_EMBEDDING_MODEL: z.string().default("text-embedding-004"),
  GROQ_API_KEY: z.string().optional().default(""),
  BILLING_PROVIDER: z.enum(["sandbox", "stripe", "razorpay"]).default("sandbox"),
  BILLING_WEBHOOK_SECRET: z.string().default("dev_webhook_secret_change_in_production"),
});

export const env = envSchema.parse(process.env);
