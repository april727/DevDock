import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { LayoutConfig } from '@shared/types'

export const useLayoutStore = defineStore('layout', () => {
  /** 主窗口项目 id（历史字段，保留） */
  const primaryId = ref<string | null>(null)
  /** 主窗口面板 key（`p:<projectId>` 或 `s:<sessionId>`；会话内有效） */
  const primaryPaneId = ref<string | null>(null)
  /** 主窗口占宽度比例 */
  const primaryRatio = ref(0.6)
  /** 左侧栏是否折叠 */
  const sidebarCollapsed = ref(false)
  /** 被最小化的面板 key（会话内有效，不持久化） */
  const minimizedIds = ref<string[]>([])

  function applyFromConfig(layout: LayoutConfig | undefined): void {
    primaryId.value = layout?.primaryId ?? null
    primaryRatio.value = layout?.primaryRatio ?? 0.6
    sidebarCollapsed.value = layout?.sidebarCollapsed ?? false
  }

  /** 点击面板标题 → 提升为主窗口（面板 key） */
  function setPrimaryPane(key: string): void {
    primaryPaneId.value = key
  }

  /** 兼容：按项目 id 提升主窗口 */
  function setPrimary(id: string): void {
    primaryId.value = id
    primaryPaneId.value = `p:${id}`
    persist()
  }

  function setRatio(r: number): void {
    primaryRatio.value = clampRatio(r)
    persist()
  }

  /** 拖拽过程中实时更新比例（不立即持久化） */
  function setRatioLive(r: number): void {
    primaryRatio.value = clampRatio(r)
  }

  /** 折叠 / 展开左侧栏 */
  function toggleSidebar(): void {
    sidebarCollapsed.value = !sidebarCollapsed.value
    persist()
  }

  /** 最小化 / 恢复某个窗口 */
  function toggleMinimize(id: string): void {
    minimizedIds.value = minimizedIds.value.includes(id)
      ? minimizedIds.value.filter((x) => x !== id)
      : [...minimizedIds.value, id]
  }

  function isMinimized(id: string): boolean {
    return minimizedIds.value.includes(id)
  }

  function persist(): void {
    void window.api.saveLayout({
      primaryId: primaryId.value,
      primaryRatio: primaryRatio.value,
      sidebarCollapsed: sidebarCollapsed.value
    })
  }

  return {
    primaryId,
    primaryPaneId,
    primaryRatio,
    sidebarCollapsed,
    minimizedIds,
    applyFromConfig,
    setPrimary,
    setPrimaryPane,
    setRatio,
    setRatioLive,
    persistLayout: persist,
    toggleSidebar,
    toggleMinimize,
    isMinimized
  }
})

function clampRatio(r: number): number {
  return Math.min(0.8, Math.max(0.35, r))
}
