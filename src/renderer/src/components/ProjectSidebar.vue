<script setup lang="ts">
import { ref } from 'vue'
import type { Project } from '@shared/types'
import { useProjectsStore } from '../stores/projects'
import { useGitStore } from '../stores/git'
import { useSettingsStore } from '../stores/settings'
import { useSessionsStore } from '../stores/sessions'
import AddProjectDialog from './AddProjectDialog.vue'

const projects = useProjectsStore()
const git = useGitStore()
const settings = useSettingsStore()
const sessions = useSessionsStore()
const emit = defineEmits<{ collapse: [] }>()
const showDialog = ref(false)
const editingProject = ref<Project | null>(null)
/** 正在等待二次确认删除的项目 id */
const confirmingDeleteId = ref<string | null>(null)

const statusText: Record<string, string> = {
  stopped: '已停止',
  starting: '启动中',
  running: '运行中',
  ready: '就绪',
  stopping: '停止中'
}

const statusDot: Record<string, string> = {
  stopped: 'bg-devdock-muted',
  starting: 'bg-amber-400 animate-pulse',
  running: 'bg-sky-400',
  ready: 'bg-emerald-300',
  stopping: 'bg-amber-400'
}

function statusClass(status: string): string {
  switch (status) {
    case 'ready':
      return 'text-emerald-400'
    case 'running':
      return 'text-sky-400'
    case 'stopped':
      return 'text-devdock-muted'
    default:
      return 'text-amber-400'
  }
}

function openAdd(): void {
  editingProject.value = null
  showDialog.value = true
}

function openEdit(p: Project): void {
  editingProject.value = p
  showDialog.value = true
}

function closeDialog(): void {
  showDialog.value = false
  editingProject.value = null
}

async function confirmDelete(p: Project): Promise<void> {
  confirmingDeleteId.value = null
  await projects.removeProject(p.id)
}

function onRowLeave(id: string): void {
  if (confirmingDeleteId.value === id) confirmingDeleteId.value = null
}

/** 返回项目的 Git 徽标信息（非 Git 仓库返回 null） */
function gitBadgeOf(id: string): { branch: string; dirty: boolean } | null {
  const info = git.infoOf(id)
  if (!info?.branch) return null
  return { branch: info.branch, dirty: info.dirty }
}

/** 为项目打开一个附加终端（空 shell，工作在项目目录） */
function openProjectTerminal(p: Project): void {
  sessions.openSession({
    label: `${p.name}·终端`,
    projectId: p.id,
    path: p.path,
    command: '',
    shell: p.shell
  })
}

/** 打开一个独立终端（不关联项目，默认用户主目录） */
function openStandalone(): void {
  sessions.openSession({ label: '独立终端', projectId: null, path: '', command: '' })
}
</script>

