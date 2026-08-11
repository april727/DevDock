import { onBeforeUnmount, onMounted } from 'vue'
import { useLayoutStore } from '../stores/layout'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'

/* ---------- 快捷键工具（录制与匹配共用） ---------- */

/** 把 KeyboardEvent 解析为规范化组合键数组，如 ['Ctrl','Shift','A'] */
export function eventKeys(e: KeyboardEvent): string[] {
  const keys: string[] = []
  if (e.ctrlKey) keys.push('Ctrl')
  if (e.altKey) keys.push('Alt')
  if (e.shiftKey) keys.push('Shift')
  if (e.metaKey) keys.push('Meta')
  const main = normalizeKey(e.key)
  if (main) keys.push(main)
  return keys
}

/** 纯修饰键按下（如只按 Ctrl）返回 null，不构成完整快捷键 */
function normalizeKey(key: string): string | null {
  if (!key) return null
  if (key === 'Control' || key === 'Shift' || key === 'Alt' || key === 'Meta') return null
  return key.length === 1 ? key.toUpperCase() : key
}

/** 顺序无关的比较两个组合键是否相等 */
export function sameKeys(a: string[], b: string[]): boolean {
  if (a.length !== b.length) return false
  const set = new Set(b)
  return a.every((k) => set.has(k))
}

/** 判断事件组合键是否 = 指定前缀修饰键 + 一个主键（用于数字键切换） */
export function sameModifier(keys: string[], modifier: string[]): boolean {
  if (keys.length !== modifier.length + 1) return false
  return modifier.every((m) => keys.includes(m))
}

/** 事件是否携带主数字键 1~9，返回数字或 null（用 e.code 识别，不受 Shift 影响） */
export function numberKey(e: KeyboardEvent): number | null {
  const m = /^Digit([1-9])$/.exec(e.code || '')
  if (m) return Number(m[1])
  if (e.key >= '1' && e.key <= '9') return Number(e.key)
  return null
}

/* ---------- 全局快捷键监听 ---------- */

export function useGlobalHotkeys(): void {
  const settings = useSettingsStore()
  const projects = useProjectsStore()
  const layout = useLayoutStore()

  function handler(e: KeyboardEvent): void {
    // 设置面板打开时暂停全局快捷键
    if (settings.blocking) return
    // 焦点在输入类控件时不触发（用户可能在输入框里按快捷键）
    const el = document.activeElement
    if (el && ['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) return

    const h = settings.hotkeys
    const keys = eventKeys(e)

    if (h.startAll.enabled && sameKeys(keys, h.startAll.keys)) {
      e.preventDefault()
      e.stopPropagation()
      void projects.startAll()
      return
    }
    if (h.stopAll.enabled && sameKeys(keys, h.stopAll.keys)) {
      e.preventDefault()
      e.stopPropagation()
      void projects.stopAll()
      return
    }
    if (h.focusByNumber.enabled) {
      const num = numberKey(e)
      if (num && sameModifier(keys, h.focusByNumber.modifier)) {
        e.preventDefault()
        e.stopPropagation()
        const target = projects.activeProjects[num - 1]
        if (target) layout.setPrimaryPane(`p:${target.id}`)
      }
    }
  }

  onMounted(() => window.addEventListener('keydown', handler, true))
  onBeforeUnmount(() => window.removeEventListener('keydown', handler, true))
}
