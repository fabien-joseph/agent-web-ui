import { describe, expect, it } from 'vitest';
import { describeScenarios } from './scenarios.js';

describe('scenarios', () => {
  it('lists available scenarios', () => {
    expect(describeScenarios()).toContain('echo');
  });
});
