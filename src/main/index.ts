import { app, shell, BrowserWindow } from 'electron'
import { join } from 'path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { openDb, type Db } from './db/connection'
import { getSetting, setSetting } from './db/settings'
import { registerIpc } from './ipc'
import { makeHandlers } from './handlers'

let db: Db

// Tests and scripts point the app at a throwaway folder so they never touch real data.
if (process.env['VASOOLI_USER_DATA']) app.setPath('userData', process.env['VASOOLI_USER_DATA'])

function createWindow(): void {
  const mainWindow = new BrowserWindow({
    width: 1100,
    height: 750,
    show: false,
    autoHideMenuBar: true,
    title: 'Vasooli',
    icon,
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false
    }
  })

  mainWindow.on('ready-to-show', () => mainWindow.show())

  mainWindow.webContents.setWindowOpenHandler((details) => {
    if (details.url.startsWith('https://')) shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    mainWindow.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    mainWindow.loadFile(join(__dirname, '../renderer/index.html'))
  }
}

app.whenReady().then(() => {
  electronApp.setAppUserModelId('in.vasooli.app')
  app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))

  db = openDb(join(app.getPath('userData'), 'vasooli.db'))
  const previousStart = getSetting(db, 'last_started_at')
  console.log(`[start] previous start: ${previousStart ?? 'never'}`)
  setSetting(db, 'last_started_at', new Date().toISOString())

  registerIpc(
    makeHandlers({
      db,
      now: () => new Date(),
      previousStart,
      changed: () => {}
    })
  )

  createWindow()
})

app.on('window-all-closed', () => {
  db?.close()
  app.quit()
})
