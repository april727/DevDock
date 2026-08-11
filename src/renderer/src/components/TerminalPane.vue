<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import type { Project } from '@shared/types'
import { useLayoutStore } from '../stores/layout'
import { useSessionsStore } from '../stores/sessions'
import { useProjectsStore } from '../stores/projects'
import { useSettingsStore } from '../stores/settings'
import { useTerminal } from '../composables/useTerminal'

const props = defineProps<{
  pane: {
    key: string
    kind: 'project' | 'session'
    label: string
    project: Project | null
    status: string
    sessionId?: string
  }
  isPrimary: boolean
}>()
const emit = defineEmits<{ promote: [] }>()

const layout = useLayoutStore()
const sessions = useSessionsStore()
const projects = useProjectsStore()

const containerRef = ref<HTMLElement | null>(null)
const paneRef = ref<HTMLElement | null>(null)

const terminal = useTerminal({
  id: props.pane.kind === 'session' ? props.pane.sessionId! : props.pane.project!.id,
  kind: props.pane.kind
})

// 终端明暗配色（全局统一，独立于 UI 主题，持久化）
const settings = useSettingsStore()
watch(
  () => settings.preferences.terminalTheme,
  (t) => terminal.setTerminalTheme(t === 'dark')
)

// 浏览器预览：有关联项目且配了端口才可切换
const previewMode = ref(false)
const previewUrl = computed(() =>
  props.pane.project?.port ? `http://localhost:${props.pane.project.port}` : ''
)

function togglePreview(): void {
  if (!props.pane.project?.port) return
  previewMode.value = !previewMode.value
  if (!previewMode.value) terminal.focus()
}

// 关闭面板：会话终端只关它自己；项目主终端停止并取消勾选
function closePane(): void {
  if (props.pane.kind === 'session' && props.pane.sessionId) {
    sessions.closeSession(props.pane.sessionId)
  } else if (props.pane.project) {
    void projects.toggleProject(props.pane.project.id)
  }
}

// 重命名（仅会话终端）
const renaming = ref(false)
const renameValue = ref('')

function startRename(): void {
  if (props.pane.kind !== 'session') return
  renameValue.value = props.pane.label
  renaming.value = true
  void nextTick(() => renameInputRef.value?.focus())
}

const renameInputRef = ref<HTMLInputElement | null>(null)

function commitRename(): void {
  renaming.value = false
  if (props.pane.sessionId && renameValue.value.trim()) {
    sessions.renameSession(props.pane.sessionId, renameValue.value)
  }
}

/* 搜索条 */
const searchOpen = ref(false)
const searchTerm = ref('')
const searchInfo = ref({ index: 0, count: 0 })
const searchInputRef = ref<HTMLInputElement | null>(null)
let searchUnsub: (() => void) | null = null

function openSearch(): void {
  searchOpen.value = true
  searchInfo.value = { index: 0, count: 0 }
  searchUnsub = terminal.onSearchResults((e) => {
    searchInfo.value = { index: e.resultCount > 0 ? e.resultIndex + 1 : 0, count: e.resultCount }
  })
  void nextTick(() => searchInputRef.value?.focus())
}

function closeSearch(): void {
  searchOpen.value = false
  searchTerm.value = ''
  searchInfo.value = { index: 0, count: 0 }
  terminal.clearSearch()
  searchUnsub?.()
  searchUnsub = null
  terminal.focus()
}

function onSearchInput(): void {
  if (!searchTerm.value) {
    terminal.clearSearch()
    searchInfo.value = { index: 0, count: 0 }
    return
  }
  terminal.searchNext(searchTerm.value)
}

function next(): void {
  if (searchTerm.value) terminal.searchNext(searchTerm.value)
}

function prev(): void {
  if (searchTerm.value) terminal.searchPrevious(searchTerm.value)
}

/** 捕获阶段拦截 Ctrl+F，避免发给底层 PTY */
function onPaneKeydown(e: KeyboardEvent): void {
  if (e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && (e.key === 'f' || e.key === 'F')) {
    e.preventDefault()
    e.stopPropagation()
    openSearch()
  }
}

onMounted(() => {
  if (containerRef.value) {
    void terminal.mount(containerRef.value).then(() => {
      terminal.setTerminalTheme(settings.preferences.terminalTheme === 'dark')
    })
  }
  paneRef.value?.addEventListener('keydown', onPaneKeydown, true)
})

onBeforeUnmount(() => {
  paneRef.value?.removeEventListener('keydown', onPaneKeydown, true)
  searchUnsub?.()
  searchUnsub = null
  terminal.dispose()
})
</script>

