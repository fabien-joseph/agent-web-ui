import { defineConfig } from 'vitest/config';

// Node packages: only run sources (tsc also emits compiled tests into dist/).
const nodePackages = ['shared', 'mock-agent', 'server'];

export default defineConfig({
  test: {
    projects: [
      ...nodePackages.map((name) => ({
        test: {
          name,
          root: `packages/${name}`,
          include: ['src/**/*.test.ts'],
        },
      })),
      'packages/web',
    ],
  },
});
