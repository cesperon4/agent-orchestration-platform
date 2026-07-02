import type { ChatMessage, LLMResponse, ToolSchema } from "./types.js";

export interface LLMProvider {
  chat(input: {
    messages: ChatMessage[];
    tools?: ToolSchema[];
  }): Promise<LLMResponse>;
}
