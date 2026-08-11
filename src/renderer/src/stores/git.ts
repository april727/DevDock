import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface GitInfo {
  branch: string | null
  dirty: boolean
}

/** 各项目的 Git 状态（主进程每 5s 推送一次） */
export const useGitStore = defineStore('git', () => {
  const statuses = ref<Record<string, GitInfo>>({})

  let unsub: (() => void) | null = null

  function subscribe(): void {
    if (unsub) return
    unsub = window.api.onGitUpdate((results) => {
      for (const r of results) {
        statuses.value[r.projectId] = { branch: r.branch, dirty: r.dirty }
      }
    })
  }

  function infoOf(id: string): GitInfo | undefined {
    return statuses.value[id]
  }

  return { statuses, subscribe, infoOf }
})
