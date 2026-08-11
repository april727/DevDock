/**
 * DevDock 共享类型定义 —— 主进程 / preload / 渲染进程共用
 */

/** devdock.config.json 中的单个项目配置 */
export interface Project {
  /** 唯一标识（同时作为 node-pty 进程池的 key） */
  id: string
  /** 展示名称 */
  name: string
  /** 项目绝对路径（作为 PTY 的工作目录） */
  path: string
  /** 启动命令，例如 "npm run dev" */
  command: string
  /**
   * 使用的 shell：
   * - 'cmd' / 'powershell' / 'git-bash' / 'wsl' 为预设
   * - 其他非空字符串视为自定义 shell 可执行文件路径
   * - 省略/空串 = 平台默认（Windows 为 cmd.exe）
   */
  shell?: string
  /** 项目开发端口（后续用于"就绪"检测，Phase 2） */
  port?: number
  /** 项目强调色（用于侧边栏圆点 / 面板标题） */
  color?: string
  /** 是否随应用启动自动运行 */
  autoStart?: boolean
}

/** 布局配置：主窗口 + 从窗口 + 侧栏折叠状态 */
export interface LayoutConfig {
  /** 主窗口项目 id */
  primaryId: string | null
  /** 主窗口占宽度比例（0.35 ~ 0.8） */
  primaryRatio: number
  /** 左侧栏是否折叠 */
  sidebarCollapsed?: boolean
}

/** 启动配置组：一键启动一组项目 */
export interface Profile {
  id: string
  name: string
  /** 项目 id 列表（按顺序激活并启动） */
  projectIds: string[]
}

/** 顶层配置 */
export interface AppConfig {
  projects: Project[]
  layout: LayoutConfig
  profiles: Profile[]
}

/**
 * 进程运行时状态
 * - stopped  未启动
 * - starting 正在派生进程
 * - running  进程已启动（尚未确认端口就绪，或未配置端口）
 * - ready    端口探测成功，服务已就绪
 * - stopping 正在停止
 */
export type ProjectRuntimeStatus = 'stopped' | 'starting' | 'running' | 'ready' | 'stopping'

/** 主进程 → 渲染进程 的状态广播载荷 */
export interface StatusPayload {
  projectId: string
  status: ProjectRuntimeStatus
}

/** 附加/独立终端会话的运行时状态 */
export type SessionStatus = 'stopped' | 'starting' | 'running' | 'stopping'

/** 创建附加/独立终端会话的输入 */
export interface SessionStartInput {
  /** 会话唯一 id（渲染端生成） */
  id: string
  /** 显示标题（可重命名） */
  label: string
  /** 关联项目 id；null = 独立终端 */
  projectId: string | null
  /** 工作目录 */
  path: string
  /** 启动命令（空串 = 纯空 shell） */
  command: string
  /** shell 偏好（继承项目或默认） */
  shell?: string
}

/** 附加终端会话状态广播 */
export interface SessionStatusPayload {
  sessionId: string
  status: SessionStatus
}

/** 单个项目的 Git 状态（主进程定时采集并推送） */
export interface GitStatusPayload {
  projectId: string
  /** 当前分支；非 Git 仓库或读取失败为 null */
  branch: string | null
  /** 是否有未提交变更（工作区/暂存区） */
  dirty: boolean
}

/** 系统资源快照（主进程定时采集并推送） */
export interface SystemStats {
  /** 所有运行中项目进程树的 CPU 总和（%，多核可能 >100） */
  cpu: number
  /** 所有运行中项目进程树的内存总和（MB） */
  memoryMB: number
  /** 采样时间戳 */
  sampledAt: number
}

/** 普通快捷键动作（组合键 + 开关） */
export interface HotkeyBinding {
  /** 规范化组合键，如 ['Ctrl','Shift','A']（不含纯修饰键） */
  keys: string[]
  enabled: boolean
}

/** 数字键切换主窗口：配置前缀修饰键，数字 1~9 自动跟随 */
export interface NumberFocusHotkey {
  /** 前缀修饰键，如 ['Ctrl'] */
  modifier: string[]
  enabled: boolean
}

/** 快捷键设置集合 */
export interface HotkeySettings {
  startAll: HotkeyBinding
  stopAll: HotkeyBinding
  focusByNumber: NumberFocusHotkey
}

/** 性能与行为偏好（可在设置中独立开关，给用户取舍权） */
export interface AppPreferences {
  /** 界面主题 */
  theme: 'dark' | 'light'
  /** 终端面板整体明暗（独立于 UI 主题，全局统一） */
  terminalTheme: 'dark' | 'light'
  /** 资源监控：状态栏 CPU/内存显示（开启会产生 wmic 轮询） */
  resourceMonitor: boolean
  /** 启动时自动恢复上次会话并启动项目 */
  sessionRestore: boolean
  /** 关闭窗口时最小化到托盘（false = 关窗即退出应用） */
  trayMinimize: boolean
  /** 项目就绪/退出时发送系统通知 */
  notifications: boolean
  /** 端口就绪检测（启动中 → 就绪状态） */
  portProbe: boolean
  /** Git 状态采集（侧栏显示分支/脏状态） */
  gitStatus: boolean
}

/** 应用设置（持久化到 electron-store） */
export interface AppSettings {
  hotkeys: HotkeySettings
  preferences: AppPreferences
}

/** 会话状态：上次激活的项目集合（用于启动时自动恢复） */
export interface SessionState {
  activeIds: string[]
}

/** IPC 通用返回 */
export interface IpcResult {
  ok: boolean
  error?: string
}
