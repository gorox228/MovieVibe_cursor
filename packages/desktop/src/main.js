import { createRequire } from 'node:module'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { fork } from 'node:child_process'
import { app, BrowserWindow, Notification, dialog, ipcMain, nativeImage, shell } from 'electron'

const require = createRequire(import.meta.url)
const here = path.dirname(fileURLToPath(import.meta.url))
const isDev = !app.isPackaged
const APP_USER_MODEL_ID = 'app.movievibe.desktop'

if (process.platform === 'win32') {
  app.setAppUserModelId(APP_USER_MODEL_ID)
}

let mainWindow = null
let serverProcess = null

function resolveServerEntry() {
  try {
    return require.resolve('@movievibe/server')
  } catch {
    return path.resolve(here, '../../server/src/index.js')
  }
}

function resolveWebDist() {
  if (app.isPackaged) return path.join(process.resourcesPath, 'web', 'dist')
  return path.resolve(here, '../../web/dist')
}

function resolveFfmpegPath() {
  const name = process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg'
  const candidates = [
    process.env.FFMPEG_PATH,
    app.isPackaged ? path.join(process.resourcesPath, 'ffmpeg', name) : null,
    path.join(here, '../resources/ffmpeg', name)
  ].filter(Boolean)
  for (const candidate of candidates) {
    if (fs.existsSync(candidate)) return candidate
  }
  return process.env.FFMPEG_PATH || 'ffmpeg'
}

function startServer() {
  return new Promise((resolve, reject) => {
    const serverEntry = resolveServerEntry()
    const env = {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      HOST: '127.0.0.1',
      PORT: '0',
      FFMPEG_PATH: resolveFfmpegPath(),
      MOVIEVIBE_DATA_DIR: app.getPath('userData'),
      MOVIEVIBE_DOWNLOAD_DIR: path.join(app.getPath('userData'), 'downloads'),
      MOVIEVIBE_WEB_DIST: resolveWebDist()
    }

    const child = fork(serverEntry, [], {
      execPath: process.execPath,
      env,
      stdio: ['ignore', 'pipe', 'pipe', 'ipc']
    })
    serverProcess = child

    let settled = false
    const fail = (error) => {
      if (settled) return
      settled = true
      reject(error)
    }

    const onChunk = (buf, stream) => {
      const text = buf.toString()
      stream.write(text)
      const match = text.match(/MOVIEVIBE_READY (\d+)/)
      if (match && !settled) {
        settled = true
        resolve(Number(match[1]))
      }
    }

    child.stdout?.on('data', (buf) => onChunk(buf, process.stdout))
    child.stderr?.on('data', (buf) => onChunk(buf, process.stderr))
    child.on('error', fail)
    child.on('exit', (code, signal) => {
      serverProcess = null
      fail(new Error(`Сервер завершился (code=${code}, signal=${signal})`))
    })

    setTimeout(() => fail(new Error('Сервер не прислал MOVIEVIBE_READY за 30 с')), 30_000)
  })
}

async function stopServer() {
  const child = serverProcess
  serverProcess = null
  if (!child || child.killed) return
  await new Promise((resolve) => {
    const done = () => resolve()
    child.once('exit', done)
    try {
      child.send('shutdown')
    } catch {
      child.kill()
    }
    setTimeout(() => {
      if (!child.killed) child.kill()
      done()
    }, 4000)
  })
}

function resolveAppIcon() {
  const names = process.platform === 'win32' ? ['icon.ico', 'icon.png'] : ['icon.png', 'icon.ico']
  const dirs = [
    app.isPackaged ? process.resourcesPath : null,
    path.join(here, '../resources')
  ].filter(Boolean)
  for (const dir of dirs) {
    for (const name of names) {
      const candidate = path.join(dir, name)
      if (fs.existsSync(candidate)) return candidate
    }
  }
  return undefined
}

function quoteWinPath(value) {
  return `"${String(value).replaceAll('"', '\\"')}"`
}

function loadAppIconImage(iconPath) {
  if (!iconPath) return undefined
  const image = nativeImage.createFromPath(iconPath)
  return image.isEmpty() ? undefined : image
}

function ensureWindowsStartMenuShortcut(iconPath) {
  if (process.platform !== 'win32' || !iconPath) return
  const programs = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs')
  fs.mkdirSync(programs, { recursive: true })
  const lnk = path.join(programs, 'MovieVibe.lnk')
  const details = {
    target: process.execPath,
    cwd: app.isPackaged ? path.dirname(process.execPath) : app.getAppPath(),
    args: app.isPackaged ? '' : quoteWinPath(app.getAppPath()),
    description: 'MovieVibe',
    icon: iconPath,
    iconIndex: 0,
    appUserModelId: APP_USER_MODEL_ID
  }
  try {
    const operation = fs.existsSync(lnk) ? 'update' : 'create'
    const ok = shell.writeShortcutLink(lnk, operation, details)
    if (!ok) shell.writeShortcutLink(lnk, 'replace', details)
  } catch (err) {
    console.warn('[movievibe] shortcut', err instanceof Error ? err.message : err)
  }
}

