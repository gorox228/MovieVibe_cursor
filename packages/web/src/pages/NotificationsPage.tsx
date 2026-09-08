import { Link } from 'react-router-dom'
import { Shell } from '../components/Shell'
import { MINIMAL_CHROME } from '../lib/catalog'
import { useTorrents } from '../lib/torrents-context'
import { formatRelative } from '../lib/format'

export function NotificationsPage() {
  const { notices, connected, markRead, removeNotice, clearNotices } = useTorrents()

  return (
    <Shell chrome={MINIMAL_CHROME}>
      <div className="catalog">
        <div className="catalog__toolbar">
          <div>
            <h1 className="catalog__heading">Уведомления</h1>
            <p className="catalog__sub">
              {connected
                ? 'Связь с клиентом есть. Здесь ошибки движка, мало места на диске, новые серии и завершённые раздачи. Список сохраняется после перезапуска.'
                : 'Нет связи с торрент-движком'}
            </p>
          </div>
          {notices.length ? (
            <div className="settings-actions">
              <button type="button" className="login-btn login-btn--ghost" onClick={() => void markRead()}>
                Прочитано
              </button>
              <button type="button" className="login-btn login-btn--ghost" onClick={() => void clearNotices()}>
                Очистить
              </button>
            </div>
          ) : null}
        </div>

        {notices.length === 0 ? (
          <p className="catalog__sub">Пока тихо — здесь появятся ошибки движка и завершённые загрузки.</p>
        ) : (
          <ul className="notice-list">
            {notices.map((notice) => (
              <li
                key={notice.id}
                className={`notice-row notice-row--${notice.kind}${notice.read ? ' is-read' : ''}`}
              >
                <span>
                  {notice.href ? <Link to={notice.href}>{notice.message}</Link> : notice.message}
                </span>
                <time>{formatRelative(notice.at)}</time>
                <button
                  type="button"
                  className="icon-btn"
                  onClick={() => void removeNotice(notice.id)}
                  aria-label="Удалить"
                >
                  ✕
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
    </Shell>
  )
}
