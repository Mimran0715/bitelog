import { config } from '../config';
import { getGeminiApiKey } from '../lib/secrets';
import { GeminiModel } from './gemini';
import { MockModel } from './mock';
import type { ModelClient } from './types';

let instance: ModelClient | undefined;

/** MODEL_PROVIDER=mock|gemini picks the implementation; the chat code never knows which. */
export function getModel(): ModelClient {
  instance ??= config.modelProvider === 'gemini' ? new GeminiModel(config.modelId, getGeminiApiKey) : new MockModel();
  return instance;
}

export function setModel(model: ModelClient) {
  instance = model;
}
