import type { LLMProvider } from "./provider.js";
import { GeminiProvider } from "./gemini.js";
import { OllamaProvider } from "./ollama.js";
import { GoogleGenAI } from "@google/genai";

export type LLMEnv = {
  LLM_PROVIDER?: string;
  LLM_MODEL?: string;
  OLLAMA_BASE_URL?: string;
  GEMINI_API_KEY?: string;
  GEMINI_SYSTEM_INSTRUCTION?: string;
};

export function createLLMProvider(env: LLMEnv = process.env): LLMProvider {
  const provider = env.LLM_PROVIDER ?? "ollama";

  switch (provider) {
    case "ollama":
      return new OllamaProvider({
        baseUrl: env.OLLAMA_BASE_URL ?? "http://localhost:11434",
        model: env.LLM_MODEL ?? "llama3.1",
      });
    case "gemini": {
      const apiKey = env.GEMINI_API_KEY;
      if (!apiKey) {
        throw new Error("GEMINI_API_KEY is required when LLM_PROVIDER=gemini");
      }

      return new GeminiProvider(new GoogleGenAI({ apiKey }), {
        model: env.LLM_MODEL ?? "gemini-2.5-flash",
        systemInstruction:
          env.GEMINI_SYSTEM_INSTRUCTION ??
          "You are a helpful assistant with access to tools.",
      });
    }
    default:
      throw new Error(`Unsupported LLM provider: ${provider}`);
  }
}
