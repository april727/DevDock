<script setup lang="ts">
import { computed, reactive, ref } from 'vue'
import type { Project } from '@shared/types'
import { useProjectsStore } from '../stores/projects'

const props = defineProps<{ initial?: Project }>()
const emit = defineEmits<{ close: [] }>()
const projects = useProjectsStore()

/** 编辑模式下 id 锁定；添加模式则由名称自动生成 */
const isEdit = computed(() => !!props.initial)

const form = reactive({
  name: props.initial?.name ?? '',
  path: props.initial?.path ?? '',
  command: props.initial?.command ?? 'npm run dev',
  shell: props.initial?.shell ?? '',
  port: props.initial?.port ? String(props.initial.port) : '',
  color: props.initial?.color || '#7f77dd',
  autoStart: props.initial?.autoStart ?? false
})

const error = ref('')
const saving = ref(false)

const PRESET_COLORS = ['#7f77dd', '#4da3ff', '#ffb454', '#22c55e', '#f43f5e', '#eab308', '#22d3ee', '#a3e635']

const SHELL_OPTIONS = [
  { value: '', label: '系统默认' },
  { value: 'cmd', label: 'CMD' },
  { value: 'powershell', label: 'PowerShell' },
  { value: 'git-bash', label: 'Git Bash' },
  { value: 'wsl', label: 'WSL' }
]

function slugify(name: string): string {
  return name
    .toLowerCase()
    .trim()
    .replace(/\s+/g, '-')
    .replace(/[^a-z0-9_-]/g, '')
    .replace(/-+/g, '-')
}

/** 由名称自动生成唯一 id（冲突时追加 -2、-3…），仅添加模式使用 */
const autoId = computed(() => {
  const base = slugify(form.name) || `project-${Date.now().toString(36)}`
  let id = base
  let n = 2
  while (projects.projects.some((p) => p.id === id)) {
    id = `${base}-${n++}`
  }
  return id
})

const displayId = computed(() => props.initial?.id ?? autoId.value)

