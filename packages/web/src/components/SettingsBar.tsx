import type { SessionSetting } from '@agent-web-ui/shared';
import { ChevronIcon } from './icons.tsx';

interface SettingsBarProps {
  settings: SessionSetting[];
  error: string | null;
  disabled: boolean;
  onChange: (settingId: string, value: string) => void;
}

/** Compact pill selects for the session settings (model, mode, effort). */
export function SettingsBar({ settings, disabled, onChange }: Omit<SettingsBarProps, 'error'>) {
  if (settings.length === 0) return null;
  return (
    <div className="settings-bar">
      {settings.map((setting) => {
        const current = setting.options.find((o) => o.value === setting.currentValue);
        return (
          <span
            className={`pill${current?.unsafe === true ? ' pill-unsafe' : ''}`}
            key={setting.id}
          >
            <select
              id={`setting-${setting.id}`}
              data-testid={`setting-${setting.id}`}
              aria-label={setting.name}
              title={setting.name}
              value={setting.currentValue}
              disabled={disabled}
              onChange={(e) => {
                onChange(setting.id, e.target.value);
              }}
            >
              {current ? null : (
                <option value={setting.currentValue}>{setting.currentValue}</option>
              )}
              {setting.options.map((option) => (
                <option
                  key={option.value}
                  value={option.value}
                  title={option.description}
                  disabled={option.unsafe === true && option.value !== setting.currentValue}
                >
                  {option.name}
                </option>
              ))}
            </select>
            <ChevronIcon className="pill-chevron" size={12} />
          </span>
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
