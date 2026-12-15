// The model interface the chat loop depends on. It mirrors the shape of the
// Bedrock Converse API (messages of content blocks, tool use, tool results), so
// the Bedrock adapter is thin and another provider would be one more adapter.

export type ContentBlock =
  | { text: string }
  | { image: { format: 'jpeg'; bytes: Uint8Array } }
  | { toolUse: { toolUseId: string; name: string; input: unknown } }
  | { toolResult: { toolUseId: string; content: unknown; isError?: boolean } };

export type Message = { role: 'user' | 'assistant'; content: ContentBlock[] };

export type ToolSpec = {
  name: string;
  description: string;
  /** JSON Schema for the tool's input. */
  inputSchema: Record<string, unknown>;
};

export type ConverseInput = {
  system: string;
  messages: Message[];
  tools: ToolSpec[];
  maxTokens: number;
};

export type ConverseOutput = {
  message: Message;
  stopReason: string;
  usage?: { inputTokens: number; outputTokens: number };
};

export interface ModelClient {
  readonly modelId: string;
  converse(input: ConverseInput): Promise<ConverseOutput>;
}

/** Thrown by adapters when the provider is throttling or out of quota. */
export class ModelBusyError extends Error {}