function applyWindowIcon(win, iconPath) {
  const image = loadAppIconImage(iconPath)
  if (image) {
    win.setIcon(image)
    if (process.platform === 'darwin' && app.dock) app.dock.setIcon(image)
  }
  if (process.platform !== 'win32' || !iconPath) return
  try {
    win.setAppDetails({
      appId: APP_USER_MODEL_ID,
      appIconPath: iconPath,
      appIconIndex: 0,
      relaunchDisplayName: 'MovieVibe',
      relaunchCommand: app.isPackaged
        ? quoteWinPath(process.execPath)
        : `${quoteWinPath(process.execPath)} ${quoteWinPath(app.getAppPath())}`
    })
  } catch (err) {
    console.warn('[movievibe] setAppDetails', err instanceof Error ? err.message : err)
  }
}

function createWindow(iconPath) {
  const iconImage = loadAppIconImage(iconPath)
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#121212',
    autoHideMenuBar: true,
    show: false,
    icon: iconImage || iconPath,
    webPreferences: {
      preload: path.join(here, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

  applyWindowIcon(win, iconPath)

  win.webContents.setWindowOpenHandler(({ url }) => {
    shell.openExternal(url)
    return { action: 'deny' }
  })

  win.once('ready-to-show', () => win.show())
  return win
}

async function loadApp(win) {
  if (isDev) {
    await win.loadURL('http://127.0.0.1:5173')
    return
  }
  await win.loadURL(
    'data:text/html;charset=utf-8,' +
      encodeURIComponent(
        '<html><body style="margin:0;background:#121212;color:#888;font-family:Segoe UI,sans-serif;display:flex;align-items:center;justify-content:center;height:100%">MovieVibe…</body></html>'
      )
  )
  const port = await startServer()
  await win.loadURL(`http://127.0.0.1:${port}`)
}

async function setupAutoUpdate() {
  if (isDev) return
  try {
    const { autoUpdater } = await import('electron-updater')
    autoUpdater.autoDownload = true
    autoUpdater.autoInstallOnAppQuit = true
    autoUpdater.on('error', (err) => {
      console.warn('[movievibe] update', err instanceof Error ? err.message : err)
    })
    await autoUpdater.checkForUpdatesAndNotify()
  } catch (err) {
    console.warn('[movievibe] auto-update недоступен', err instanceof Error ? err.message : err)
  }
}

const gotLock = app.requestSingleInstanceLock()
if (!gotLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (!mainWindow) return
    if (mainWindow.isMinimized()) mainWindow.restore()
    mainWindow.focus()
  })

  app.whenReady().then(async () => {
    ipcMain.on('desktop-notify', (_event, payload) => {
      if (!Notification.isSupported()) return
      const title = payload?.title || 'MovieVibe'
      const body = payload?.body || ''
      new Notification({ title, body }).show()
    })
    ipcMain.handle('select-download-dir', async (event, currentPath) => {
      const win = BrowserWindow.fromWebContents(event.sender) || mainWindow
      const result = await dialog.showOpenDialog(win, {
        title: 'Папка загрузок MovieVibe',
        defaultPath: typeof currentPath === 'string' && currentPath.trim() ? currentPath : undefined,
        properties: ['openDirectory', 'createDirectory']
      })
      if (result.canceled || !result.filePaths[0]) return null
      return result.filePaths[0]
    })
    const iconPath = resolveAppIcon()
    ensureWindowsStartMenuShortcut(iconPath)
    mainWindow = createWindow(iconPath)
    try {
      await loadApp(mainWindow)
      setupAutoUpdate()
    } catch (error) {
      dialog.showErrorBox('MovieVibe', error instanceof Error ? error.message : String(error))
      app.quit()
    }
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      const iconPath = resolveAppIcon()
      ensureWindowsStartMenuShortcut(iconPath)
      mainWindow = createWindow(iconPath)
      loadApp(mainWindow).catch((error) => {
        dialog.showErrorBox('MovieVibe', error instanceof Error ? error.message : String(error))
      })
    }
  })

  app.on('window-all-closed', () => {
    if (process.platform !== 'darwin') app.quit()
  })

  app.on('before-quit', (event) => {
    if (!serverProcess) return
    event.preventDefault()
    stopServer().finally(() => app.exit(0))
  })
}
