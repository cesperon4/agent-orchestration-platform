import type { LLMProvider } from "./provider.js";
import type { ChatMessage, LLMResponse, ToolSchema } from "./types.js";

export type OllamaProviderOptions = {
  baseUrl: string;
  model: string;
  fetchImpl?: typeof fetch;
};

type OllamaToolCall = {
  id?: string;
  function: {
    name: string;
    arguments: Record<string, unknown> | string;
  };
};

function parseToolArguments(
  args: Record<string, unknown> | string,
): Record<string, unknown> {
  if (typeof args === "string") {
    return JSON.parse(args) as Record<string, unknown>;
  }
  return args;
}

function toOllamaTools(tools?: ToolSchema[]) {
  if (!tools?.length) return undefined;

  return tools.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }));
}

function toOllamaMessages(messages: ChatMessage[]) {
  return messages.map((message) => {
    if (message.role === "tool") {
      return {
        role: "tool",
        content: message.content,
        tool_name: message.name,
      };
    }

    if (message.role === "assistant" && message.toolCalls?.length) {
      return {
        role: "assistant",
        content: message.content,
        tool_calls: message.toolCalls.map((call) => ({
          id: call.id,
          type: "function",
          function: {
            name: call.name,
            arguments: call.args,
          },
        })),
      };
    }

    return {
      role: message.role,
      content: message.content,
    };
  });
}

export class OllamaProvider implements LLMProvider {
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly fetchImpl: typeof fetch;

  constructor(options: OllamaProviderOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.model = options.model;
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  async chat(input: {
    messages: ChatMessage[];
    tools?: ToolSchema[];
  }): Promise<LLMResponse> {
    const response = await this.fetchImpl(`${this.baseUrl}/api/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        messages: toOllamaMessages(input.messages),
        stream: false,
        tools: toOllamaTools(input.tools),
      }),
    });

    if (!response.ok) {
      const body = await response.text();
      throw new Error(
        `Ollama chat failed: ${response.status} ${response.statusText} ${body}`,
      );
    }

    const json = (await response.json()) as {
      message?: {
        content?: string;
        tool_calls?: OllamaToolCall[];
      };
    };

    return {
      text: json.message?.content,
      toolCalls: json.message?.tool_calls?.map((call, index) => ({
        id: call.id ?? `call_${index}`,
        name: call.function.name,
        args: parseToolArguments(call.function.arguments),
      })),
    };
  }
}
