// The model interface the chat loop depends on: messages of content blocks,
// tool use and tool results. It is provider-neutral; src/model/gemini.ts maps
// it to the Gemini API and src/model/mock.ts fakes it for free.

export type ContentBlock =
  | { text: string }
  | { image: { format: 'jpeg'; bytes: Uint8Array } }
  | {
      toolUse: {
        toolUseId: string;
        name: string;
        input: unknown;
        /** Opaque provider data that must be sent back unchanged (Gemini's thought signature). Never leaves the backend. */
        signature?: string;
      };
    }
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
export class ModelBusyError extends Error {
  override name = 'ModelBusyError';
}
