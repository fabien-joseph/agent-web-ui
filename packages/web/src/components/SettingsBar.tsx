import type { SessionSetting } from '@agent-web-ui/shared';

interface SettingsBarProps {
  settings: SessionSetting[];
  error: string | null;
  disabled: boolean;
  onChange: (settingId: string, value: string) => void;
}

export function SettingsBar({ settings, error, disabled, onChange }: SettingsBarProps) {
  if (settings.length === 0 && error === null) return null;
  return (
    <div className="settings-bar">
      {settings.map((setting) => {
        const current = setting.options.find((o) => o.value === setting.currentValue);
        const selectId = `setting-${setting.id}`;
        return (
          <div className="setting" key={setting.id}>
            <label htmlFor={selectId}>{setting.name}</label>
            <select
              id={selectId}
              data-testid={selectId}
              aria-label={setting.name}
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
            {current?.unsafe === true ? (
              <span className="setting-warning" role="alert">
                ⚠ {current.name}: the agent may act without asking
              </span>
            ) : null}
          </div>
        );
      })}
      {error === null ? null : (
        <span className="setting-error" data-testid="setting-error">
          {error}
        </span>
      )}
    </div>
  );
}
