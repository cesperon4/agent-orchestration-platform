import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z
    .enum(["development", "production", "test"])
    .default("development"),
  HOST: z.string().default("0.0.0.0"),
  AGENT_API_PORT: z.coerce.number().int().positive().default(3002),
  LOG_LEVEL: z
    .enum(["fatal", "error", "warn", "info", "debug", "trace", "silent"])
    .default("info"),
  DATABASE_URL: z.string().url().startsWith("postgresql"),
  ACWD_API_BASE_URL: z.string().url().default("http://localhost:3000/api/v1"),
  LLM_PROVIDER: z.enum(["ollama", "openai", "anthropic", "gemini"]).default("ollama"),
  LLM_MODEL: z.string().default("llama3.1:latest"),
  OLLAMA_BASE_URL: z.string().url().default("http://localhost:11434"),
  GEMINI_API_KEY: z.string().optional(),
  GEMINI_SYSTEM_INSTRUCTION: z.string().optional(),
});

export type Env = z.infer<typeof envSchema>;

export function loadEnv(
  source: NodeJS.ProcessEnv = process.env,
): Env {
  const parsed = envSchema.safeParse(source);

  if (!parsed.success) {
    const formatted = parsed.error.flatten().fieldErrors;
    console.error("Invalid environment variables:", formatted);
    process.exit(1);
  }

  return parsed.data;
}
