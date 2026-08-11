import { app, shell, BrowserWindow, ipcMain } from 'electron'
import { join } from 'node:path'
import { electronApp, optimizer, is } from '@electron-toolkit/utils'
import { configStore } from './configStore'
import { getProjectPaths, getRunningPids, initPtyManager, killAllPty, refreshProjects } from './ptyManager'
import { initResourceMonitor } from './resourceMonitor'
import { initGitMonitor } from './gitMonitor'
import {
  attachSession,
  detachSession,
  initSessionManager,
  killAllSessions,
  resizeSession,
  startSession,
  stopSession,
  writeSession
} from './sessionManager'
import { createTray, isAppQuitting, setQuitting } from './tray'
import type { AppConfig, AppSettings, LayoutConfig, SessionStartInput } from '../shared/types'

let mainWindow: BrowserWindow | null = null
let resourceMonitor: { start: () => void; stop: () => void } | null = null
let gitMonitor: { start: () => void; stop: () => void } | null = null

/** 根据偏好开关同步资源监控的运行状态 */
function syncResourceMonitor(): void {
  if (!resourceMonitor) return
  const prefs = configStore.getSettings().preferences
  if (prefs.resourceMonitor) {
    resourceMonitor.start()
  } else {
    resourceMonitor.stop()
    // 停止采集时清零状态栏残留数据
    const win = mainWindow
    if (win && !win.isDestroyed()) {
      win.webContents.send('stats:update', { cpu: 0, memoryMB: 0, sampledAt: Date.now() })
    }
  }
}

/** 根据偏好开关同步 Git 状态采集 */
function syncGitMonitor(): void {
  if (!gitMonitor) return
  if (configStore.getSettings().preferences.gitStatus) gitMonitor.start()
  else gitMonitor.stop()
}

function createWindow(): BrowserWindow {
  const win = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 960,
    minHeight: 600,
    show: false,
    autoHideMenuBar: true,
    backgroundColor: '#0a0c10',
    title: 'DevDock',
    webPreferences: {
      preload: join(__dirname, '../preload/index.js'),
      sandbox: false,
      contextIsolation: true
    }
  })

  win.on('ready-to-show', () => win.show())

  // 关闭窗口：偏好开启时隐藏到托盘常驻；关闭时允许直接退出
  win.on('close', (e) => {
    if (!isAppQuitting() && configStore.getSettings().preferences.trayMinimize) {
      e.preventDefault()
      win.hide()
    }
  })

  // 外部链接交给系统浏览器
  win.webContents.setWindowOpenHandler((details) => {
    shell.openExternal(details.url)
    return { action: 'deny' }
  })

  if (is.dev && process.env['ELECTRON_RENDERER_URL']) {
    win.loadURL(process.env['ELECTRON_RENDERER_URL'])
  } else {
    win.loadFile(join(__dirname, '../renderer/index.html'))
  }

  return win
}

function registerIpc(): void {
  // 配置
  ipcMain.handle('config:get', () => configStore.load())
  ipcMain.handle('config:save', (_e, cfg: AppConfig) => {
    configStore.saveConfig(cfg)
    refreshProjects() // 刷新 ptyManager 缓存，使新增项目可被立即启动
    return { ok: true }
  })
  ipcMain.handle('config:saveLayout', (_e, layout: LayoutConfig) => {
    configStore.saveLayout(layout)
    return { ok: true }
  })

  // 应用设置
  ipcMain.handle('settings:get', () => configStore.getSettings())
  ipcMain.handle('settings:save', (_e, settings: AppSettings) => {
    configStore.saveSettings(settings)
    syncResourceMonitor() // 资源监控开关可能变化，实时同步
    syncGitMonitor() // Git 采集开关可能变化，实时同步
    return { ok: true }
  })

  // 会话恢复
  ipcMain.handle('session:get', () => configStore.getSession())
  ipcMain.handle('session:save', (_e, activeIds: string[]) => {
    configStore.saveSession(activeIds)
    return { ok: true }
  })

  // PTY 进程池
  initPtyManager(ipcMain, {
    getWindow: () => mainWindow
  })

  // 附加/独立终端会话
  initSessionManager({ getWindow: () => mainWindow })
  ipcMain.handle('session:start', (_e, input: SessionStartInput) => ({ ok: startSession(input) }))
  ipcMain.handle('session:stop', (_e, id: string) => {
    stopSession(id)
    return { ok: true }
  })
  ipcMain.handle('session:attach', (_e, id: string) => attachSession(id))
  ipcMain.handle('session:detach', (_e, id: string) => {
    detachSession(id)
    return { ok: true }
  })
  ipcMain.handle('session:resize', (_e, id: string, cols: number, rows: number) => {
    resizeSession(id, cols, rows)
    return { ok: true }
  })
  ipcMain.handle('session:write', (_e, id: string, data: string) => {
    writeSession(id, data)
    return { ok: true }
  })
}

// 单实例：二次启动时聚焦已有窗口
const gotSingleInstanceLock = app.requestSingleInstanceLock()
if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    if (mainWindow) {
      if (!mainWindow.isVisible()) mainWindow.show()
      mainWindow.focus()
    }
  })

  app.whenReady().then(() => {
    electronApp.setAppUserModelId('com.devdock.app')

    app.on('browser-window-created', (_, window) => {
      optimizer.watchWindowShortcuts(window)
    })

    registerIpc()
    mainWindow = createWindow()

    // 系统资源监控：按偏好开关启停（4s 轮询聚合项目进程树 CPU/内存）
    resourceMonitor = initResourceMonitor({
      getWindow: () => mainWindow,
      getRunningPids
    })
    syncResourceMonitor()

    // Git 状态采集：按偏好开关启停（5s 轮询各项目分支/脏状态）
    gitMonitor = initGitMonitor({
      getWindow: () => mainWindow,
      getProjectPaths
    })
    syncGitMonitor()

    // 系统托盘（含显示/隐藏、全部启动/停止、退出）
    createTray({ getWindow: () => mainWindow })

    app.on('activate', () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        mainWindow = createWindow()
      }
    })

    app.on('before-quit', () => {
      setQuitting() // 允许窗口真正关闭，进入退出流程
      resourceMonitor?.stop()
      gitMonitor?.stop()
      killAllPty()
      killAllSessions()
    })
  })

  // 关闭所有窗口：偏好"关窗即退出"时才退出；否则常驻托盘
  app.on('window-all-closed', () => {
    if (!configStore.getSettings().preferences.trayMinimize) {
      app.quit()
    }
  })
}
