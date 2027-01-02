import { app, shell, BrowserWindow, dialog, Menu, Tray, nativeImage } from 'electron'
import { copyFile, readFile, rm, writeFile } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import icon from '../../resources/icon.png?asset'
import { openDb, type Db } from './db/connection'
import { getSetting, setSetting, audit } from './db/settings'
import { registerIpc } from './ipc'
import { startWeb } from './web'
import { makeHandlers } from './handlers'
import { makeRunner } from './runner'
import { getMode, pausedReason, recoverOnStart, type SchedulerDeps } from './services/scheduler'
import { pickSender, senderById, type SenderContext } from './senders/pick'
import { getSendingSetup } from './db/sendingSetup'
import { readKey, saveKey } from './secrets'
import { aiMatch, geminiMatch } from './services/aiMatch'
import { backupNow, checkBackup, dailyBackup, listBackups, safeBackupName } from './services/backup'
import { indiaDate } from '../core/dates'

// Tests and scripts point the app at a throwaway folder so they never touch real data.
const testData = process.env['VASOOLI_USER_DATA']
if (testData) app.setPath('userData', testData)

// Two copies must never run together, or reminders could go twice (M5).
if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  start()
}

function start(): void {
  let db: Db
  let win: BrowserWindow | null = null
  let tray: Tray | null = null
  let quitting = false
  let timer: ReturnType<typeof setInterval> | null = null

  // `--web`: no window. The screens open in the web browser at a local address instead.
  const webMode = process.argv.includes('--web')
  let web: ReturnType<typeof startWeb> | null = null

  const show = (): void => {
    if (web) {
      void shell.openExternal(web.url)
      return
    }
    if (!win) return
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  }

  app.on('second-instance', show)
  app.on('before-quit', () => {
    quitting = true
  })
  app.on('window-all-closed', () => {
    // Keep running in the tray: reminders go out with the window closed (M2).
  })
  app.on('will-quit', () => {
    if (timer) clearInterval(timer)
    db?.close()
  })

  function createWindow(hidden: boolean): void {
    win = new BrowserWindow({
      width: 1150,
      height: 780,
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
    win.on('ready-to-show', () => {
      if (!hidden) win?.show()
    })
    // Closing the window only hides it. "Quit" in the tray really quits.
    win.on('close', (e) => {
      if (!quitting) {
        e.preventDefault()
        win?.hide()
      }
    })
    // Windows is shutting down or restarting: let it.
    win.on('session-end', () => {
      quitting = true
    })
    win.webContents.setWindowOpenHandler((details) => {
      if (details.url.startsWith('https://')) shell.openExternal(details.url)
      return { action: 'deny' }
    })
    if (is.dev && process.env['ELECTRON_RENDERER_URL'])
      win.loadURL(process.env['ELECTRON_RENDERER_URL'])
    else win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  const MODE = { simulate: 'Simulate', test: 'Test numbers', live: 'Live' }

  function updateTray(): void {
    if (!tray) return
    const paused = pausedReason(db)
    const sent = (
      db
        .prepare(
          "SELECT count(*) AS n FROM messages WHERE for_date = ? AND status IN ('sent','delivered','read','simulated')"
        )
        .get(indiaDate(new Date())) as { n: number }
    ).n
    tray.setToolTip(
      `Vasooli · ${MODE[getMode(db)]} · ${paused ? 'sending paused' : `${sent} sent today`}`
    )
    tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: 'Open', click: show },
        {
          label: paused ? 'Resume sending' : 'Pause sending',
          click: () => {
            setSetting(db, 'sending_paused', paused ? '' : 'Paused by staff from the tray.')
            audit(db, paused ? 'sending_resumed' : 'sending_paused', 'tray')
            runner.changed()
          }
        },
        { type: 'separator' },
        {
          label: 'Quit',
          click: async () => {
            const r = await dialog.showMessageBox({
              type: 'warning',
              buttons: ['Quit', 'Cancel'],
              defaultId: 1,
              cancelId: 1,
              title: 'Quit Vasooli?',
              message: 'Quit Vasooli?',
              detail: 'Reminders stop going out until the app is opened again.'
            })
            if (r.response === 0) {
              quitting = true
              app.quit()
            }
          }
        }
      ])
    )
  }

  const senderContext = (): SenderContext => ({
    setup: getSendingSetup(db),
    key: (name) => readKey(db, name),
    fetch: globalThis.fetch
  })
  const deps = (): SchedulerDeps => ({
    db,
    now: () => new Date(),
    getSender: (mode, channel) => pickSender(mode, channel, senderContext()),
    senderById: (id) => senderById(id, senderContext()),
    log: (line) => console.log(line)
  })
  const backupDir = (): string => join(app.getPath('userData'), 'backups')
  const today = (): string => indiaDate(new Date())

  /** Puts a backup in place of the database and restarts. Sending stays paused until checked. */
  async function restore(name: string): Promise<void> {
    if (!safeBackupName(name)) throw new Error('Choose a backup from the list')
    const from = join(backupDir(), name)
    checkBackup(from)
    backupNow(
      db,
      backupDir(),
      `before-restore-${new Date().toISOString().replace(/[:.]/g, '-')}.db`
    )
    if (timer) clearInterval(timer)
    const path = join(app.getPath('userData'), 'vasooli.db')
    db.close()
    for (const extra of ['-wal', '-shm']) await rm(path + extra, { force: true })
    await copyFile(from, path)
    // The backup does not know about messages sent after it was made, so never send blindly.
    const restored = openDb(path)
    setSetting(
      restored,
      'sending_paused',
      `Restored from ${name}. Today's reminders are skipped, because some may have gone already. Press Resume to send again from tomorrow.`
    )
    setSetting(restored, 'no_plan_date', indiaDate(new Date()))
    audit(restored, 'restore', name)
    restored.close()
    quitting = true
    app.relaunch()
    app.exit(0)
  }
  let runner: ReturnType<typeof makeRunner>

  app.whenReady().then(() => {
    electronApp.setAppUserModelId('in.vasooli.app')
    app.on('browser-window-created', (_, window) => optimizer.watchWindowShortcuts(window))

    db = openDb(join(app.getPath('userData'), 'vasooli.db'))
    const previousStart = getSetting(db, 'last_started_at')
    console.log(`[start] previous start: ${previousStart ?? 'never'}`)
    setSetting(db, 'last_started_at', new Date().toISOString())

    const d = deps()
    recoverOnStart(d)
    runner = makeRunner(d, () => {
      updateTray()
      win?.webContents.send('changed')
      web?.notify()
    })

    // Start with Windows, hidden in the tray. Only for the installed app, never for dev or test runs.
    if (app.isPackaged && !testData)
      app.setLoginItemSettings({ openAtLogin: true, args: ['--hidden'] })

    const handlers = makeHandlers({
      db,
      now: () => new Date(),
      previousStart,
      scheduler: d,
      changed: () => runner.changed(),
      saveKey: (name, value) => saveKey(db, name, value),
      hasKey: (name) => !!readKey(db, name),
      aiMatch: (headers, rows) => {
        const gemini = readKey(db, 'gemini')
        if (gemini) return geminiMatch(gemini, headers, rows)
        const key = readKey(db, 'anthropic')
        if (!key) throw new Error('Save the AI key first, in Settings, Excel layouts.')
        return aiMatch(key, headers, rows)
      },
      backups: {
        list: () => listBackups(backupDir()),
        now: () => {
          backupNow(db, backupDir(), `vasooli-${today()}.db`)
        },
        restore
      },
      openFile: async () => {
        // In the browser the page uploads the sheet just before this call.
        if (web) return web.takeUpload()
        const r = await dialog.showOpenDialog(win!, {
          title: 'Choose the Excel sheet',
          filters: [{ name: 'Excel or CSV', extensions: ['xlsx', 'xls', 'csv'] }],
          properties: ['openFile']
        })
        if (r.canceled || !r.filePaths[0]) return null
        return { name: basename(r.filePaths[0]), data: await readFile(r.filePaths[0]) }
      },
      saveFile: async (defaultName, data) => {
        if (web) {
          web.offerDownload({ name: defaultName, data })
          return true
        }
        const r = await dialog.showSaveDialog(win!, {
          defaultPath: defaultName,
          filters: [{ name: 'Excel', extensions: ['xlsx'] }]
        })
        if (r.canceled || !r.filePath) return false
        await writeFile(r.filePath, data)
        return true
      }
    })
    registerIpc(handlers)

    if (webMode) {
      const port = Number(process.env['VASOOLI_PORT'] ?? 5199)
      web = startWeb({
        port,
        root: join(__dirname, '../renderer'),
        handlers: () => handlers,
        log: console.log
      })
      console.log(`[web] open ${web.url} in your browser`)
      if (!process.argv.includes('--hidden')) show()
    } else {
      createWindow(process.argv.includes('--hidden'))
    }
    const trayIcon = nativeImage.createFromPath(icon)
    if (trayIcon.isEmpty()) console.log('[tray] icon not found')
    tray = new Tray(trayIcon.resize({ width: 16, height: 16 }))
    tray.on('click', show)
    updateTray()

    const backupDaily = (): void => {
      try {
        if (dailyBackup(db, backupDir(), today())) console.log("[backup] made today's copy")
      } catch (e) {
        console.log(`[backup] ${(e as Error).message}`)
      }
    }
    backupDaily()
    runner.tick()
    timer = setInterval(() => {
      backupDaily()
      runner.tick()
    }, 60_000)
  })
}
