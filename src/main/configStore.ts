import { app } from 'electron'
import { dirname, join } from 'node:path'
import fs from 'node:fs'
import Store from 'electron-store'
import { is } from '@electron-toolkit/utils'
import { DEFAULT_HOTKEYS, DEFAULT_PREFERENCES } from '../shared/hotkeys'

// 统一 app name：让 dev 与打包版共用同一 userData 目录（快捷键/布局/会话等设置共享）。
// 必须在任何 app.getPath('userData') 之前执行，故放在本模块最顶部。
app.setName('devdock')
import type {
  AppConfig,
  AppPreferences,
  AppSettings,
  HotkeyBinding,
  HotkeySettings,
  LayoutConfig,
  Profile,
  Project,
  SessionState
} from '../shared/types'

const DEFAULT_LAYOUT: LayoutConfig = { primaryId: null, primaryRatio: 0.6 }

/** 样例配置组（用户可在 devdock.config.json 中自由增删改） */
const SAMPLE_PROFILES: Profile[] = [
  { id: 'frontend', name: '前端组', projectIds: ['studyflow', 'creader'] },
  { id: 'fullstack', name: '全栈组', projectIds: ['studyflow', 'creader', 'devdock'] }
]

/** 首次运行时的样例项目（用户可在 devdock.config.json 中自由增删改） */
const SAMPLE_PROJECTS: Project[] = [
  {
    id: 'studyflow',
    name: 'StudyFlow',
    path: 'D:/Projects/studyflow',
    command: 'npm run dev',
    port: 3000,
    color: '#7F77DD',
    autoStart: true
  },
  {
    id: 'creader',
    name: 'CRReader',
    path: 'D:/Projects/creader',
    command: 'npm run dev',
    port: 5173,
    color: '#4DA3FF',
    autoStart: false
  },
  {
    id: 'devdock',
    name: 'DevDock',
    path: 'D:/Projects/devdock',
    command: 'npm run dev',
    port: 5174,
    color: '#FFB454',
    autoStart: false
  }
]

/**
 * 配置存取：
 * - 项目列表：优先读取项目根目录的 devdock.config.json（用户可直接编辑）；
 * - 布局状态（主窗口 id / 比例）：通过 electron-store 持久化到 userData，
 *   让"本次把谁设为主窗口"在下次启动时仍能保留。
 */
export class ConfigStore {
  private filePath: string
  private store?: Store<{ layout: LayoutConfig }>
  private settingsStore?: Store<{ hotkeys: HotkeySettings; preferences: AppPreferences }>
  private sessionStore?: Store<{ activeIds: string[] }>

  constructor() {
    // 开发模式：cwd 即项目根目录；打包后：userData
    const dir = is.dev ? process.cwd() : app.getPath('userData')
    this.filePath = join(dir, 'devdock.config.json')
  }

  private ensureStore(): Store<{ layout: LayoutConfig }> {
    if (!this.store) {
      this.store = new Store<{ layout: LayoutConfig }>({
        name: 'devdock-layout',
        defaults: { layout: DEFAULT_LAYOUT }
      })
    }
    return this.store
  }

  private ensureSettingsStore(): Store<{ hotkeys: HotkeySettings; preferences: AppPreferences }> {
    if (!this.settingsStore) {
      this.settingsStore = new Store<{ hotkeys: HotkeySettings; preferences: AppPreferences }>({
        name: 'devdock-settings',
        defaults: { hotkeys: DEFAULT_HOTKEYS, preferences: DEFAULT_PREFERENCES }
      })
    }
    return this.settingsStore
  }

  getSettings(): AppSettings {
    const store = this.ensureSettingsStore()
    return {
      hotkeys: mergeHotkeys(store.get('hotkeys')),
      preferences: mergePreferences(store.get('preferences'))
    }
  }

  saveSettings(settings: AppSettings): void {
    this.ensureSettingsStore().set('hotkeys', mergeHotkeys(settings.hotkeys))
    this.ensureSettingsStore().set('preferences', mergePreferences(settings.preferences))
  }

  private ensureSessionStore(): Store<{ activeIds: string[] }> {
    if (!this.sessionStore) {
      this.sessionStore = new Store<{ activeIds: string[] }>({
        name: 'devdock-session',
        defaults: { activeIds: [] }
      })
    }
    return this.sessionStore
  }

  getSession(): SessionState {
    const ids = this.ensureSessionStore().get('activeIds')
    return { activeIds: Array.isArray(ids) ? ids.filter((id): id is string => typeof id === 'string') : [] }
  }

  saveSession(activeIds: string[]): void {
    this.ensureSessionStore().set('activeIds', activeIds)
  }

  load(): AppConfig {
    const fileCfg = this.readFileConfig()
    const store = this.ensureStore()
    const layout: LayoutConfig = store.has('layout')
      ? {
          // electron-store 有持久化记录（用户上次调整过布局）时优先；
          // 首次运行无记录时，采用 devdock.config.json 里的布局
          primaryId: store.get('layout').primaryId ?? fileCfg.layout.primaryId ?? null,
          primaryRatio: store.get('layout').primaryRatio ?? fileCfg.layout.primaryRatio,
          sidebarCollapsed: store.get('layout').sidebarCollapsed ?? fileCfg.layout.sidebarCollapsed ?? false
        }
      : {
          primaryId: fileCfg.layout.primaryId ?? null,
          primaryRatio: fileCfg.layout.primaryRatio,
          sidebarCollapsed: fileCfg.layout.sidebarCollapsed ?? false
        }
    return { projects: fileCfg.projects, layout, profiles: fileCfg.profiles }
  }

