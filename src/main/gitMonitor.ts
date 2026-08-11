import type { BrowserWindow } from 'electron'
import { execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { configStore } from './configStore'
import type { GitStatusPayload } from '../shared/types'

const execFileP = promisify(execFile)

/** 采集周期 */
const INTERVAL_MS = 5000

interface GitInfo {
  branch: string | null
  dirty: boolean
}

/**
 * Git 状态采集：对每个项目目录跑 `git status --porcelain --branch`，
 * 解析当前分支与脏状态，通过 git:update 事件定时推送给渲染端。
 * 受偏好开关 gitStatus 控制（关闭即停止采集）。
 */
export function initGitMonitor(opts: {
  getWindow: () => BrowserWindow | null
  /** 返回所有项目 id → 路径 */
  getProjectPaths: () => Array<{ id: string; path: string }>
}): { start: () => void; stop: () => void } {
  let timer: NodeJS.Timeout | null = null
  let running = false

  async function queryGit(id: string, path: string): Promise<GitStatusPayload> {
    try {
      const { stdout } = await execFileP('git', ['status', '--porcelain', '--branch'], {
        cwd: path,
        timeout: 3000,
        windowsHide: true,
        maxBuffer: 1024 * 1024
      })
      return { projectId: id, ...parseGitStatus(stdout) }
    } catch {
      // 非 Git 仓库 / git 不可用 / 超时 → 视为无 Git 信息
      return { projectId: id, branch: null, dirty: false }
    }
  }

  async function collect(): Promise<void> {
    if (running) return
    running = true
    try {
      if (!configStore.getSettings().preferences.gitStatus) return
      const projects = opts.getProjectPaths()
      if (projects.length === 0) return
      const results = await Promise.all(projects.map((p) => queryGit(p.id, p.path)))

      const win = opts.getWindow()
      if (win && !win.isDestroyed()) {
        win.webContents.send('git:update', results)
      }
    } finally {
      running = false
    }
  }

  function start(): void {
    if (timer) return
    void collect()
    timer = setInterval(() => {
      void collect()
    }, INTERVAL_MS)
  }

  function stop(): void {
    if (timer) {
      clearInterval(timer)
      timer = null
    }
  }

  return { start, stop }
}

/** 解析 `git status --porcelain --branch` 输出 */
function parseGitStatus(stdout: string): GitInfo {
  const lines = stdout.split('\n').filter((l) => l.length > 0)
  const branchLine = lines.find((l) => l.startsWith('## '))

  let branch: string | null = null
  if (branchLine) {
    // 形如 "## main...origin/main [ahead 1]" 或 "## main" 或 "## HEAD (no branch)"
    const rest = branchLine.slice(3).trim()
    const match = /^([^.\s]+)/.exec(rest)
    branch = match ? match[1] : null
  }

  // 除分支行外还有内容即存在未提交变更（未跟踪/修改/暂存）
  const dirty = lines.some((l) => !l.startsWith('## '))
  return { branch, dirty }
}
