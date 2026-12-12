import type { SessionSetting } from '@agent-web-ui/shared';
import { Select } from './Select.tsx';

interface SettingsBarProps {
  settings: SessionSetting[];
  error: string | null;
  disabled: boolean;
  onChange: (settingId: string, value: string) => void;
}

/** Compact pill dropdowns for the session settings (model, mode, effort). */
export function SettingsBar({ settings, disabled, onChange }: Omit<SettingsBarProps, 'error'>) {
  if (settings.length === 0) return null;
  return (
    <div className="settings-bar">
      {settings.map((setting) => {
        const current = setting.options.find((o) => o.value === setting.currentValue);
        const hint = [
          setting.name,
          current?.name ?? setting.currentValue,
          current?.pricing ? undefined : current?.cost,
        ]
          .filter((part) => part !== undefined)
          .join(' · ');
        return (
          <Select
            key={setting.id}
            testId={`setting-${setting.id}`}
            label={setting.name}
            tooltip={hint}
            className={`pill${current?.unsafe === true ? ' pill-unsafe' : ''}`}
            value={setting.currentValue}
            disabled={disabled}
            options={setting.options.map((option) => ({
              value: option.value,
              name: option.name,
              description: option.description,
              cost: option.cost,
              pricing: option.pricing,
              disabled: option.unsafe === true && option.value !== setting.currentValue,
            }))}
            onChange={(value) => {
              onChange(setting.id, value);
            }}
          />
        );
      })}
    </div>
  );
}

/** Unsafe-mode warning and the last setting error; shown above the composer. */
export function SettingsNotices({ settings, error }: Pick<SettingsBarProps, 'settings' | 'error'>) {
  const unsafe = settings
    .map((s) => s.options.find((o) => o.value === s.currentValue))
    .filter((o) => o?.unsafe === true);
  if (unsafe.length === 0 && error === null) return null;
  return (
    <div className="settings-notices">
      {unsafe.map((option) => (
        <span className="setting-warning" role="alert" key={option?.value}>
          ⚠ {option?.name}: the agent may act without asking
        </span>
      ))}
      {error === null ? null : (
        <span className="setting-error" data-testid="setting-error">
          {error}
        </span>
      )}
    </div>
  );
}
