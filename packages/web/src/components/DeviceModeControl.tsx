import { useDeviceMode, type DeviceModePreference } from '../lib/device-mode'

const OPTIONS: Array<{ value: DeviceModePreference; label: string; hint: string }> = [
  { value: 'auto', label: 'Авто', hint: 'определять по устройству' },
  { value: 'tv', label: 'ТВ', hint: '10-foot UI, навигация пультом' },
  { value: 'mobile', label: 'Телефон', hint: 'нижняя панель, жесты' },
  { value: 'desktop', label: 'Десктоп', hint: 'мышь и клавиатура' }
]

/** Ручное переключение режима — страховка, если автоопределение промахнулось. */
export function DeviceModeControl() {
  const { preference, setPreference, mode } = useDeviceMode()

  return (
    <>
      <p className="settings-note">
        Сейчас активен режим: <strong>{OPTIONS.find((item) => item.value === mode)?.label || mode}</strong>.
      </p>
      <div className="device-mode__grid">
        {OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={`device-mode__option${preference === option.value ? ' device-mode__option--active' : ''}`}
            onClick={() => setPreference(option.value)}
            aria-pressed={preference === option.value}
          >
            <span className="device-mode__label">{option.label}</span>
            <span className="device-mode__hint">{option.hint}</span>
          </button>
        ))}
      </div>
    </>
  )
}