  saveConfig(cfg: AppConfig): void {
    this.writeFileConfig(cfg)
  }

  saveLayout(layout: LayoutConfig): void {
    this.ensureStore().set('layout', {
      primaryId: layout.primaryId ?? null,
      primaryRatio: layout.primaryRatio,
      sidebarCollapsed: layout.sidebarCollapsed ?? false
    })
  }

  /** devdock.config.json 的绝对路径（供界面提示 / 打开文件用） */
  configPath(): string {
    return this.filePath
  }

  private readFileConfig(): AppConfig {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = JSON.parse(fs.readFileSync(this.filePath, 'utf-8')) as Partial<AppConfig>
        return this.normalize(raw)
      }
    } catch (err) {
      console.error('[DevDock] 读取 devdock.config.json 失败，改用默认配置：', err)
    }
    // 首次运行：落一份样例配置，方便用户直接编辑
    const cfg: AppConfig = {
      projects: [...SAMPLE_PROJECTS],
      layout: { ...DEFAULT_LAYOUT },
      profiles: structuredClone(SAMPLE_PROFILES)
    }
    this.writeFileConfig(cfg)
    return cfg
  }

  private normalize(raw: Partial<AppConfig>): AppConfig {
    const projects = Array.isArray(raw.projects) ? raw.projects.filter(isValidProject) : []
    const layout: LayoutConfig = {
      primaryId: typeof raw.layout?.primaryId === 'string' ? raw.layout.primaryId : null,
      primaryRatio:
        typeof raw.layout?.primaryRatio === 'number' ? clamp(raw.layout.primaryRatio, 0.35, 0.8) : DEFAULT_LAYOUT.primaryRatio
    }
    const profiles = Array.isArray(raw.profiles)
      ? raw.profiles.filter(isValidProfile).map((p) => ({
          ...p,
          projectIds: p.projectIds.filter((id): id is string => typeof id === 'string')
        }))
      : []
    return { projects, layout, profiles }
  }

  private writeFileConfig(cfg: AppConfig): void {
    try {
      fs.mkdirSync(dirname(this.filePath), { recursive: true })
      fs.writeFileSync(this.filePath, JSON.stringify(cfg, null, 2), 'utf-8')
    } catch (err) {
      console.error('[DevDock] 写入 devdock.config.json 失败：', err)
    }
  }
}

/** 项目 id 作为 IPC 通道名的一部分（pty-data:<id>），只允许安全字符 */
const SAFE_ID_RE = /^[A-Za-z0-9_-]+$/

function isValidProject(p: unknown): p is Project {
  if (!p || typeof p !== 'object') return false
  const o = p as Record<string, unknown>
  return (
    typeof o.id === 'string' &&
    SAFE_ID_RE.test(o.id) &&
    typeof o.name === 'string' &&
    typeof o.path === 'string'
  )
}

function isValidProfile(p: unknown): p is Profile {
  if (!p || typeof p !== 'object') return false
  const o = p as Record<string, unknown>
  return typeof o.id === 'string' && typeof o.name === 'string' && Array.isArray(o.projectIds)
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n))
}

/** 与默认偏好合并，补齐缺失字段 */
function mergePreferences(p: Partial<AppPreferences> | undefined): AppPreferences {
  const base = structuredClone(DEFAULT_PREFERENCES)
  if (!p || typeof p !== 'object') return base
  return {
    theme: p.theme === 'light' ? 'light' : 'dark',
    terminalTheme: p.terminalTheme === 'light' ? 'light' : 'dark',
    resourceMonitor: typeof p.resourceMonitor === 'boolean' ? p.resourceMonitor : base.resourceMonitor,
    sessionRestore: typeof p.sessionRestore === 'boolean' ? p.sessionRestore : base.sessionRestore,
    trayMinimize: typeof p.trayMinimize === 'boolean' ? p.trayMinimize : base.trayMinimize,
    notifications: typeof p.notifications === 'boolean' ? p.notifications : base.notifications,
    portProbe: typeof p.portProbe === 'boolean' ? p.portProbe : base.portProbe,
    gitStatus: typeof p.gitStatus === 'boolean' ? p.gitStatus : base.gitStatus
  }
}

/** 与默认值合并，补齐缺失字段（配置可能来自旧版本或手改损坏） */
function mergeHotkeys(h: Partial<HotkeySettings> | undefined): HotkeySettings {
  const base = structuredClone(DEFAULT_HOTKEYS)
  if (!h || typeof h !== 'object') return base
  const keys = (binding: Partial<HotkeyBinding> | undefined, fallback: string[]): string[] =>
    Array.isArray(binding?.keys) && binding!.keys!.length > 0 ? (binding!.keys as string[]) : fallback

  return {
    startAll: {
      keys: keys(h.startAll, base.startAll.keys),
      enabled: h.startAll?.enabled ?? base.startAll.enabled
    },
    stopAll: {
      keys: keys(h.stopAll, base.stopAll.keys),
      enabled: h.stopAll?.enabled ?? base.stopAll.enabled
    },
    focusByNumber: {
      modifier: Array.isArray(h.focusByNumber?.modifier) && h.focusByNumber!.modifier!.length > 0
        ? h.focusByNumber!.modifier!
        : base.focusByNumber.modifier,
      enabled: h.focusByNumber?.enabled ?? base.focusByNumber.enabled
    }
  }
}

/** 全局单例 */
export const configStore = new ConfigStore()
