import { defineConfig } from 'vitest/config'
import react from '@vitejs/plugin-react'
import tsconfigPaths from 'vite-tsconfig-paths'

export default defineConfig({
  plugins: [tsconfigPaths(), react()],
  test: {
    coverage: {
      provider: 'v8',
      include: ['lib/auth/policy.ts', 'lib/credits/**/*.ts'],
      // Thin network adapter (Task 4), exercised by integration/e2e rather than unit branches.
      exclude: ['lib/credits/cloudinary-usage.ts'],
      thresholds: {
        'lib/auth/policy.ts': { branches: 100 },
        'lib/credits/**/*.ts': { branches: 100 },
      },
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'unit',
          include: ['tests/unit/**/*.test.{ts,tsx}'],
          environment: 'node',
        },
      },
      {
        extends: true,
        test: {
          name: 'integration',
          include: ['tests/integration/**/*.test.ts'],
          environment: 'node',
          setupFiles: ['tests/setup/integration.ts'],
          fileParallelism: false,
          testTimeout: 30000,
        },
      },
    ],
  },
})
