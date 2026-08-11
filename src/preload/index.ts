import { contextBridge, ipcRenderer, type IpcRendererEvent } from 'electron'
import { electronAPI } from '@electron-toolkit/preload'
import type {
  AppConfig,
  AppSettings,
  GitStatusPayload,
  LayoutConfig,
  SessionStartInput,
  SessionStatusPayload,
  SessionState,
  StatusPayload,
  SystemStats
} from '../shared/types'

/** 通过 contextBridge 暴露给渲染进程的安全 API */
const api = {
  // 配置
  getConfig: (): Promise<AppConfig> => ipcRenderer.invoke('config:get'),
  saveConfig: (cfg: AppConfig): Promise<void> => ipcRenderer.invoke('config:save', cfg),
  saveLayout: (layout: LayoutConfig): Promise<void> => ipcRenderer.invoke('config:saveLayout', layout),

  // 设置
  getSettings: (): Promise<AppSettings> => ipcRenderer.invoke('settings:get'),
  saveSettings: (settings: AppSettings): Promise<void> => ipcRenderer.invoke('settings:save', settings),

  // 会话
  getSession: (): Promise<SessionState> => ipcRenderer.invoke('session:get'),
  saveSession: (activeIds: string[]): Promise<void> => ipcRenderer.invoke('session:save', activeIds),

  // 进程控制
  startProject: (id: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('project:start', id),
  stopProject: (id: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('project:stop', id),
  startAll: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('project:startAll'),
  stopAll: (): Promise<{ ok: boolean }> => ipcRenderer.invoke('project:stopAll'),

  // PTY 数据通道
  attachPty: (id: string): Promise<{ buffer: string }> => ipcRenderer.invoke('pty:attach', id),
  detachPty: (id: string): Promise<void> => ipcRenderer.invoke('pty:detach', id),
  resizePty: (id: string, cols: number, rows: number): Promise<void> => ipcRenderer.invoke('pty:resize', id, cols, rows),
  writePty: (id: string, data: string): Promise<void> => ipcRenderer.invoke('pty:write', id, data),

  // 附加/独立终端会话
  startSession: (input: SessionStartInput): Promise<{ ok: boolean }> => ipcRenderer.invoke('session:start', input),
  stopSession: (id: string): Promise<{ ok: boolean }> => ipcRenderer.invoke('session:stop', id),
  attachSession: (id: string): Promise<{ buffer: string }> => ipcRenderer.invoke('session:attach', id),
  detachSession: (id: string): Promise<void> => ipcRenderer.invoke('session:detach', id),
  resizeSession: (id: string, cols: number, rows: number): Promise<void> => ipcRenderer.invoke('session:resize', id, cols, rows),
  writeSession: (id: string, data: string): Promise<void> => ipcRenderer.invoke('session:write', id, data),

  // 事件订阅（返回取消订阅函数）
  onPtyData: (id: string, cb: (data: string) => void): (() => void) => {
    const listener = (_e: IpcRendererEvent, data: string): void => cb(data)
    ipcRenderer.on(`pty-data:${id}`, listener)
    return () => ipcRenderer.removeListener(`pty-data:${id}`, listener)
  },

  onSessionData: (id: string, cb: (data: string) => void): (() => void) => {
    const listener = (_e: IpcRendererEvent, data: string): void => cb(data)
    ipcRenderer.on(`session-data:${id}`, listener)
    return () => ipcRenderer.removeListener(`session-data:${id}`, listener)
  },

  onSessionStatus: (cb: (payload: SessionStatusPayload) => void): (() => void) => {
    const listener = (_e: IpcRendererEvent, payload: SessionStatusPayload): void => cb(payload)
    ipcRenderer.on('session:status', listener)
    return () => ipcRenderer.removeListener('session:status', listener)
  },

  onProjectStatus: (cb: (payload: StatusPayload) => void): (() => void) => {
    const listener = (_e: IpcRendererEvent, payload: StatusPayload): void => cb(payload)
    ipcRenderer.on('project:status', listener)
    return () => ipcRenderer.removeListener('project:status', listener)
  },

  onGitUpdate: (cb: (results: GitStatusPayload[]) => void): (() => void) => {
    const listener = (_e: IpcRendererEvent, results: GitStatusPayload[]): void => cb(results)
    ipcRenderer.on('git:update', listener)
    return () => ipcRenderer.removeListener('git:update', listener)
  },

  onStats: (cb: (stats: SystemStats) => void): (() => void) => {
    const listener = (_e: IpcRendererEvent, stats: SystemStats): void => cb(stats)
    ipcRenderer.on('stats:update', listener)
    return () => ipcRenderer.removeListener('stats:update', listener)
  }
}

if (process.contextIsolated) {
  contextBridge.exposeInMainWorld('electron', electronAPI)
  contextBridge.exposeInMainWorld('api', api)
} else {
  // @ts-ignore 类型见 index.d.ts
  window.electron = electronAPI
  // @ts-ignore 类型见 index.d.ts
  window.api = api
}

export type DevDockApi = typeof api
