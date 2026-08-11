import { Notification, type BrowserWindow, type IpcMain } from 'electron'
import fs from 'node:fs'
import net from 'node:net'
import { spawn, type IPty } from 'node-pty'
import { configStore } from './configStore'
import type { Project, ProjectRuntimeStatus } from '../shared/types'

/** 单个 PTY 记录：进程 + 运行时状态 + 启动缓冲 + 是否已挂载终端 */
interface ShellRecord {
  id: string
  pty: IPty
  status: ProjectRuntimeStatus
  /** 渲染端面板是否已 attach。只有未挂载时才累积缓冲，避免重放已显示的输出 */
  attached: boolean
  buffer: string
}

/** 缓冲上限，防止后台项目无限堆积内存 */
const BUFFER_LIMIT = 512 * 1024

const shells = new Map<string, ShellRecord>()
/** 端口就绪探测定时器（仅对配置了 port 的项目启用） */
const probeTimers = new Map<string, NodeJS.Timeout>()
let projects: Project[] = []
let getWindow: () => BrowserWindow | null = () => null

function send(channel: string, payload: unknown): void {
  const win = getWindow()
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, payload)
  }
}

function setStatus(id: string, status: ProjectRuntimeStatus): void {
  const rec = shells.get(id)
  const prev = rec?.status
  if (rec) rec.status = status
  send('project:status', { projectId: id, status })
  maybeNotify(id, prev, status)
}

/** 状态转变时的系统通知（仅窗口隐藏/后台运行时提醒，避免前台打扰） */
function maybeNotify(id: string, prev: ProjectRuntimeStatus | undefined, status: ProjectRuntimeStatus): void {
  if (!configStore.getSettings().preferences.notifications) return
  const project = resolveProject(id)
  if (!project) return
  // 仅后台（隐藏或最小化）时提醒
  const win = getWindow()
  if (win && !win.isDestroyed() && win.isVisible() && !win.isMinimized()) return

  if (status === 'ready' && prev !== 'ready') {
    showNotification(`项目已就绪：${project.name}`, project.port ? `http://localhost:${project.port}` : '端口探测成功')
  } else if (status === 'stopped' && (prev === 'running' || prev === 'ready')) {
    showNotification(`项目已退出：${project.name}`, '进程已结束')
  }
}

function showNotification(title: string, body: string): void {
  if (!Notification.isSupported()) return
  const n = new Notification({ title, body, silent: false })
  n.on('click', () => {
    const win = getWindow()
    if (win && !win.isDestroyed()) {
      win.show()
      win.focus()
    }
  })
  n.show()
}

function resolveProject(id: string): Project | undefined {
  return projects.find((p) => p.id === id)
}

/** 探测 localhost:port 是否可连接（TCP 三次握手成功即视为就绪） */
function checkPort(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.createConnection({ host: '127.0.0.1', port })
    const done = (ok: boolean): void => {
      socket.destroy()
      resolve(ok)
    }
    socket.setTimeout(800)
    socket.once('connect', () => done(true))
    socket.once('timeout', () => done(false))
    socket.once('error', () => done(false))
  })
}

/** 对配置了 port 的项目启动就绪探测定时器（1s 一次，连通后置 ready 并停表） */
function startPortProbe(id: string, project: Project): void {
  if (!configStore.getSettings().preferences.portProbe) return
  const port = project.port
  if (!port || port < 1 || port > 65535) return
  stopPortProbe(id)

  const timer = setInterval(async () => {
    const rec = shells.get(id)
    // 进程已不在池中，或已离开 running 阶段（可能已 ready/stopped），停止探测
    if (!rec || rec.status !== 'running') {
      stopPortProbe(id)
      return
    }
    const ok = await checkPort(port)
    if (ok && shells.get(id) === rec) {
      setStatus(id, 'ready')
      stopPortProbe(id)
    }
  }, 1000)
  probeTimers.set(id, timer)
}

function stopPortProbe(id: string): void {
  const timer = probeTimers.get(id)
  if (timer) {
    clearInterval(timer)
    probeTimers.delete(id)
  }
}

/** 解析 shell（预设枚举 / 自定义路径 / 平台默认） */
export function resolveShell(shell?: string): { file: string; args: string[] } {
  const s = shell?.trim()
  const isWin = process.platform === 'win32'

  if (s) {
    switch (s.toLowerCase()) {
      case 'cmd':
        return { file: 'cmd.exe', args: [] }
      case 'powershell':
      case 'pwsh':
        return { file: 'powershell.exe', args: [] }
      case 'git-bash':
      case 'bash':
        return isWin
          ? { file: 'C:/Program Files/Git/bin/bash.exe', args: ['--login'] }
          : { file: '/bin/bash', args: ['-l'] }
      case 'wsl':
        return { file: 'wsl.exe', args: [] }
      default:
        // 自定义 shell 可执行文件路径
        return { file: s, args: isWin ? [] : ['-l'] }
    }
  }

  // 平台默认
  return isWin
    ? { file: 'cmd.exe', args: [] }
    : { file: process.env.SHELL || '/bin/bash', args: ['-l'] }
}

function spawnFor(project: Project): IPty {
  // 提前校验工作目录，给出明确报错（node-pty 原生错误码 267 含义含糊）
  if (!fs.existsSync(project.path)) {
    throw new Error(`项目路径不存在：${project.path}`)
  }

  const { file, args } = resolveShell(project.shell)

  return spawn(file, args, {
    name: 'xterm-256color',
    cwd: project.path,
    env: process.env as Record<string, string>,
    cols: 80,
    rows: 24
  })
}

