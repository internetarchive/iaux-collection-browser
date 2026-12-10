import { defineConfig } from 'vitest/config';

// Tests for the Node scripts in scripts/. The component tests run in the
// browser through web-test-runner, so vitest stays out of src/ and test/.
export default defineConfig({
  test: {
    include: ['scripts/tests/**/*.node.test.ts'],
    environment: 'node',
  },
});