<template>
  <aside class="flex w-72 shrink-0 flex-col border-r border-devdock-border bg-devdock-panel">
    <header class="flex flex-col gap-1 border-b border-devdock-border px-4 py-3">
      <div class="flex items-center gap-2">
        <div class="h-3 w-3 rounded-[3px] bg-devdock-accent shadow-[0_0_12px_rgba(127,119,221,0.8)]"></div>
        <h1 class="text-sm font-bold tracking-wide text-devdock-text">DevDock</h1>
        <button
          class="ml-auto rounded-md p-1 text-devdock-muted transition hover:bg-devdock-hover hover:text-devdock-text"
          title="添加项目"
          aria-label="添加项目"
          @click="openAdd"
        >
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M12 5v14M5 12h14" stroke-linecap="round" />
          </svg>
        </button>
        <button
          class="rounded-md p-1 text-devdock-muted transition hover:bg-devdock-hover hover:text-devdock-text"
          title="折叠侧栏"
          aria-label="折叠侧栏"
          @click="emit('collapse')"
        >
          <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <path d="M15 18l-6-6 6-6" stroke-linecap="round" stroke-linejoin="round" />
          </svg>
        </button>
      </div>
      <p class="text-[11px] text-devdock-muted">开发环境 · 终端启动器</p>
    </header>

    <div class="flex gap-2 border-b border-devdock-border p-3">
      <button
        class="flex-1 rounded-md bg-devdock-accent px-2 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 active:scale-[0.98]"
        @click="projects.startAll"
      >
        全部启动
      </button>
      <button
        class="flex-1 rounded-md border border-devdock-border px-2 py-1.5 text-xs text-devdock-muted transition hover:bg-devdock-hover hover:text-devdock-text active:scale-[0.98]"
        @click="projects.stopAll"
      >
        全部停止
      </button>
    </div>

    <!-- 启动配置组 -->
    <div v-if="projects.profiles.length > 0" class="border-b border-devdock-border p-3">
      <div class="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-devdock-muted">配置组</div>
      <div class="flex flex-wrap gap-1.5">
        <button
          v-for="pf in projects.profiles"
          :key="pf.id"
          class="rounded-md border border-devdock-border px-2 py-1 text-[11px] text-devdock-muted transition hover:border-devdock-accent hover:text-devdock-text"
          :title="`一键启动：${pf.projectIds.join(', ')}`"
          @click="projects.startProfile(pf.id)"
        >
          {{ pf.name }}
        </button>
      </div>
    </div>

    <ul class="flex-1 space-y-1 overflow-y-auto p-2">
      <li v-for="p in projects.projects" :key="p.id">
        <label
          class="group flex cursor-pointer flex-col gap-1 rounded-md border px-2.5 py-2 transition"
          :class="
            projects.isActive(p.id)
              ? 'border-devdock-border bg-devdock-hover'
              : 'border-transparent hover:border-devdock-border hover:bg-devdock-hover'
          "
          @mouseleave="onRowLeave(p.id)"
        >
          <div class="flex items-center gap-2">
            <input
              type="checkbox"
              class="accent-devdock-accent"
              :checked="projects.isActive(p.id)"
              @change="projects.toggleProject(p.id)"
            />
            <span class="h-2.5 w-2.5 shrink-0 rounded-full" :style="{ backgroundColor: p.color || '#7f77dd' }"></span>
            <span class="min-w-0 flex-1 truncate text-xs font-semibold text-devdock-text">{{ p.name }}</span>
            <span
              class="flex shrink-0 items-center gap-1.5 text-[10px]"
              :class="statusClass(projects.statusOf(p.id))"
            >
              <span class="h-1.5 w-1.5 rounded-full" :class="statusDot[projects.statusOf(p.id)]"></span>
              {{ statusText[projects.statusOf(p.id)] }}
            </span>
          </div>

          <div class="flex items-center gap-1 pl-6">
            <!-- Git 分支徽标 -->
            <template v-if="settings.preferences.gitStatus && gitBadgeOf(p.id)">
              <span
                class="flex shrink-0 items-center gap-1 rounded bg-devdock-hover px-1.5 py-px text-[9px] text-devdock-muted"
                :title="`分支：${gitBadgeOf(p.id)!.branch}${gitBadgeOf(p.id)!.dirty ? '（有未提交变更）' : ''}`"
              >
                <svg class="h-2.5 w-2.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                  <circle cx="6" cy="6" r="3" />
                  <circle cx="6" cy="18" r="3" />
                  <circle cx="18" cy="6" r="3" />
                  <path d="M6 9v6M18 9a9 9 0 01-9 9" stroke-linecap="round" />
                </svg>
                {{ gitBadgeOf(p.id)!.branch }}
                <span
                  v-if="gitBadgeOf(p.id)!.dirty"
                  class="h-1.5 w-1.5 rounded-full bg-amber-400"
                  title="有未提交变更"
                ></span>
              </span>
            </template>
            <span class="min-w-0 flex-1 truncate text-[10px] text-devdock-muted" :title="p.path">{{ p.path }}</span>

            <!-- 删除二次确认 -->
            <template v-if="confirmingDeleteId === p.id">
              <button
                class="shrink-0 text-[10px] text-rose-400 transition hover:text-rose-300"
                @click.stop="confirmDelete(p)"
              >
                确认删除
              </button>
              <button
                class="shrink-0 text-[10px] text-devdock-muted transition hover:text-devdock-text"
                @click.stop="confirmingDeleteId = null"
              >
                取消
              </button>
            </template>

            <!-- 操作按钮组（hover 显示；与目录明显区分：带边框的背景组） -->
            <template v-else>
              <span
                class="flex shrink-0 items-center gap-0.5 rounded-md border border-devdock-border bg-devdock-panel p-0.5 opacity-0 transition group-hover:opacity-100"
              >
                <button
                  class="flex h-5 w-5 items-center justify-center rounded text-emerald-400 transition hover:bg-emerald-400/15"
                  title="打开该项目的新终端（空 shell）"
                  aria-label="打开新终端"
                  @click.stop="openProjectTerminal(p)"
                >
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <rect x="3" y="4" width="18" height="14" rx="2" />
                    <path d="M7 9l3 2-3 2M13 14h4" stroke-linecap="round" stroke-linejoin="round" />
                  </svg>
                </button>
                <button
                  class="flex h-5 w-5 items-center justify-center rounded text-devdock-muted transition hover:bg-devdock-hover hover:text-devdock-text"
                  title="编辑项目"
                  aria-label="编辑项目"
                  @click.stop="openEdit(p)"
                >
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M11 4H4a2 2 0 00-2 2v14a2 2 0 002 2h14a2 2 0 002-2v-7" />
                    <path d="M18.5 2.5a2.121 2.121 0 013 3L12 15l-4 1 1-4 9.5-9.5z" />
                  </svg>
                </button>
                <button
                  class="flex h-5 w-5 items-center justify-center rounded text-devdock-muted transition hover:bg-rose-400/10 hover:text-rose-400"
                  title="删除项目"
                  aria-label="删除项目"
                  @click.stop="confirmingDeleteId = p.id"
                >
                  <svg class="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
                    <path d="M3 6h18M8 6V4a2 2 0 012-2h4a2 2 0 012 2v2m3 0v14a2 2 0 01-2 2H7a2 2 0 01-2-2V6h14z" />
                  </svg>
                </button>
              </span>
            </template>
          </div>
        </label>
      </li>
    </ul>

    <footer class="flex items-center gap-2 border-t border-devdock-border px-3 py-2 text-[10px] text-devdock-muted">
      <button
        class="flex shrink-0 items-center gap-1 rounded-md border border-devdock-border px-2 py-1 text-[11px] transition hover:border-devdock-accent hover:text-devdock-text"
        title="打开一个不关联项目的独立终端"
        @click="openStandalone"
      >
        <svg class="h-3 w-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M4 6l6 6-6 6M11 18h9" stroke-linecap="round" stroke-linejoin="round" />
        </svg>
        独立终端
      </button>
      <span class="min-w-0 flex-1 truncate text-right">
        共 {{ projects.projects.length }} 个项目 · {{ projects.runningCount }} 运行中
      </span>
    </footer>

    <AddProjectDialog
      v-if="showDialog"
      :initial="editingProject ?? undefined"
      @close="closeDialog"
    />
  </aside>
</template>