function startProject(id: string): boolean {
  const project = resolveProject(id)
  if (!project) return false
  if (shells.has(id)) return true // 已在运行（或处于启动流程中）

  setStatus(id, 'starting')

  let pty: IPty
  try {
    pty = spawnFor(project)
  } catch (err) {
    console.error(`[DevDock] 启动项目 ${id} 失败：`, err)
    setStatus(id, 'stopped')
    return false
  }

  const rec: ShellRecord = { id, pty, status: 'starting', attached: false, buffer: '' }
  shells.set(id, rec)

  pty.onData((data) => {
    if (rec.attached) {
      // 面板已挂载：实时推送，不再累积缓冲
      send(`pty-data:${id}`, data)
    } else if (rec.buffer.length < BUFFER_LIMIT) {
      // 面板未挂载：缓冲待 attach 时一次性冲刷
      rec.buffer += data
    }
  })

  pty.onExit(() => {
    stopPortProbe(id)
    // 身份守卫：只有"仍挂在池里"的这条记录才更新状态，
    // 防止被 stopProject 移除后的旧进程退出事件误清新进程状态
    if (shells.get(id) === rec) {
      shells.delete(id)
      setStatus(id, 'stopped')
    }
  })

  // 写入启动命令
  const cmd = project.command.trim()
  if (cmd) pty.write(`${cmd}\r`)

  // 进程活着即视为 running；配置了 port 的项目进入就绪探测
  setStatus(id, 'running')
  startPortProbe(id, project)

  return true
}

function stopProject(id: string): void {
  const rec = shells.get(id)
  if (!rec) return

  stopPortProbe(id)
  // 立即移出进程池，使"停止过程中重启"能正常产生新进程
  shells.delete(id)
  setStatus(id, 'stopping')

  // 先发 Ctrl+C，给子进程优雅退出的机会
  try {
    rec.pty.write('\x03')
  } catch {
    /* ignore */
  }

  setTimeout(() => {
    try {
      rec.pty.kill()
    } catch {
      /* ignore */
    }
    // 期间若没有重新启动（没有新的 rec），才广播最终 stopped 状态
    if (!shells.get(id)) setStatus(id, 'stopped')
  }, 1200)
}

export function startAll(): void {
  for (const p of projects) startProject(p.id)
}

export function stopAll(): void {
  for (const id of [...shells.keys()]) stopProject(id)
}

function resize(id: string, cols: number, rows: number): void {
  const rec = shells.get(id)
  if (!rec) return
  try {
    rec.pty.resize(Math.max(2, Math.floor(cols)), Math.max(1, Math.floor(rows)))
  } catch {
    /* ignore */
  }
}

function write(id: string, data: string): void {
  const rec = shells.get(id)
  if (!rec) return
  try {
    rec.pty.write(data)
  } catch {
    /* ignore */
  }
}

/** 渲染端终端挂载时调用：标记已挂载，取回并清空缓冲输出 */
function attach(id: string): { buffer: string } {
  const rec = shells.get(id)
  if (!rec) return { buffer: '' }
  rec.attached = true
  const out = rec.buffer
  rec.buffer = ''
  return { buffer: out }
}

/** 渲染端终端卸载时调用：恢复缓冲模式，丢弃已显示过的存量输出 */
function detach(id: string): void {
  const rec = shells.get(id)
  if (!rec) return
  rec.attached = false
  rec.buffer = ''
}

/** 重新从配置加载项目列表（新增/删除项目后调用，使新项目可被启动） */
export function refreshProjects(): void {
  projects = configStore.load().projects
}

/** 当前运行中项目 → PTY 根进程 pid（供资源监控聚合进程树） */
export function getRunningPids(): Map<string, number> {
  const map = new Map<string, number>()
  for (const [id, rec] of shells) {
    map.set(id, rec.pty.pid)
  }
  return map
}

/** 所有项目 id → 路径（供 Git 状态采集） */
export function getProjectPaths(): Array<{ id: string; path: string }> {
  return projects.map((p) => ({ id: p.id, path: p.path }))
}

export function initPtyManager(ipc: IpcMain, opts: { getWindow: () => BrowserWindow | null }): void {
  getWindow = opts.getWindow
  refreshProjects()

  ipc.handle('project:start', (_e, id: string) => ({ ok: startProject(id) }))
  ipc.handle('project:stop', (_e, id: string) => {
    stopProject(id)
    return { ok: true }
  })
  ipc.handle('project:startAll', () => {
    startAll()
    return { ok: true }
  })
  ipc.handle('project:stopAll', () => {
    stopAll()
    return { ok: true }
  })
  ipc.handle('pty:resize', (_e, id: string, cols: number, rows: number) => {
    resize(id, cols, rows)
    return { ok: true }
  })
  ipc.handle('pty:write', (_e, id: string, data: string) => {
    write(id, data)
    return { ok: true }
  })
  ipc.handle('pty:attach', (_e, id: string) => attach(id))
  ipc.handle('pty:detach', (_e, id: string) => {
    detach(id)
    return { ok: true }
  })
}

export function killAllPty(): void {
  for (const id of [...probeTimers.keys()]) stopPortProbe(id)
  for (const rec of shells.values()) {
    try {
      rec.pty.kill()
    } catch {
      /* ignore */
    }
  }
  shells.clear()
}
