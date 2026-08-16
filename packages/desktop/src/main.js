import { createRequire } from 'node:module'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { fork } from 'node:child_process'
import { app, BrowserWindow, dialog, shell } from 'electron'

const require = createRequire(import.meta.url)
const here = path.dirname(fileURLToPath(import.meta.url))
const isDev = !app.isPackaged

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

function startServer() {
  return new Promise((resolve, reject) => {
    const serverEntry = resolveServerEntry()
    const env = {
      ...process.env,
      ELECTRON_RUN_AS_NODE: '1',
      HOST: '127.0.0.1',
      PORT: '0',
      MOVIEVIBE_DATA_DIR: app.getPath('userData'),
      MOVIEVIBE_DOWNLOAD_DIR: path.join(app.getPath('userData'), 'downloads'),
      MOVIEVIBE_WEB_DIST: resolveWebDist()
    }

    // #region agent log
    fetch('http://127.0.0.1:7674/ingest/bac076b0-5207-439c-9204-e51d25c33227', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'eafd7f' },
      body: JSON.stringify({
        sessionId: 'eafd7f',
        hypothesisId: 'A',
        location: 'packages/desktop/src/main.js:startServer',
        message: 'fork server',
        data: { serverEntry, packaged: app.isPackaged, webDist: env.MOVIEVIBE_WEB_DIST },
        timestamp: Date.now()
      })
    }).catch(() => {})
    // #endregion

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
        const port = Number(match[1])
        // #region agent log
        fetch('http://127.0.0.1:7674/ingest/bac076b0-5207-439c-9204-e51d25c33227', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Debug-Session-Id': 'eafd7f' },
          body: JSON.stringify({
            sessionId: 'eafd7f',
            hypothesisId: 'B',
            location: 'packages/desktop/src/main.js:onReady',
            message: 'server ready',
            data: { port },
            timestamp: Date.now()
          })
        }).catch(() => {})
        // #endregion
        resolve(port)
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

function createWindow() {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1024,
    minHeight: 700,
    backgroundColor: '#121212',
    autoHideMenuBar: true,
    show: false,
    webPreferences: {
      preload: path.join(here, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  })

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
    mainWindow = createWindow()
    try {
      await loadApp(mainWindow)
    } catch (error) {
      dialog.showErrorBox('MovieVibe', error instanceof Error ? error.message : String(error))
      app.quit()
    }
  })

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      mainWindow = createWindow()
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
