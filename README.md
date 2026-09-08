# MovieVibe

Десктопно-ориентированное приложение для просмотра фильмов и сериалов через BitTorrent: каталог (TMDB), поиск раздач и потоковое воспроизведение без предварительной полной загрузки.

**Стек:** Node.js 20+ · Express · WebTorrent · React 19 · Vite · TypeScript · Tailwind CSS 4 · TanStack Query

---

## Структура

```
packages/
  server/    # @movievibe/server  — API, WebTorrent, стриминг, SSE
  web/       # @movievibe/web     — UI (Vite + React)
  desktop/   # @movievibe/desktop — Electron-оболочка, electron-builder
deploy/      # Caddyfile и unit systemd для VPS
```

Данные хранятся локально в `~/.movievibe` (`config.json`, `store.json`, `backups/`). Отдельный сервер БД не нужен: запись атомарная, бэкапы крутятся сами.

| Сервис        | Порт (по умолчанию) | Примечание                          |
|---------------|---------------------|-------------------------------------|
| API / прод    | `127.0.0.1:7777`    | `HOST`, `PORT`                      |
| Vite (dev)    | `5173`              | прокси `/api` → сервер              |
| Jackett (опц.)| `9117`              | внешний индексатор трекеров         |

---

## Быстрый старт

```bash
npm install
copy .env.example .env
# вставьте TMDB API Key (v3) в .env — не Read Access Token
npm run dev
```

- UI: http://127.0.0.1:5173  
- Health: http://127.0.0.1:7777/api/health  

Прод-режим локально (один процесс: API + статика):

```bash
npm run build
npm start
```

