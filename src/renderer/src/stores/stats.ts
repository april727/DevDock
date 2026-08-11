import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { SystemStats } from '@shared/types'

/** 系统资源快照（主进程每 2s 推送一次） */
export const useStatsStore = defineStore('stats', () => {
  const cpu = ref(0)
  const memoryMB = ref(0)
  const sampledAt = ref(0)

  let unsub: (() => void) | null = null

  function subscribe(): void {
    if (unsub) return
    unsub = window.api.onStats((stats: SystemStats) => {
      cpu.value = stats.cpu
      memoryMB.value = stats.memoryMB
      sampledAt.value = stats.sampledAt
    })
  }

  /** 内存友好格式化：<1024MB 显示 MB，否则显示 GB */
  function formatMemory(mb: number): string {
    return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${Math.round(mb)} MB`
  }

  return { cpu, memoryMB, sampledAt, subscribe, formatMemory }
})
