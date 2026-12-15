import { config } from '../config';
import { BedrockModel } from './bedrock';
import { MockModel } from './mock';
import type { ModelClient } from './types';

let instance: ModelClient | undefined;

/** MODEL_PROVIDER=mock|bedrock picks the implementation; the chat code never knows which. */
export function getModel(): ModelClient {
  instance ??= config.modelProvider === 'bedrock' ? new BedrockModel(config.modelId) : new MockModel();
  return instance;
}

export function setModel(model: ModelClient) {
  instance = model;
}
