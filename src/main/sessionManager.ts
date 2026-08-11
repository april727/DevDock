import type { BrowserWindow } from 'electron'
import fs from 'node:fs'
import os from 'node:os'
import { spawn, type IPty } from 'node-pty'
import { resolveShell } from './ptyManager'
import type { SessionStartInput, SessionStatus } from '../shared/types'

/** 单个附加/独立终端会话记录 */
interface SessionRec {
  id: string
  pty: IPty
  status: SessionStatus
  /** 面板是否已挂载（未挂载时缓冲，避免重放已显示输出） */
  attached: boolean
  buffer: string
}

const BUFFER_LIMIT = 512 * 1024

const sessions = new Map<string, SessionRec>()
let getWindow: () => BrowserWindow | null = () => null

function send(channel: string, payload: unknown): void {
  const win = getWindow()
  if (win && !win.isDestroyed()) {
    win.webContents.send(channel, payload)
  }
}

function setStatus(id: string, status: SessionStatus): void {
  const rec = sessions.get(id)
  if (rec) rec.status = status
  send('session:status', { sessionId: id, status })
}

export function initSessionManager(opts: { getWindow: () => BrowserWindow | null }): void {
  getWindow = opts.getWindow
}

/** 打开一个附加/独立终端会话；失败返回 false */
export function startSession(input: SessionStartInput): boolean {
  if (sessions.has(input.id)) return true // 已在运行

  setStatus(input.id, 'starting')

  // 工作目录：优先用传入路径；独立终端（空路径/路径不存在）回退到用户主目录
  const cwd = input.path && fs.existsSync(input.path) ? input.path : os.homedir()

  const { file, args } = resolveShell(input.shell)
  let pty: IPty
  try {
    pty = spawn(file, args, {
      name: 'xterm-256color',
      cwd,
      env: process.env as Record<string, string>,
      cols: 80,
      rows: 24
    })
  } catch (err) {
    console.error(`[DevDock] 打开终端 ${input.id} 失败：`, err)
    setStatus(input.id, 'stopped')
    return false
  }

  const rec: SessionRec = { id: input.id, pty, status: 'starting', attached: false, buffer: '' }
  sessions.set(input.id, rec)

  pty.onData((data) => {
    if (rec.attached) {
      send(`session-data:${input.id}`, data)
    } else if (rec.buffer.length < BUFFER_LIMIT) {
      rec.buffer += data
    }
  })

  pty.onExit(() => {
    if (sessions.get(input.id) === rec) {
      sessions.delete(input.id)
      setStatus(input.id, 'stopped')
    }
  })

  // 有命令则执行，否则进入空 shell
  const cmd = input.command.trim()
  if (cmd) pty.write(`${cmd}\r`)

  setStatus(input.id, 'running')
  return true
}

/** 关闭一个会话：Ctrl+C 优雅退出，超时强制 kill */
export function stopSession(id: string): void {
  const rec = sessions.get(id)
  if (!rec) return
  sessions.delete(id)
  setStatus(id, 'stopping')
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
    if (!sessions.get(id)) setStatus(id, 'stopped')
  }, 1200)
}

export function attachSession(id: string): { buffer: string } {
  const rec = sessions.get(id)
  if (!rec) return { buffer: '' }
  rec.attached = true
  const out = rec.buffer
  rec.buffer = ''
  return { buffer: out }
}

export function detachSession(id: string): void {
  const rec = sessions.get(id)
  if (!rec) return
  rec.attached = false
  rec.buffer = ''
}

export function resizeSession(id: string, cols: number, rows: number): void {
  const rec = sessions.get(id)
  if (!rec) return
  try {
    rec.pty.resize(Math.max(2, Math.floor(cols)), Math.max(1, Math.floor(rows)))
  } catch {
    /* ignore */
  }
}

export function writeSession(id: string, data: string): void {
  const rec = sessions.get(id)
  if (!rec) return
  try {
    rec.pty.write(data)
  } catch {
    /* ignore */
  }
}

export function killAllSessions(): void {
  for (const rec of sessions.values()) {
    try {
      rec.pty.kill()
    } catch {
      /* ignore */
    }
  }
  sessions.clear()
}
