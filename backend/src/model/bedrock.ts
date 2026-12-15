import {
  BedrockRuntimeClient,
  ConverseCommand,
  type ContentBlock as BedrockBlock,
  type Message as BedrockMessage,
} from '@aws-sdk/client-bedrock-runtime';
import { ModelBusyError, type ContentBlock, type ConverseInput, type ModelClient } from './types';

// Amazon Bedrock adapter using the Converse API, which gives one request
// format (and native tool use) across Bedrock models. The model id is a
// config value: a cross-region inference profile such as us.amazon.nova-2-lite-v1:0.

function toBedrock(block: ContentBlock): BedrockBlock {
  if ('text' in block) return { text: block.text };
  if ('image' in block) return { image: { format: 'jpeg', source: { bytes: block.image.bytes } } };
  if ('toolUse' in block) {
    const { toolUseId, name, input } = block.toolUse;
    return { toolUse: { toolUseId, name, input: input as never } };
  }
  const { toolUseId, content, isError } = block.toolResult;
  return { toolResult: { toolUseId, content: [{ json: content as never }], status: isError ? 'error' : 'success' } };
}

function fromBedrock(block: BedrockBlock): ContentBlock | null {
  if (block.text !== undefined) return { text: block.text };
  if (block.toolUse) {
    return { toolUse: { toolUseId: block.toolUse.toolUseId!, name: block.toolUse.name!, input: block.toolUse.input } };
  }
  return null; // reasoning or other block types are not needed
}

export class BedrockModel implements ModelClient {
  private client = new BedrockRuntimeClient({});
  constructor(readonly modelId: string) {}

  async converse({ system, messages, tools, maxTokens }: ConverseInput) {
    try {
      const res = await this.client.send(
        new ConverseCommand({
          modelId: this.modelId,
          system: [{ text: system }],
          messages: messages.map((m) => ({ role: m.role, content: m.content.map(toBedrock) }) as BedrockMessage),
          // No tools (the summaries job) means plain text generation; Bedrock rejects an empty tool list.
          toolConfig: tools.length
            ? {
                tools: tools.map((t) => ({
                  toolSpec: { name: t.name, description: t.description, inputSchema: { json: t.inputSchema as never } },
                })),
                toolChoice: { auto: {} },
              }
            : undefined,
          // Low temperature: extraction should be consistent, not creative.
          inferenceConfig: { maxTokens, temperature: 0 },
        }),
      );
      const content = (res.output?.message?.content ?? []).map(fromBedrock).filter((b): b is ContentBlock => b !== null);
      return {
        message: { role: 'assistant' as const, content },
        stopReason: res.stopReason ?? 'unknown',
        usage: { inputTokens: res.usage?.inputTokens ?? 0, outputTokens: res.usage?.outputTokens ?? 0 },
      };
    } catch (err) {
      const name = (err as Error).name;
      if (name === 'ThrottlingException' || name === 'ServiceQuotaExceededException' || name === 'ServiceUnavailableException') {
        throw new ModelBusyError(name);
      }
      throw err;
    }
  }
}
