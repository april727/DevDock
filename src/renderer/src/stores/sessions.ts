import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { SessionStatus } from '@shared/types'

/** 附加/独立终端会话（渲染端视图） */
export interface UiSession {
  id: string
  /** 显示标题（可重命名） */
  label: string
  /** 关联项目 id；null = 独立终端 */
  projectId: string | null
  /** 工作目录 */
  path: string
  /** 启动命令（空 = 空 shell） */
  command: string
  shell?: string
  status: SessionStatus
}

export const useSessionsStore = defineStore('sessions', () => {
  const sessions = ref<UiSession[]>([])
  let unsub: (() => void) | null = null
  let counter = 0

  function newId(): string {
    counter += 1
    return `s-${Date.now().toString(36)}-${counter}`
  }

  /** 打开一个附加/独立终端 */
  function openSession(opts: {
    label: string
    projectId: string | null
    path: string
    command?: string
    shell?: string
  }): string {
    const id = newId()
    const ui: UiSession = {
      id,
      label: opts.label,
      projectId: opts.projectId,
      path: opts.path,
      command: opts.command ?? '',
      shell: opts.shell,
      status: 'starting'
    }
    sessions.value.push(ui)
    void window.api.startSession({
      id,
      label: ui.label,
      projectId: ui.projectId,
      path: ui.path,
      command: ui.command,
      shell: ui.shell
    })
    return id
  }

  /** 关闭一个终端（只关它自己，不影响项目其它终端） */
  function closeSession(id: string): void {
    void window.api.stopSession(id)
    remove(id)
  }

  function remove(id: string): void {
    sessions.value = sessions.value.filter((s) => s.id !== id)
  }

  /** 重命名终端标题 */
  function renameSession(id: string, label: string): void {
    const s = sessions.value.find((x) => x.id === id)
    if (s && label.trim()) s.label = label.trim()
  }

  function statusOf(id: string): SessionStatus {
    const s = sessions.value.find((x) => x.id === id)
    return s?.status ?? 'stopped'
  }

  function subscribe(): void {
    if (unsub) return
    unsub = window.api.onSessionStatus(({ sessionId, status }) => {
      if (status === 'stopped') {
        // 进程自行退出：从列表移除（用户主动关闭时已移除，不会重复）
        remove(sessionId)
      } else {
        const s = sessions.value.find((x) => x.id === sessionId)
        if (s) s.status = status
      }
    })
  }

  return { sessions, openSession, closeSession, renameSession, statusOf, subscribe }
})
