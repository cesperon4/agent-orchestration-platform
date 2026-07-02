import type { ChatMessage, LLMResponse, ToolSchema } from "./types.js";
import type { LLMProvider } from "./provider.js";
import { GoogleGenAI } from "@google/genai";

export type GeminiProviderOptions = {
  model: string;
  systemInstruction: string;
};

type GeminiContent = {
  role: "user" | "model";
  parts: Array<{
    text?: string;
    functionCall?: {
      id?: string;
      name: string;
      args?: Record<string, unknown>;
    };
    functionResponse?: {
      id?: string;
      name?: string;
      response: Record<string, unknown>;
    };
  }>;
};

function toGeminiTools(tools?: ToolSchema[]) {
  if (!tools?.length) return undefined;

  return [
    {
      functionDeclarations: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        parametersJsonSchema: tool.parameters,
      })),
    },
  ];
}

function parseToolResult(content: string): Record<string, unknown> {
  return JSON.parse(content) as Record<string, unknown>;
}

function toGeminiMessage(message: ChatMessage): GeminiContent | null {
  if (message.role === "system") {
    return null;
  }

  if (message.role === "tool") {
    return {
      role: "user",
      parts: [
        {
          functionResponse: {
            id: message.toolCallId,
            name: message.name,
            response: parseToolResult(message.content),
          },
        },
      ],
    };
  }

  if (message.role === "assistant") {
    const parts: GeminiContent["parts"] = [];

    if (message.content) {
      parts.push({ text: message.content });
    }

    for (const call of message.toolCalls ?? []) {
      parts.push({
        functionCall: {
          id: call.id,
          name: call.name,
          args: call.args,
        },
      });
    }

    return parts.length > 0 ? { role: "model", parts } : null;
  }

  return {
    role: "user",
    parts: [{ text: message.content }],
  };
}

function toGeminiMessages(messages: ChatMessage[]): GeminiContent[] {
  return messages
    .map(toGeminiMessage)
    .filter((content): content is GeminiContent => content !== null);
}

function fromGeminiResponse(response: {
  text?: string;
  functionCalls?: Array<{
    id?: string;
    name?: string;
    args?: Record<string, unknown>;
  }>;
}): LLMResponse {
  const functionCalls = response.functionCalls?.filter(
    (call): call is { id?: string; name: string; args?: Record<string, unknown> } =>
      Boolean(call.name),
  );

  if (!functionCalls?.length) {
    return { text: response.text };
  }

  return {
    text: response.text,
    toolCalls: functionCalls.map((call, index) => ({
      id: call.id ?? `call_${index}`,
      name: call.name,
      args: call.args ?? {},
    })),
  };
}

export class GeminiProvider implements LLMProvider {
  private readonly model: string;
  private readonly systemInstruction: string;

  constructor(
    private readonly ai: GoogleGenAI,
    options: GeminiProviderOptions,
  ) {
    this.model = options.model;
    this.systemInstruction = options.systemInstruction;
  }

  async chat(input: {
    messages: ChatMessage[];
    tools?: ToolSchema[];
  }): Promise<LLMResponse> {
    try {
      const response = await this.ai.models.generateContent({
        model: this.model,
        contents: toGeminiMessages(input.messages),
        config: {
          systemInstruction: this.systemInstruction,
          tools: toGeminiTools(input.tools),
        },
      });

      return fromGeminiResponse(response);
    } catch (error) {
      throw new Error(
        `Gemini request failed: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
