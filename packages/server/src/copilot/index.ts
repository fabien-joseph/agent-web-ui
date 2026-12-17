import type { SessionSetting } from '@agent-web-ui/shared';
import type { ModelPrices } from './copilot-catalog.js';

export { fetchCopilotPrices, isCopilotCommand, type ModelPrices } from './copilot-catalog.js';
export { fetchCopilotAccount } from './quota.js';

/** Adds the known token prices to the options of the model settings. */
export function withPrices(settings: SessionSetting[], prices: ModelPrices): SessionSetting[] {
  if (prices.size === 0) return settings;
  return settings.map((setting) =>
    setting.category !== 'model'
      ? setting
      : {
          ...setting,
          options: setting.options.map((option) => {
            const pricing = prices.get(option.value);
            return pricing ? { ...option, pricing } : option;
          }),
        },
  );
}
