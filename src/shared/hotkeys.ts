import type { AppPreferences, AppSettings, HotkeySettings } from './types'

/** 快捷键默认值（主进程与渲染端共用） */
export const DEFAULT_HOTKEYS: HotkeySettings = {
  startAll: { keys: ['Ctrl', 'Shift', 'A'], enabled: true },
  stopAll: { keys: ['Ctrl', 'Shift', 'S'], enabled: true },
  focusByNumber: { modifier: ['Ctrl'], enabled: true }
}

/** 性能与行为偏好默认值（全部开启，用户可在设置中关闭） */
export const DEFAULT_PREFERENCES: AppPreferences = {
  theme: 'dark',
  terminalTheme: 'dark',
  resourceMonitor: true,
  sessionRestore: true,
  trayMinimize: true,
  notifications: true,
  portProbe: true,
  gitStatus: true
}

/** 返回一份全新的默认设置副本（避免共享引用被意外修改） */
export function defaultSettings(): AppSettings {
  return {
    hotkeys: structuredClone(DEFAULT_HOTKEYS),
    preferences: structuredClone(DEFAULT_PREFERENCES)
  }
}
