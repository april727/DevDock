<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import ProjectSidebar from './components/ProjectSidebar.vue'
import TerminalGrid from './components/TerminalGrid.vue'
import StatusBar from './components/StatusBar.vue'
import SettingsDialog from './components/SettingsDialog.vue'
import CommandPalette from './components/CommandPalette.vue'
import { useProjectsStore } from './stores/projects'
import { useLayoutStore } from './stores/layout'
import { useStatsStore } from './stores/stats'
import { useSettingsStore } from './stores/settings'
import { useGitStore } from './stores/git'
import { useSessionsStore } from './stores/sessions'
import { useGlobalHotkeys } from './composables/hotkeys'

const projects = useProjectsStore()
const layout = useLayoutStore()
const stats = useStatsStore()
const settings = useSettingsStore()
const git = useGitStore()
const sessions = useSessionsStore()

const showSettings = ref(false)
const showPalette = ref(false)

function openSettings(): void {
  showPalette.value = false
  showSettings.value = true
}

// 注册全局快捷键监听（随组件挂载/卸载）
useGlobalHotkeys()

// 亮暗主题：监听偏好并应用到根节点
function applyTheme(theme: string): void {
  document.documentElement.dataset.theme = theme
}
watch(
  () => settings.preferences.theme,
  (t) => applyTheme(t),
  { immediate: true }
)

// Ctrl+K 唤起命令面板（capture 阶段拦截，终端聚焦时也生效）
function onGlobalKeydown(e: KeyboardEvent): void {
  if (e.ctrlKey && !e.shiftKey && !e.altKey && !e.metaKey && (e.key === 'k' || e.key === 'K')) {
    e.preventDefault()
    e.stopPropagation()
    if (!showPalette.value && !showSettings.value) showPalette.value = true
  }
}

onMounted(async () => {
  // 先订阅状态/资源广播，再加载配置与设置（避免错过启动事件）
  projects.subscribe()
  stats.subscribe()
  git.subscribe()
  sessions.subscribe()
  await Promise.all([projects.loadConfig(), settings.load()])
  layout.applyFromConfig(projects.config.layout)
  window.addEventListener('keydown', onGlobalKeydown, true)
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', onGlobalKeydown, true)
})
</script>

<template>
  <div class="flex h-full w-full flex-col overflow-hidden bg-devdock-bg text-devdock-text">
    <div class="flex min-h-0 flex-1">
      <div
        class="shrink-0 overflow-hidden transition-[width] duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]"
        :class="layout.sidebarCollapsed ? 'w-0' : 'w-72'"
      >
        <ProjectSidebar @collapse="layout.toggleSidebar()" />
      </div>

      <!-- 折叠后左缘展开条 -->
      <button
        v-if="layout.sidebarCollapsed"
        class="flex w-5 shrink-0 items-center justify-center border-r border-devdock-border bg-devdock-panel text-devdock-muted transition hover:bg-devdock-hover hover:text-devdock-text"
        title="展开侧栏"
        aria-label="展开侧栏"
        @click="layout.toggleSidebar()"
      >
        <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M9 18l6-6-6-6" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
      </button>

      <TerminalGrid />
    </div>
    <StatusBar @open-settings="showSettings = true" />
    <SettingsDialog v-if="showSettings" @close="showSettings = false" />
    <CommandPalette
      v-if="showPalette"
      @close="showPalette = false"
      @open-settings="openSettings"
    />
  </div>
</template>
