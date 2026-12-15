import { defineConfig } from 'vitest/config';

// Tests run fully offline: in-memory data, in-memory photos, mock model.
export default defineConfig({
  test: {
    env: { DATA_STORE: 'memory', PHOTO_STORE: 'memory', MODEL_PROVIDER: 'mock', TZ: 'UTC' },
  },
});
