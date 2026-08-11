<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import type { Project } from '@shared/types'
import { useProjectsStore } from '../stores/projects'
import { useSessionsStore } from '../stores/sessions'
import { useLayoutStore } from '../stores/layout'
import TerminalPane from './TerminalPane.vue'

/** 矩形（百分比坐标，相对主区域容器） */
interface Rect {
  left: number
  top: number
  width: number
  height: number
}

/** 统一面板：项目主终端 或 附加/独立终端 */
interface GridPane {
  /** 唯一 key：项目 `p:<projectId>`，会话 `s:<sessionId>` */
  key: string
  kind: 'project' | 'session'
  label: string
  project: Project | null
  status: string
  /** 会话面板才有 */
  sessionId?: string
}

interface PaneSlot {
  pane: GridPane
  rect: Rect
  isPrimary: boolean
}

const projects = useProjectsStore()
const sessions = useSessionsStore()
const layout = useLayoutStore()

/** 统一面板列表：项目主终端 + 附加/独立终端 */
const panes = computed<GridPane[]>(() => {
  const projectPanes: GridPane[] = projects.activeProjects.map((p) => ({
    key: `p:${p.id}`,
    kind: 'project',
    label: p.name,
    project: p,
    status: projects.statusOf(p.id)
  }))
  const sessionPanes: GridPane[] = sessions.sessions.map((s) => ({
    key: `s:${s.id}`,
    kind: 'session',
    label: s.label,
    project: s.projectId ? (projects.projects.find((p) => p.id === s.projectId) ?? null) : null,
    status: s.status,
    sessionId: s.id
  }))
  return [...projectPanes, ...sessionPanes]
})

/** 未最小化的面板 */
const activePanes = computed<GridPane[]>(() => panes.value.filter((p) => !layout.isMinimized(p.key)))
/** 已最小化的面板（底部条） */
const minimizedPanes = computed<GridPane[]>(() => panes.value.filter((p) => layout.isMinimized(p.key)))

/** 主窗口（点击面板标题提升）；默认第一个 */
const primaryPane = computed<GridPane | null>(() => {
  const key = layout.primaryPaneId
  if (key && activePanes.value.some((p) => p.key === key)) {
    return activePanes.value.find((p) => p.key === key) ?? null
  }
  return activePanes.value[0] ?? null
})
const secondaryPanes = computed<GridPane[]>(() =>
  activePanes.value.filter((p) => p.key !== primaryPane.value?.key)
)

function promote(key: string): void {
  layout.setPrimaryPane(key)
}

/** 1+N 网格矩形：主窗口占左 ratio，从窗口均分右侧 */
const slots = computed<PaneSlot[]>(() => {
  const primary = primaryPane.value
  if (!primary) return []
  const secondaries = secondaryPanes.value
  const ratio = layout.primaryRatio
  const n = secondaries.length

  const list: PaneSlot[] = []
  if (n === 0) {
    list.push({ pane: primary, isPrimary: true, rect: { left: 0, top: 0, width: 100, height: 100 } })
  } else {
    list.push({ pane: primary, isPrimary: true, rect: { left: 0, top: 0, width: ratio * 100, height: 100 } })
    secondaries.forEach((p, i) => {
      list.push({
        pane: p,
        isPrimary: false,
        rect: { left: ratio * 100, top: (i * 100) / n, width: (1 - ratio) * 100, height: 100 / n }
      })
    })
  }
  return list
})

function rectStyle(r: Rect): Record<string, string> {
  return { left: `${r.left}%`, top: `${r.top}%`, width: `${r.width}%`, height: `${r.height}%` }
}

/* ---------- 拖拽分隔条调整主/从比例 ---------- */
const mainAreaRef = ref<HTMLElement | null>(null)
const dragging = ref(false)
let dragEl: HTMLElement | null = null
let moveHandler: ((e: PointerEvent) => void) | null = null
let upHandler: (() => void) | null = null

