# MovieVibe

Каталог фильмов и сериалов (TMDB) с поиском раздач и потоковым просмотром через BitTorrent — без полной загрузки файла заранее.

Сервер качает и отдаёт поток. Клиенты только показывают интерфейс:

- браузер на этом же компьютере;
- браузер по LAN;
- Electron-приложение;
- **один APK** для смартфона и Android TV.

**Стек:** Node.js 20+ · Express · WebTorrent · React 19 · Vite · TypeScript · Tailwind CSS 4 · Electron · Capacitor 8

---

## Как это устроено

```
packages/
  server/    API, WebTorrent, стриминг, SSE
  web/       UI (Vite + React) — общий для всех клиентов
  desktop/   Electron
  mobile/    Capacitor: единый APK для телефона и Android TV
deploy/      Caddy и systemd для VPS
```

Данные лежат в `~/.movievibe` (`config.json`, `store.json`, `backups/`). Отдельная БД не нужна.

| Сервис        | Адрес по умолчанию  | Зачем                          |
|---------------|---------------------|--------------------------------|
| API / прод    | `127.0.0.1:7777`    | сервер и отдача UI             |
| Vite (dev)    | `5173`              | горячая перезагрузка UI        |
| Jackett (опц.)| `9117`              | дополнительные трекеры         |

На localhost API открыт без токена. Если сервер слушает всю сеть (`HOST=0.0.0.0`), обязателен `MOVIEVIBE_API_TOKEN`.

---

## Быстрый старт (этот компьютер)

Нужны Node 20+ и **ffmpeg** в `PATH` (или `FFMPEG_PATH`). Без ffmpeg прямой поток работает, remux / H.264 — нет. В Electron-установщике ffmpeg уже внутри.

```bash
npm install
copy .env.example .env
```

