<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useProjectsStore } from '../stores/projects'
import { useLayoutStore } from '../stores/layout'
import { useSettingsStore } from '../stores/settings'
import { useSessionsStore } from '../stores/sessions'

const emit = defineEmits<{ close: []; 'open-settings': [] }>()
const projects = useProjectsStore()
const layout = useLayoutStore()
const settings = useSettingsStore()
const sessions = useSessionsStore()

interface Command {
  id: string
  title: string
  hint: string
  group: string
  run: () => void
}

const query = ref('')
const inputRef = ref<HTMLInputElement | null>(null)
const listRef = ref<HTMLElement | null>(null)
const selectedIndex = ref(0)

/** 根据当前项目/状态动态生成命令列表 */
const commands = computed<Command[]>(() => {
  const list: Command[] = []

  // 启动
  list.push({
    id: 'start-all',
    title: '全部启动',
    hint: '启动所有项目',
    group: '启动',
    run: () => void projects.startAll()
  })
  for (const p of projects.projects) {
    if (!projects.isActive(p.id)) {
      list.push({
        id: `start-${p.id}`,
        title: `启动：${p.name}`,
        hint: p.path,
        group: '启动',
        run: () => void projects.startProject(p.id)
      })
    }
  }

  // 停止
  list.push({
    id: 'stop-all',
    title: '全部停止',
    hint: '停止所有项目',
    group: '停止',
    run: () => void projects.stopAll()
  })
  for (const p of projects.activeProjects) {
    list.push({
      id: `stop-${p.id}`,
      title: `停止：${p.name}`,
      hint: p.path,
      group: '停止',
      run: () => void projects.toggleProject(p.id)
    })
  }

  // 主窗口
  for (const p of projects.activeProjects) {
    list.push({
      id: `primary-${p.id}`,
      title: `设为主窗口：${p.name}`,
      hint: '切换监控主窗口',
      group: '主窗口',
      run: () => layout.setPrimaryPane(`p:${p.id}`)
    })
  }

  // 配置组
  for (const pf of projects.profiles) {
    list.push({
      id: `profile-${pf.id}`,
      title: `启动配置组：${pf.name}`,
      hint: pf.projectIds.join(', '),
      group: '配置组',
      run: () => void projects.startProfile(pf.id)
    })
  }

  // 打开终端
  for (const p of projects.projects) {
    list.push({
      id: `new-term-${p.id}`,
      title: `打开新终端：${p.name}`,
      hint: `空 shell · ${p.path}`,
      group: '终端',
      run: () =>
        sessions.openSession({
          label: `${p.name}·终端`,
          projectId: p.id,
          path: p.path,
          command: '',
          shell: p.shell
        })
    })
  }
  list.push({
    id: 'new-standalone',
    title: '打开独立终端',
    hint: '不关联项目 · 用户主目录',
    group: '终端',
    run: () => sessions.openSession({ label: '独立终端', projectId: null, path: '', command: '' })
  })

  // 操作
  list.push({
    id: 'toggle-sidebar',
    title: layout.sidebarCollapsed ? '展开侧栏' : '折叠侧栏',
    hint: '切换左侧项目栏',
    group: '操作',
    run: () => layout.toggleSidebar()
  })
  list.push({
    id: 'open-settings',
    title: '打开设置',
    hint: '快捷键与性能选项',
    group: '操作',
    run: () => emit('open-settings')
  })

  return list
})

/** 按关键词过滤 */
const filtered = computed(() => {
  const q = query.value.trim().toLowerCase()
  if (!q) return commands.value
  return commands.value.filter(
    (c) => c.title.toLowerCase().includes(q) || c.hint.toLowerCase().includes(q)
  )
})

function execute(cmd?: Command): void {
  if (!cmd) return
  cmd.run()
  emit('close')
}

function onInputKeydown(e: KeyboardEvent): void {
  if (e.key === 'ArrowDown') {
    e.preventDefault()
    if (filtered.value.length === 0) return
    selectedIndex.value = Math.min(selectedIndex.value + 1, filtered.value.length - 1)
  } else if (e.key === 'ArrowUp') {
    e.preventDefault()
    if (filtered.value.length === 0) return
    selectedIndex.value = Math.max(selectedIndex.value - 1, 0)
  } else if (e.key === 'Enter') {
    e.preventDefault()
    execute(filtered.value[selectedIndex.value])
  } else if (e.key === 'Escape') {
    emit('close')
  }
}

watch(query, () => {
  selectedIndex.value = 0
})

watch(selectedIndex, () => {
  const el = listRef.value?.querySelector(`[data-index="${selectedIndex.value}"]`)
  el?.scrollIntoView({ block: 'nearest' })
})

onMounted(() => {
  settings.blocking = true // 打开命令面板时暂停全局快捷键
  void nextTick(() => inputRef.value?.focus())
})

onBeforeUnmount(() => {
  settings.blocking = false
})
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-50 flex items-start justify-center bg-black/40 pt-[12vh] backdrop-blur-[2px]"
      @click.self="emit('close')"
    >
      <div class="w-[560px] max-w-[92vw] overflow-hidden rounded-xl border border-devdock-border bg-devdock-panel shadow-2xl">
        <div class="flex items-center gap-2 border-b border-devdock-border px-3">
          <svg class="h-4 w-4 shrink-0 text-devdock-muted" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
            <circle cx="11" cy="11" r="7" />
            <path d="M21 21l-4.35-4.35" stroke-linecap="round" />
          </svg>
          <input
            ref="inputRef"
            v-model="query"
            type="text"
            placeholder="输入命令或项目名…（↑↓ 选择，Enter 执行，Esc 关闭）"
            class="w-full bg-transparent py-3 text-sm text-devdock-text outline-none placeholder:text-devdock-muted"
            @keydown="onInputKeydown"
          />
        </div>

        <div ref="listRef" class="max-h-[50vh] overflow-y-auto p-1.5">
          <div v-if="filtered.length === 0" class="px-3 py-8 text-center text-xs text-devdock-muted">
            没有匹配的命令
          </div>
          <div
            v-for="(cmd, i) in filtered"
            :key="cmd.id"
            :data-index="i"
            class="cursor-pointer rounded-md px-2.5 py-2"
            :class="i === selectedIndex ? 'bg-devdock-accent/15' : ''"
            @click="execute(cmd)"
            @mousemove="selectedIndex = i"
          >
            <div class="flex items-center gap-2">
              <span class="min-w-0 flex-1 truncate text-xs font-medium text-devdock-text">{{ cmd.title }}</span>
              <span class="shrink-0 text-[9px] uppercase tracking-wider text-devdock-muted">{{ cmd.group }}</span>
            </div>
            <div class="truncate text-[10px] text-devdock-muted">{{ cmd.hint }}</div>
          </div>
        </div>
      </div>
    </div>
  </Teleport>
</template>
