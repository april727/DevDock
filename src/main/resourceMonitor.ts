import type { BrowserWindow } from 'electron'
import pidusage from 'pidusage'
import pidtree from 'pidtree'
import type { SystemStats } from '../shared/types'

/** 采集周期（4s，兼顾实时性与 WMI 开销） */
const INTERVAL_MS = 4000

/**
 * 系统资源监控：对每个运行项目的 PTY 根进程递归聚合整棵进程树，
 * 汇总 CPU 与内存，通过 stats:update 事件定时推送给渲染端。
 *
 * 优化（针对 Windows 上 pidusage 依赖 wmic/WMI 的特性）：
 * - 所有进程合并为一次 pidusage 批量查询，减少 wmic 进程频繁产生；
 * - 轮询间隔拉长到 4s；
 * - 窗口隐藏/最小化（后台托盘）时暂停采集。
 */
export function initResourceMonitor(opts: {
  getWindow: () => BrowserWindow | null
  /** 返回当前运行中的项目 id → PTY 根进程 pid 映射 */
  getRunningPids: () => Map<string, number>
}): { start: () => void; stop: () => void } {
  let timer: NodeJS.Timeout | null = null

  /** 后台（隐藏/最小化）时暂停采集 */
  function isBackground(): boolean {
    const win = opts.getWindow()
    if (!win || win.isDestroyed()) return true
    return !win.isVisible() || win.isMinimized()
  }

  /** 批量查询多个进程的 CPU(%) / 内存(bytes) 总和；失败时退化为逐个查询 */
  async function sumStats(pids: number[]): Promise<{ cpu: number; memory: number }> {
    if (pids.length === 0) return { cpu: 0, memory: 0 }

    let cpu = 0
    let memory = 0
    try {
      const stats = (await pidusage(pids)) as unknown
      const list: Array<{ cpu?: number; memory?: number }> =
        stats instanceof Map
          ? Array.from(stats.values())
          : Object.values(stats as Record<string, { cpu?: number; memory?: number }>)
      for (const stat of list) {
        cpu += stat?.cpu || 0
        memory += stat?.memory || 0
      }
    } catch {
      // 批量查询失败（如个别进程已退出）→ 逐个查询，跳过不存在的进程
      for (const pid of pids) {
        try {
          const stat = await pidusage(pid)
          cpu += stat.cpu || 0
          memory += stat.memory || 0
        } catch {
          /* 进程已退出 */
        }
      }
    }
    return { cpu, memory }
  }

  async function collect(): Promise<void> {
    if (isBackground()) return

    const roots = opts.getRunningPids()
    // 收集所有项目进程树的全部 pid（合并去重）
    const allPids = new Set<number>()
    for (const pid of roots.values()) {
      try {
        const pids = await pidtree(pid, { root: true })
        for (const p of pids) allPids.add(p)
      } catch {
        allPids.add(pid) // 树获取失败时至少统计根进程
      }
    }

    const { cpu, memory } = await sumStats([...allPids])
    const payload: SystemStats = {
      cpu: Math.round(cpu),
      memoryMB: Math.round(memory / 1024 / 1024),
      sampledAt: Date.now()
    }

    const win = opts.getWindow()
    if (win && !win.isDestroyed()) {
      win.webContents.send('stats:update', payload)
    }
  }

  function start(): void {
    if (timer) return
    void collect() // 立即采集一次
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