async function submit(): Promise<void> {
  error.value = ''
  saving.value = true
  try {
    const project: Project = {
      id: displayId.value,
      name: form.name,
      path: form.path,
      command: form.command,
      shell: form.shell || undefined,
      port: form.port ? parseInt(form.port, 10) : undefined,
      color: form.color || undefined,
      autoStart: form.autoStart
    }
    const res = isEdit.value ? await projects.updateProject(project) : await projects.addProject(project)
    if (res.ok) {
      emit('close')
    } else {
      error.value = res.error ?? '保存失败'
    }
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      :aria-label="isEdit ? '编辑项目' : '添加项目'"
    >
      <div
        class="w-[460px] max-w-[90vw] overflow-hidden rounded-xl border border-devdock-border bg-devdock-panel shadow-2xl"
        @keydown.esc="emit('close')"
      >
        <header class="flex items-center justify-between border-b border-devdock-border px-5 py-3.5">
          <h2 class="text-sm font-bold text-devdock-text">{{ isEdit ? '编辑项目' : '添加启动项目' }}</h2>
          <button
            class="rounded-md p-1 text-devdock-muted transition hover:bg-devdock-hover hover:text-devdock-text"
            aria-label="关闭"
            @click="emit('close')"
          >
            <svg class="h-4 w-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2">
              <path d="M18 6L6 18M6 6l12 12" stroke-linecap="round" />
            </svg>
          </button>
        </header>

        <div class="space-y-4 px-5 py-4">
          <div class="grid grid-cols-2 gap-3">
            <label class="col-span-2 flex flex-col gap-1">
              <span class="text-[11px] text-devdock-muted">名称 <i class="text-devdock-accent">*</i></span>
              <input
                v-model.trim="form.name"
                type="text"
                placeholder="例如 StudyFlow"
                class="rounded-md border border-devdock-border bg-devdock-bg px-2.5 py-1.5 text-xs text-devdock-text outline-none transition focus:border-devdock-accent"
                autofocus
              />
            </label>

            <label class="flex flex-col gap-1">
              <span class="text-[11px] text-devdock-muted">{{ isEdit ? '标识 id（不可修改）' : '标识 id（自动生成）' }}</span>
              <input
                :value="displayId"
                type="text"
                readonly
                class="cursor-not-allowed rounded-md border border-devdock-border bg-devdock-bg/50 px-2.5 py-1.5 text-xs text-devdock-muted"
              />
            </label>

            <label class="flex flex-col gap-1">
              <span class="text-[11px] text-devdock-muted">端口（可选）</span>
              <input
                v-model="form.port"
                type="number"
                min="1"
                max="65535"
                placeholder="例如 5173"
                class="rounded-md border border-devdock-border bg-devdock-bg px-2.5 py-1.5 text-xs text-devdock-text outline-none transition focus:border-devdock-accent"
              />
            </label>

            <label class="col-span-2 flex flex-col gap-1">
              <span class="text-[11px] text-devdock-muted">项目路径 <i class="text-devdock-accent">*</i></span>
              <input
                v-model.trim="form.path"
                type="text"
                placeholder="绝对路径，例如 D:/Projects/studyflow"
                class="rounded-md border border-devdock-border bg-devdock-bg px-2.5 py-1.5 text-xs text-devdock-text outline-none transition focus:border-devdock-accent"
              />
            </label>

            <label class="col-span-2 flex flex-col gap-1">
              <span class="text-[11px] text-devdock-muted">启动命令 <i class="text-devdock-accent">*</i></span>
              <input
                v-model.trim="form.command"
                type="text"
                placeholder="npm run dev"
                class="rounded-md border border-devdock-border bg-devdock-bg px-2.5 py-1.5 text-xs text-devdock-text outline-none transition focus:border-devdock-accent"
              />
            </label>

            <label class="col-span-2 flex flex-col gap-1">
              <span class="text-[11px] text-devdock-muted">Shell</span>
              <select
                v-model="form.shell"
                class="rounded-md border border-devdock-border bg-devdock-bg px-2.5 py-1.5 text-xs text-devdock-text outline-none transition focus:border-devdock-accent"
              >
                <option v-for="opt in SHELL_OPTIONS" :key="opt.value" :value="opt.value">
                  {{ opt.label }}
                </option>
              </select>
            </label>

            <div class="col-span-2 flex flex-col gap-1.5">
              <span class="text-[11px] text-devdock-muted">强调色</span>
              <div class="flex items-center gap-2">
                <div v-for="c in PRESET_COLORS" :key="c" class="flex">
                  <button
                    type="button"
                    class="h-5 w-5 rounded-full border-2 transition hover:scale-110"
                    :class="form.color === c ? 'border-white' : 'border-transparent'"
                    :style="{ backgroundColor: c }"
                    :aria-label="`颜色 ${c}`"
                    @click="form.color = c"
                  ></button>
                </div>
                <label class="ml-auto flex items-center gap-1.5 text-[10px] text-devdock-muted">
                  自定义
                  <input v-model="form.color" type="color" class="h-5 w-7 cursor-pointer border-0 bg-transparent" />
                </label>
              </div>
            </div>

            <label class="col-span-2 flex cursor-pointer items-center gap-2 text-[11px] text-devdock-muted">
              <input v-model="form.autoStart" type="checkbox" class="accent-devdock-accent" />
              随应用启动自动运行
            </label>

            <p
              v-if="isEdit && projects.isActive(displayId)"
              class="col-span-2 rounded-md border border-amber-500/30 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-amber-400"
            >
              该项目正在运行，修改将在下次启动时生效。
            </p>

            <p
              v-if="error"
              class="col-span-2 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-400"
            >
              {{ error }}
            </p>
          </div>
        </div>

        <footer class="flex justify-end gap-2 border-t border-devdock-border px-5 py-3.5">
          <button
            class="rounded-md border border-devdock-border px-3 py-1.5 text-xs text-devdock-muted transition hover:bg-devdock-hover hover:text-devdock-text"
            @click="emit('close')"
          >
            取消
          </button>
          <button
            class="rounded-md bg-devdock-accent px-3 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-50"
            :disabled="saving"
            @click="submit"
          >
            {{ saving ? '保存中…' : isEdit ? '保存修改' : '保存' }}
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>