<template>
  <div
    ref="paneRef"
    class="flex h-full w-full flex-col overflow-hidden rounded-lg border border-devdock-border bg-devdock-panel/60 shadow-[0_0_0_1px_rgba(0,0,0,0.4)]"
  >
    <header
      class="flex h-8 shrink-0 select-none items-center gap-2 border-b border-devdock-border px-3 transition-colors"
      :class="
        isPrimary
          ? 'bg-devdock-hover'
          : 'cursor-pointer bg-devdock-panel hover:bg-devdock-hover'
      "
      :title="isPrimary ? '主窗口' : '点击设为主窗口'"
      @click="!isPrimary && emit('promote')"
    >
      <span
        class="h-2 w-2 shrink-0 rounded-full"
        :style="{ backgroundColor: pane.project?.color || '#7f77dd' }"
      ></span>

      <!-- 标题（会话终端可双击重命名） -->
      <span
        v-if="renaming"
        class="min-w-0 flex-1"
        @click.stop
      >
        <input
          ref="renameInputRef"
          v-model="renameValue"
          type="text"
          class="w-full rounded border border-devdock-accent bg-devdock-bg px-1 text-xs text-devdock-text outline-none"
          @click.stop
          @keydown.stop
          @keydown.enter.prevent="commitRename"
          @keydown.esc.prevent="renaming = false"
          @blur="commitRename"
        />
      </span>
      <span
        v-else
        class="min-w-0 flex-1 truncate text-xs font-semibold text-devdock-text"
        :title="pane.kind === 'session' ? '双击重命名' : pane.label"
        @dblclick.stop="startRename"
      >{{ pane.label }}</span>

      <span class="hidden truncate text-[10px] text-devdock-muted sm:inline">{{ pane.kind === 'session' ? '终端' : pane.project?.id }}</span>
      <span class="ml-auto flex shrink-0 items-center gap-2 text-[10px] text-devdock-muted">
        <button
          class="flex items-center gap-1 rounded px-1.5 py-0.5 transition"
          :class="
            previewMode
              ? 'bg-devdock-accent/20 text-devdock-accent'
              : 'hover:bg-devdock-hover hover:text-devdock-text disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-transparent'
          "
          :disabled="!pane.project?.port"
          :title="pane.project?.port ? (previewMode ? '返回终端' : '浏览器预览页面') : '未配置端口，无法预览'"
          @click.stop="togglePreview"
        >
          <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="12" cy="12" r="10" />
            <path d="M2 12h20M12 2a15.3 15.3 0 014 10 15.3 15.3 0 01-4 10 15.3 15.3 0 01-4-10 15.3 15.3 0 014-10z" />
          </svg>
          {{ previewMode ? '终端' : '预览' }}
        </button>
        <button
          class="rounded p-0.5 text-devdock-muted transition hover:bg-devdock-hover hover:text-devdock-text"
          title="最小化窗口"
          aria-label="最小化窗口"
          @click.stop="layout.toggleMinimize(pane.key)"
        >
          <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M5 12h14" stroke-linecap="round" />
          </svg>
        </button>
        <button
          class="rounded p-0.5 text-devdock-muted transition hover:text-rose-400"
          title="关闭窗口"
          aria-label="关闭窗口"
          @click.stop="closePane"
        >
          <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M18 6L6 18M6 6l12 12" stroke-linecap="round" />
          </svg>
        </button>
        <template v-if="!isPrimary">
          <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M7 17L17 7M17 7H8M17 7v9" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </template>
        <span v-else class="rounded bg-devdock-accent/20 px-1.5 py-0.5 text-[9px] text-devdock-accent">主窗口</span>
      </span>
    </header>

    <!-- 日志搜索条 -->
    <div
      v-if="searchOpen"
      class="flex h-7 shrink-0 items-center gap-1.5 border-b border-devdock-border bg-devdock-panel px-2"
    >
      <input
        ref="searchInputRef"
        v-model="searchTerm"
        type="text"
        placeholder="搜索日志…"
        class="min-w-0 flex-1 bg-transparent text-[11px] text-devdock-text outline-none placeholder:text-devdock-muted"
        @input="onSearchInput"
        @keydown.enter.prevent="next"
        @keydown.shift.enter.prevent="prev"
        @keydown.esc="closeSearch"
      />
      <span class="shrink-0 text-[10px] text-devdock-muted">
        {{ searchInfo.count ? `${searchInfo.index}/${searchInfo.count}` : '0/0' }}
      </span>
      <button class="shrink-0 rounded p-0.5 text-devdock-muted transition hover:text-devdock-text" title="上一个（Shift+Enter）" @click="prev">
        <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M12 19V5m-5 5l5-5 5 5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <button class="shrink-0 rounded p-0.5 text-devdock-muted transition hover:text-devdock-text" title="下一个（Enter）" @click="next">
        <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M12 5v14m5-5l-5 5-5-5" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>
      <button class="shrink-0 rounded p-0.5 text-devdock-muted transition hover:text-devdock-text" title="关闭（Esc）" @click="closeSearch">
        <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M18 6L6 18M6 6l12 12" stroke-linecap="round" />
        </svg>
      </button>
    </div>

    <div ref="containerRef" v-show="!previewMode" class="min-h-0 w-full flex-1 overflow-hidden p-1" tabindex="0"></div>

    <!-- 浏览器预览 -->
    <div v-if="previewMode" class="relative min-h-0 w-full flex-1 bg-white">
      <iframe :src="previewUrl" title="预览" class="relative z-10 h-full w-full border-0" />
      <div class="pointer-events-none absolute inset-0 z-0 flex items-center justify-center text-xs text-zinc-400">
        {{ previewUrl }}
      </div>
    </div>
  </div>
</template>
