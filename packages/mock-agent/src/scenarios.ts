export const SCENARIOS = ['echo'] as const;

export type Scenario = (typeof SCENARIOS)[number];

export function describeScenarios(): string {
  return SCENARIOS.join(', ');
}
