import type { PlaySource, VideoQuality } from '../lib/media'
import { formatEpisodeLabel } from '../lib/media'

function PickSelect({
  label,
  value,
  options,
  disabled,
  onChange
}: {
  label: string
  value: string
  options: { value: string; label: string }[]
  disabled?: boolean
  onChange: (value: string) => void
}) {
  const list = options.some((item) => item.value === value)
    ? options
    : [{ value, label: value || '—' }, ...options]
  return (
    <label className="player__pick">
      <span className="player__pick-label">{label}</span>
      <select
        className="player__select player__select--pick"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value)}
      >
        {list.map((item) => (
          <option key={item.value} value={item.value}>
            {item.label}
          </option>
        ))}
      </select>
    </label>
  )
}

export function PlayerPicks({
  dubs,
  qualities,
  seasons,
  episodes,
  dubKey,
  dubLabel,
  quality,
  season,
  episode,
  showTv,
  disabled,
  onDub,
  onQuality,
  onSeason,
  onEpisode
}: {
  dubs: PlaySource[]
  qualities: PlaySource[]
  seasons: number[]
  episodes: PlaySource[]
  dubKey: string
  dubLabel: string
  quality: VideoQuality | null
  season: number | null
  episode: number | null
  showTv: boolean
  disabled?: boolean
  onDub: (key: string) => void
  onQuality: (quality: VideoQuality) => void
  onSeason: (season: number) => void
  onEpisode: (episode: number) => void
}) {
  const dubOptions = dubs.map((item) => ({ value: item.hint.dubKey, label: item.hint.dubLabel }))
  if (!dubOptions.some((item) => item.value === dubKey)) {
    dubOptions.unshift({ value: dubKey || 'default', label: dubLabel || 'По умолчанию' })
  }
  if (!dubOptions.length) dubOptions.push({ value: 'default', label: 'По умолчанию' })

  const qualityOptions = qualities
    .map((item) => item.hint.quality)
    .filter((item): item is VideoQuality => Boolean(item))
    .map((item) => ({ value: item, label: item }))
  if (quality && !qualityOptions.some((item) => item.value === quality)) {
    qualityOptions.unshift({ value: quality, label: quality })
  }
  if (!qualityOptions.length) qualityOptions.push({ value: '1080p', label: '1080p' })

  const seasonOptions = (seasons.length ? seasons : season != null ? [season] : [1]).map((value) => ({
    value: String(value),
    label: `Сезон ${value}`
  }))

  return (
    <div className="player__picks">
      <PickSelect
        label="Озвучка"
        value={dubKey || 'default'}
        options={dubOptions}
        disabled={disabled}
        onChange={onDub}
      />
      <PickSelect
        label="Качество"
        value={quality || qualityOptions[0].value}
        options={qualityOptions}
        disabled={disabled}
        onChange={(value) => onQuality(value as VideoQuality)}
      />

      {showTv ? (
        <>
          <PickSelect
            label="Сезон"
            value={String(season ?? seasonOptions[0]?.value ?? 1)}
            options={seasonOptions}
            disabled={disabled}
            onChange={(value) => onSeason(Number(value))}
          />

          <div className="player__pick player__pick--episodes">
            <span className="player__pick-label">Серия</span>
            {episodes.length > 16 ? (
              <select
                className="player__select player__select--pick"
                value={episode ?? ''}
                disabled={disabled}
                onChange={(event) => onEpisode(Number(event.target.value))}
              >
                {episodes.map((item) => (
                  <option key={item.hint.episode!} value={item.hint.episode!}>
                    {formatEpisodeLabel(item.hint.season || season || 1, item.hint.episode!)}
                  </option>
                ))}
              </select>
            ) : (
              <div className="player__episodes">
                {(episodes.length
                  ? episodes
                  : [
                      {
                        hint: { episode: episode || 1, season: season || 1 }
                      } as PlaySource
                    ]
                ).map((item) => {
                  const num = item.hint.episode || 1
                  const on = num === episode
                  return (
                    <button
                      key={num}
                      type="button"
                      className={`player__ep${on ? ' player__ep--on' : ''}`}
                      disabled={disabled}
                      onClick={() => onEpisode(num)}
                    >
                      {num}
                    </button>
                  )
                })}
              </div>
            )}
          </div>
        </>
      ) : null}
    </div>
  )
}