function startDrag(e: PointerEvent): void {
  if (secondaryPanes.value.length === 0) return
  e.preventDefault()
  dragging.value = true

  const el = e.target as HTMLElement
  dragEl = el
  try {
    el.setPointerCapture(e.pointerId)
  } catch {
    /* 指针捕获不可用时回退到兜底监听 */
  }

  moveHandler = (ev: PointerEvent): void => {
    const area = mainAreaRef.value
    if (!area) return
    const rect = area.getBoundingClientRect()
    if (rect.width <= 0) return
    layout.setRatioLive((ev.clientX - rect.left) / rect.width)
  }
  upHandler = (): void => {
    if (!dragging.value) return
    dragging.value = false
    layout.persistLayout()
    cleanup()
  }

  el.addEventListener('pointermove', moveHandler)
  el.addEventListener('pointerup', upHandler)
  el.addEventListener('pointercancel', upHandler)
  el.addEventListener('lostpointercapture', upHandler)
  document.addEventListener('mouseleave', upHandler)
  window.addEventListener('blur', upHandler)
}

function cleanup(): void {
  if (dragEl) {
    if (moveHandler) dragEl.removeEventListener('pointermove', moveHandler)
    if (upHandler) {
      dragEl.removeEventListener('pointerup', upHandler)
      dragEl.removeEventListener('pointercancel', upHandler)
      dragEl.removeEventListener('lostpointercapture', upHandler)
    }
    dragEl = null
  }
  if (upHandler) {
    document.removeEventListener('mouseleave', upHandler)
    window.removeEventListener('blur', upHandler)
  }
  moveHandler = null
  upHandler = null
}

onBeforeUnmount(cleanup)
</script>

<template>
  <main class="relative min-w-0 flex-1 overflow-hidden bg-devdock-bg">
    <!-- 空状态 -->
    <div
      v-if="panes.length === 0"
      class="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center text-devdock-muted"
    >
      <div class="text-4xl font-light text-devdock-border">⌨</div>
      <p class="text-sm">从左侧勾选项目启动终端，或打开独立终端</p>
      <p class="text-[11px] text-devdock-muted/60">拖拽分隔条调占比 · 窗口标题可最小化 / 切换主窗口</p>
    </div>

    <template v-else>
      <!-- 主区域：只有存在最小化项时才让出底部条 -->
      <div
        ref="mainAreaRef"
        class="absolute"
        :class="minimizedPanes.length > 0 ? 'inset-0 bottom-8' : 'inset-0'"
      >
        <div
          v-for="slot in slots"
          :key="slot.pane.key"
          class="absolute p-1"
          :class="dragging ? 'transition-none' : 'transition-all duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]'"
          :style="rectStyle(slot.rect)"
        >
          <TerminalPane
            :pane="slot.pane"
            :is-primary="slot.isPrimary"
            @promote="promote(slot.pane.key)"
          />
        </div>

        <!-- 拖拽分隔条 -->
        <div
          v-if="secondaryPanes.length > 0"
          class="absolute bottom-0 top-0 z-20 w-2 -ml-1 cursor-col-resize"
          :style="{ left: `${layout.primaryRatio * 100}%` }"
          :title="dragging ? '' : '拖拽调整主窗口占比'"
          @pointerdown="startDrag"
        >
          <div
            class="mx-auto h-full w-[3px] transition-colors"
            :class="dragging ? 'bg-devdock-accent/70' : 'bg-transparent hover:bg-devdock-accent/40'"
          ></div>
        </div>
      </div>

      <!-- 底部最小化栏 -->
      <div
        v-if="minimizedPanes.length > 0"
        class="absolute inset-x-0 bottom-0 flex h-8 items-center gap-1.5 overflow-x-auto border-t border-devdock-border bg-devdock-panel px-2"
      >
        <span class="shrink-0 text-[10px] text-devdock-muted">最小化</span>
        <button
          v-for="p in minimizedPanes"
          :key="p.key"
          class="flex shrink-0 items-center gap-1.5 rounded border border-devdock-border px-2 py-0.5 text-[11px] text-devdock-muted transition hover:border-devdock-accent hover:text-devdock-text"
          :title="`恢复 ${p.label}`"
          @click="layout.toggleMinimize(p.key)"
        >
          <span class="h-1.5 w-1.5 rounded-full" :style="{ backgroundColor: p.project?.color || '#7f77dd' }"></span>
          {{ p.label }}
        </button>
      </div>
    </template>
  </main>
</template>