В `.env` вставьте **TMDB API Key v3** с [themoviedb.org/settings/api](https://www.themoviedb.org/settings/api) — не Read Access Token (JWT, начинается с `eyJ`).

```bash
npm run dev
```

- UI: http://127.0.0.1:5173
- API: http://127.0.0.1:7777/api/health

Один процесс (собранный UI + API):

```bash
npm run build
npm start
```

После правки `.env` сервер нужно перезапустить. Ключ TMDB можно задать и в Настройках.

---

## Домашняя сеть: телефон, планшет, ТВ

Телефон и Android TV **не качают торренты сами**. Они подключаются к серверу на ПК / NAS / VPS.

### 1. Сервер на компьютере

В `.env`:

```
TMDB_API_KEY=ваш-ключ
MOVIEVIBE_API_TOKEN=длинный-секрет
```

```bash
npm run build
npm run start:lan
```

Сервер слушает `0.0.0.0:7777`. В логе будет LAN-адрес, например `http://192.168.1.50:7777`.

Проверка с телефона в той же Wi‑Fi: открыть `http://192.168.1.50:7777/api/health` — JSON с `"ok": true`. Если не открывается, разрешите входящие на порт `7777` в брандмауэре Windows.

С браузера на другой машине: тот же URL, при входе — токен.

### 2. APK на телефон или Android TV

Один файл ставится и туда, и туда. Интерфейс сам выбирает режим (нижняя панель на телефоне, пульт на ТВ). В Настройках → Интерфейс можно переключить вручную.

**Сборка** (нужны JDK 21 и Android SDK, переменная `ANDROID_HOME`):

```bash
npm run bundle:apk:debug
```

Готовый файл:

`packages/mobile/android/app/build/outputs/apk/debug/app-debug.apk`

Release: `npm run bundle:apk` (подпись из `packages/mobile/android/app/release-signing.properties` или секретов CI). Без локального SDK APK собирает GitHub Actions: debug на каждый push, подписанный release — на тег `v*`.

**Установка на ТВ**

1. На приставке разрешите неизвестные источники / установку из файла.
2. Скопируйте APK на флешку или поставьте через ADB:

```bash
adb connect 192.168.1.XX:5555
adb install -r app-debug.apk
```

3. Откройте MovieVibe из списка приложений (на Android TV оно есть и в ряду Leanback).
4. Укажите адрес сервера: `192.168.1.50:7777` и ключ `MOVIEVIBE_API_TOKEN`. Либо нажмите «Найти сервер в сети».

**Пульт в плеере**

| Клавиша | Действие |
|---------|----------|
| OK / Play-Pause | пауза и воспроизведение |
| ← / → | перемотка ±30 с |
| ↓ | показать панель управления |
| Back | сначала скрыть оверлей, потом выход в каталог |

На телефоне: свайп слева — яркость, справа — громкость, двойной тап — ±10 с.

**Если не подключается**

- сервер запущен через `npm start`, а не `start:lan` — слушает только localhost;
- нет `MOVIEVIBE_API_TOKEN` или его не ввели в приложении;
- ПК и ТВ в разных сетях (гостевой Wi‑Fi, VPN);
- брандмауэр режет порт 7777.

---

## Десктоп (Electron)

```bash
npm run dev:desktop    # разработка: сервер + Vite + окно
npm run dist           # установщик в release/
```

Релиз в GitHub: `git tag v0.1.0 && git push origin v0.1.0` — Actions собирает NSIS / DMG / AppImage.

Установщик по умолчанию **не подписан**. Windows может показать SmartScreen: **Подробнее → Выполнить в любом случае**. Антивирус иногда режет UDP/DHT — тогда пиров не будет. Подпись: секреты `CSC_LINK` / `CSC_KEY_PASSWORD`.

---

## Docker / VPS

Постоянный сервер с диском. Serverless и чистый статический хостинг не подходят: нужны BitTorrent, ffmpeg и том.

```bash
# в .env обязательны TMDB_API_KEY и MOVIEVIBE_API_TOKEN
docker compose up -d --build
```

- порт `7777`, данные в volume `movievibe-data`;
- за Caddy/Nginx: `TRUST_PROXY=1`, пример — `deploy/Caddyfile`;
- без Docker: `deploy/movievibe.service`.

Healthcheck: `GET /api/health`. Бэкап конфига: при старте, раз в сутки, либо `npm run backup`.

---

## Скрипты

| Команда | Что делает |
|---------|------------|
| `npm run dev` | сервер + Vite |
| `npm run build` | UI → `packages/web/dist` |
| `npm start` | API + статика, только localhost |
| `npm run start:lan` | то же на `0.0.0.0` (нужен токен) |
| `npm run backup` | снимок `config.json` / `store.json` |
| `npm run typecheck` | проверка типов UI |
| `npm run dist` | установщик Electron → `release/` |
| `npm run dev:desktop` | сервер + Vite + окно Electron |
| `npm run build:mobile` | UI с CSP под LAN-сервер |
| `npm run sync:android` | копирует UI в Android-проект |
| `npm run bundle:apk:debug` | debug APK |
| `npm run bundle:apk` | release APK |
| `npm run open:android` | открыть проект в Android Studio |

---

## Переменные окружения

Полный список — в `.env.example`. Скопируйте в `.env`, не коммитьте.

| Переменная | Зачем |
|------------|--------|
| `TMDB_API_KEY` | каталог TMDB v3 |
| `MOVIEVIBE_API_TOKEN` | доступ с другой машины / ТВ / VPS |
| `PORT` / `HOST` | дефолт `7777` / `127.0.0.1` |
| `TRUST_PROXY` | `1` за Caddy/Nginx |
| `API_RATE_LIMIT` | лимит запросов к API с чужих IP |
| `MOVIEVIBE_DATA_DIR` | данные (дефолт `~/.movievibe`) |
| `MOVIEVIBE_DOWNLOAD_DIR` | файлы раздач |
| `MOVIEVIBE_BACKUP_DIR` | бэкапы |
| `FFMPEG_PATH` | если ffmpeg не в `PATH` |
| `VITE_API_TARGET` | куда Vite проксирует `/api` в dev |
| `JACKETT_URL` / `JACKETT_API_KEY` | опциональный индексатор |

Подпись Android CI: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, `ANDROID_KEY_PASSWORD`.

---

## Возможности

- Каталог TMDB: тренды, поиск, жанры, карточка тайтла, продолжить просмотр
- Источники: Torrentio, YTS, Pirate Bay, EZTV, RuTor, Jackett, импорт magnet / `.torrent`
- WebTorrent: выбор файла, пауза, лимиты скорости и места на диске
- Стрим с Range, remux / H.264 через ffmpeg, субтитры → VTT
- Живая статистика раздач (SSE), библиотека, история, подписки на сериалы
- Клиенты: браузер, Electron, APK для телефона и Android TV

---

## Лицензия и ответственность

Для личного и учебного использования. Каталог TMDB — метаданные, не фильмы. Соблюдайте законы своей страны и условия правообладателей.