Нужен **ffmpeg** в `PATH` (или `FFMPEG_PATH`) для remux/транскода в режиме `npm start` без Electron. Десктоп-установщик (`npm run dist`) кладёт ffmpeg внутрь приложения. Без `TMDB_API_KEY` каталог не откроется — в десктопе ключ вводится на первом запуске, в серверном режиме задайте его в `.env` или в Настройках. Скопируйте `.env.example` → `.env` в корне репозитория и вставьте **API Key** с [настроек TMDB](https://www.themoviedb.org/settings/api) (не Read Access Token). После правки `.env` перезапустите сервер.

### Скрипты

| Команда              | Описание                                       |
|----------------------|------------------------------------------------|
| `npm run dev`        | сервер + Vite                                  |
| `npm run build`      | сборка `packages/web/dist`                     |
| `npm start`          | запуск сервера (отдаёт `web/dist`, если есть)  |
| `npm run start:lan`  | то же, но `HOST=0.0.0.0` (нужен токен)         |
| `npm run backup`     | снимок `config.json` / `store.json`            |
| `npm run typecheck`  | проверка типов (workspace web)                 |
| `npm run dist`       | сборка UI + установщик Electron в `release/`   |
| `npm run dev:desktop`| сервер + Vite + окно Electron                  |

### Переменные окружения

| Переменная              | Назначение                                      |
|-------------------------|-------------------------------------------------|
| `TMDB_API_KEY`          | ключ TMDB v3 в `.env` (можно сохранить и через настройки) |
| `MOVIEVIBE_API_TOKEN`   | ключ доступа, обязателен если `HOST` не localhost |
| `PORT` / `HOST`         | порт и адрес бинда (дефолт `7777` / `127.0.0.1`) |
| `TRUST_PROXY`           | `1` за Caddy/Nginx — реальный IP и Secure-cookie |
| `API_RATE_LIMIT`        | лимит запросов к API с чужих IP (в минуту)      |
| `MOVIEVIBE_DATA_DIR`    | каталог данных (дефолт `~/.movievibe`)          |
| `MOVIEVIBE_DOWNLOAD_DIR`| каталог загрузок                                |
| `MOVIEVIBE_BACKUP_DIR`  | куда писать бэкапы (дефолт `<data>/backups`)    |
| `FFMPEG_PATH`           | путь к ffmpeg                                   |
| `VITE_API_TARGET`       | цель прокси Vite в dev                          |

---

## Возможности

- Каталог TMDB: тренды, списки, поиск, жанры, карточка тайтла, продолжить просмотр  
- Источники раздач: Torrentio, YTS, Pirate Bay, EZTV, RuTor, Jackett (опционально), импорт magnet / .torrent  
- WebTorrent: добавление, выбор файла, пауза/возобновление, удаление  
- Стриминг с Range-запросами, remux через ffmpeg (в установщике — в комплекте), субтитры → VTT  
- SSE со статистикой торрентов, локальная библиотека, история, подписки на сериалы  
- Первый запуск: дисклеймер, мастер TMDB, опциональный Jackett  
- Лимиты: скорость, число активных раздач, минимальное свободное место  
- Auth-токен для LAN/VPS, rate limit, healthcheck, ротация бэкапов  

UI: каталог, карточка тайтла (выбор серии до старта), настройки (TMDB/Jackett/лимиты/статус), загрузки, плеер, уведомления.

### Windows SmartScreen

Установщик по умолчанию **не подписан** (пока в CI нет `CSC_LINK`). Windows может показать «Система Windows защитила ваш компьютер». Нажмите **Подробнее** → **Выполнить в любом случае**. Антивирус иногда режет UDP/DHT — тогда пиров не будет.

---

## Роадмап по деплою

MovieVibe — долгоживущий Node-процесс с диском, BitTorrent и ffmpeg. **Serverless / Vercel / чистый статический хостинг не подходят.** Цель — сначала стабильный self-host, затем десктопная сборка.

### Фаза 0 — Готовность к выкладке

- [x] Монорепо: server + web, `npm run build` + `npm start`  
- [x] Прод: Express отдаёт `packages/web/dist` и `/api/*`  
- [x] `.env.example` с обязательными переменными  
- [x] Закрыть публичный API: bind на `127.0.0.1` по умолчанию; вне localhost нужен `MOVIEVIBE_API_TOKEN`  
- [x] UI: Settings (TMDB/Jackett), Downloads, плеер привязан к `/api/stream` и `/api/transcode`  

### Фаза 1 — Локальный «single binary» / LAN

Цель: один хост в домашней сети или на своей машине.

```bash
npm run build
# в .env: MOVIEVIBE_API_TOKEN=длинный-секрет  и TMDB_API_KEY=...
npm run start:lan
```

1. Установить ffmpeg (для `npm start` без Electron; в NSIS/DMG/AppImage он уже внутри), выделить диск под `MOVIEVIBE_DOWNLOAD_DIR`.  
2. (Опц.) Jackett рядом, URL/API key в настройках.  
3. С другой машины открыть `http://<LAN-IP>:7777` и ввести токен.  
4. Firewall: пускать только свою подсеть; лучше через VPN.  

**Критерий готовности:** каталог TMDB, добавление торрента, воспроизведение в браузере по LAN.

### Фаза 2 — Self-host на VPS

Цель: постоянный сервер (Docker / systemd), не PaaS без диска и UDP.

```bash
# в .env обязателен MOVIEVIBE_API_TOKEN
docker compose up -d --build
```

1. `Dockerfile`: Node 20, ffmpeg, multi-stage `npm ci && npm run build`.  
2. Volumes: `/data` → `MOVIEVIBE_DATA_DIR` и загрузки.  
3. `HOST=0.0.0.0`, проброс `7777`; reverse proxy — `deploy/Caddyfile` (TLS).  
4. Без Docker: `deploy/movievibe.service` + `TRUST_PROXY=1`.  
5. Лимиты: диск и число раздач в настройках; `API_RATE_LIMIT` на API.  
6. Healthcheck: `GET /api/health`.  
7. Бэкап: при старте и раз в сутки в `<data>/backups`, либо `npm run backup`.  

**Не делать:** деплой на ephemeral/serverless без постоянного тома и исходящего BitTorrent-трафика.

**Критерий готовности:** стабильный стрим 24/7, рестарт без потери конфига, доступ только для доверенных пользователей.

### Фаза 3 — Electron-десктоп (основной продуктовый путь)

Цель: установщик под Windows/macOS/Linux; бэкенд внутри приложения.

1. [x] `@movievibe/desktop`, `dev:desktop` / `dist`.  
2. [x] Стартовать server из main-процесса, ждать `MOVIEVIBE_READY`.  
3. [x] `MOVIEVIBE_DATA_DIR` → `app.getPath('userData')`.  
4. [x] UI: `HashRouter` + `base: './'` (уже заложено под `file://`).  
5. [x] electron-builder → артефакты в `release/`.  
6. [x] CI: `.github/workflows/ci.yml` (typecheck + build) и `release.yml` (установщики на тег `v*`).  

Релиз: `git tag v0.1.0 && git push origin v0.1.0`. GitHub Actions собирает NSIS / DMG / AppImage и публикует в Releases.

**Критерий готовности:** `npm run dist` даёт установщик; пользователь открывает приложение без ручного Node.

### Фаза 4 — Усиление продакшена

- [x] Auth / токены для удалённого API: cookie (Secure за HTTPS), logout, rate limit на вход  
- [x] Надёжный JSON-store: атомарная запись + ротация бэкапов (без отдельного Postgres/SQLite — так проще паковать Electron)  
- [x] Мониторинг: JSON-логи, `/api/status`, алерты по диску и лимиту раздач в уведомлениях  
- [x] Автообновления Electron через GitHub Releases (`electron-updater`)  
- Подпись билдов: задайте `CSC_LINK` / `CSC_KEY_PASSWORD` в секретах CI; без них сборка unsigned (`CSC_IDENTITY_AUTO_DISCOVERY=false`)  
- Лёгкий публичный каталог без торрент-движка — только если появится SaaS-сценарий  

---

## Рекомендуемый порядок

```
Фаза 0 (закрыть пробелы)
    → Фаза 1 (LAN / своя машина)     # npm run start:lan
    → Фаза 3 (Electron)              # главный канал дистрибуции
    → Фаза 2 (VPS)                   # docker compose / Caddy, если нужен always-on
    → Фаза 4 (безопасность и ops)
```

Для личного использования достаточно **Фазы 1**. Для раздачи друзьям/пользователям — **Фаза 3**. Публичный VPS без `MOVIEVIBE_API_TOKEN` процесс не стартует.

---

## Лицензия и ответственность

Проект для личного/образовательного использования. Соблюдайте законы своей страны и условия трекеров/правообладателей. Авторы не поощряют нарушение авторских прав.
