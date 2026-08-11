<script setup lang="ts">
import { computed } from 'vue'
import { useProjectsStore } from '../stores/projects'
import { useLayoutStore } from '../stores/layout'
import { useStatsStore } from '../stores/stats'
import { useSettingsStore } from '../stores/settings'

const projects = useProjectsStore()
const layout = useLayoutStore()
const stats = useStatsStore()
const settings = useSettingsStore()

const emit = defineEmits<{ 'open-settings': [] }>()

// 从实际激活的项目里找主窗口（与 TerminalGrid 的回退逻辑一致）
const primaryName = computed(
  () =>
    projects.activeProjects.find((p) => p.id === layout.primaryId)?.name ??
    projects.activeProjects[0]?.name ??
    '—'
)
</script>

<template>
  <footer
    class="flex h-8 shrink-0 items-center gap-5 border-t border-devdock-border bg-devdock-panel px-4 text-[11px] text-devdock-muted"
  >
    <span class="flex items-center gap-1.5">
      <span class="h-1.5 w-1.5 rounded-full bg-emerald-400"></span>
      <b class="text-emerald-400">{{ projects.readyCount }}</b>
      就绪
    </span>
    <span class="flex items-center gap-1.5">
      <span class="h-1.5 w-1.5 rounded-full bg-sky-400"></span>
      <b class="text-sky-400">{{ projects.runningCount }}</b>
      运行中
    </span>
    <span class="flex items-center gap-1.5">
      <span class="h-1.5 w-1.5 rounded-full bg-amber-400"></span>
      <b class="text-amber-400">{{ projects.startingCount }}</b>
      启动中
    </span>
    <span class="hidden lg:inline">
      共 <b class="text-devdock-text">{{ projects.projects.length }}</b>
      个项目
    </span>
    <span class="hidden md:inline">
      主窗口：<span class="text-devdock-text">{{ primaryName }}</span>
    </span>
    <template v-if="settings.preferences.resourceMonitor">
      <span class="flex items-center gap-1.5" title="所有运行项目进程树的 CPU / 内存总和">
        <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M5 21V8m7 13V3m7 18v-7" stroke-linecap="round" />
        </svg>
        CPU <b class="text-devdock-text">{{ stats.cpu }}%</b>
      </span>
      <span class="flex items-center gap-1.5">
        <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <rect x="2" y="4" width="20" height="16" rx="2" />
          <path d="M2 9h20M7 14h3" stroke-linecap="round" />
        </svg>
        内存 <b class="text-devdock-text">{{ stats.formatMemory(stats.memoryMB) }}</b>
      </span>
    </template>

    <span class="ml-auto flex items-center gap-2">
      <span>主窗占比</span>
      <input
        type="range"
        min="0.35"
        max="0.8"
        step="0.01"
        class="w-32 accent-devdock-accent"
        :value="layout.primaryRatio"
        @input="layout.setRatio(parseFloat(($event.target as HTMLInputElement).value))"
      />
      <span class="w-9 text-right text-devdock-text">{{ Math.round(layout.primaryRatio * 100) }}%</span>
      <button
        class="ml-1 rounded-md p-1 text-devdock-muted transition hover:bg-devdock-hover hover:text-devdock-text"
        title="设置"
        aria-label="设置"
        @click="emit('open-settings')"
      >
        <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <circle cx="12" cy="12" r="3" />
          <path
            d="M19.4 15a1.65 1.65 0 00.33 1.82l.06.06a2 2 0 11-2.83 2.83l-.06-.06a1.65 1.65 0 00-1.82-.33 1.65 1.65 0 00-1 1.51V21a2 2 0 11-4 0v-.09a1.65 1.65 0 00-1-1.51 1.65 1.65 0 00-1.82.33l-.06.06a2 2 0 11-2.83-2.83l.06-.06a1.65 1.65 0 00.33-1.82 1.65 1.65 0 00-1.51-1H3a2 2 0 110-4h.09a1.65 1.65 0 001.51-1 1.65 1.65 0 00-.33-1.82l-.06-.06a2 2 0 112.83-2.83l.06.06a1.65 1.65 0 001.82.33h0a1.65 1.65 0 001-1.51V3a2 2 0 114 0v.09a1.65 1.65 0 001 1.51h0a1.65 1.65 0 001.82-.33l.06-.06a2 2 0 112.83 2.83l-.06.06a1.65 1.65 0 00-.33 1.82v0a1.65 1.65 0 001.51 1H21a2 2 0 110 4h-.09a1.65 1.65 0 00-1.51 1z"
          />
        </svg>
      </button>
    </span>
  </footer>
</template>
