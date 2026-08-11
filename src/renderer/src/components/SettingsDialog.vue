<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useSettingsStore } from '../stores/settings'
import { eventKeys, sameKeys } from '../composables/hotkeys'

const emit = defineEmits<{ close: [] }>()
const settings = useSettingsStore()

/** 正在录制快捷键的动作 id（null = 未在录制） */
const recording = ref<string | null>(null)
const error = ref('')

const focusModifiers = computed(() => settings.hotkeys.focusByNumber.modifier)
const focusDisplay = computed(() => {
  const mods = focusModifiers.value
  return mods.length > 0 ? `${mods.join(' + ')} + 1~9` : '未选择前缀键'
})

/** 性能与行为偏好开关列表 */
const PREFERENCE_ROWS = [
  { key: 'resourceMonitor', label: '资源监控', desc: '状态栏显示项目 CPU / 内存（关闭可消除 wmic 轮询）' },
  { key: 'sessionRestore', label: '自动恢复会话', desc: '启动时自动拉起上次运行的项目' },
  { key: 'trayMinimize', label: '关闭窗口最小化到托盘', desc: '关闭后仍在后台运行；关闭此项则关窗即退出' },
  { key: 'notifications', label: '系统通知', desc: '项目就绪 / 退出时弹系统通知' },
  { key: 'portProbe', label: '端口就绪检测', desc: '项目端口可达时状态变为「就绪」' },
  { key: 'gitStatus', label: 'Git 状态', desc: '侧栏显示各项目分支 / 脏状态（每 5s 采集）' }
] as const

function findConflict(action: string, keys: string[]): string | null {
  const h = settings.hotkeys
  if (action !== 'startAll' && h.startAll.enabled && sameKeys(h.startAll.keys, keys)) return '全部启动'
  if (action !== 'stopAll' && h.stopAll.enabled && sameKeys(h.stopAll.keys, keys)) return '全部停止'
  return null
}

function onWindowKeydown(e: KeyboardEvent): void {
  if (!recording.value) return
  e.preventDefault()
  e.stopPropagation()
  if (e.key === 'Escape') {
    recording.value = null
    return
  }
  const keys = eventKeys(e)
  // 至少需要一个修饰键 + 主键
  if (keys.length < 2) return
  const conflict = findConflict(recording.value, keys)
  if (conflict) {
    error.value = `与「${conflict}」的快捷键冲突`
    return
  }
  settings.update(recording.value as 'startAll' | 'stopAll', { keys })
  recording.value = null
  error.value = ''
}

function startRecord(action: 'startAll' | 'stopAll'): void {
  recording.value = action
  error.value = ''
}

function toggleModifier(m: string): void {
  const cur = [...settings.hotkeys.focusByNumber.modifier]
  const i = cur.indexOf(m)
  if (i >= 0) cur.splice(i, 1)
  else cur.push(m)
  settings.update('focusByNumber', { modifier: cur })
}

onMounted(() => {
  // 打开设置面板即暂停全局快捷键
  settings.blocking = true
  window.addEventListener('keydown', onWindowKeydown, true)
})

onBeforeUnmount(() => {
  settings.blocking = false
  window.removeEventListener('keydown', onWindowKeydown, true)
})
</script>

<template>
  <Teleport to="body">
    <div
      class="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-[2px]"
      role="dialog"
      aria-modal="true"
      aria-label="设置"
    >
      <div
        class="flex max-h-[80vh] w-[520px] max-w-[92vw] flex-col overflow-hidden rounded-xl border border-devdock-border bg-devdock-panel shadow-2xl"
        @keydown.esc="emit('close')"
      >
        <header class="flex shrink-0 items-center justify-between border-b border-devdock-border px-5 py-3.5">
          <h2 class="text-sm font-bold text-devdock-text">设置</h2>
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

        <div class="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-5 py-4">
          <div>
            <h3 class="mb-2 text-[11px] font-semibold uppercase tracking-wider text-devdock-muted">快捷键</h3>

            <div class="space-y-2">
              <!-- 全部启动 -->
              <div class="flex items-center gap-3 rounded-md border border-devdock-border px-3 py-2.5">
                <div class="min-w-0 flex-1">
                  <div class="text-xs font-semibold text-devdock-text">全部启动</div>
                  <div class="text-[10px] text-devdock-muted">启动所有项目</div>
                </div>
                <div class="flex items-center gap-2">
                  <kbd
                    class="rounded bg-devdock-bg px-1.5 py-0.5 text-[10px] text-devdock-text"
                    :class="{ 'opacity-40': !settings.hotkeys.startAll.enabled }"
                  >
                    {{ settings.hotkeys.startAll.keys.join(' + ') }}
                  </kbd>
                  <button
                    class="rounded border border-devdock-border px-1.5 py-0.5 text-[10px] text-devdock-muted transition hover:bg-devdock-hover hover:text-devdock-text"
                    @click="startRecord('startAll')"
                  >
                    {{ recording === 'startAll' ? '按下新快捷键…' : '录制' }}
                  </button>
                  <label class="relative inline-block h-4 w-8 cursor-pointer">
                    <input
                      type="checkbox"
                      class="peer sr-only"
                      :checked="settings.hotkeys.startAll.enabled"
                      @change="settings.update('startAll', { enabled: ($event.target as HTMLInputElement).checked })"
                    />
                    <span class="absolute inset-0 rounded-full bg-devdock-soft transition peer-checked:bg-devdock-accent"></span>
                    <span class="absolute left-0.5 top-0.5 h-3 w-3 rounded-full bg-white transition peer-checked:translate-x-4"></span>
                  </label>
                </div>
              </div>

              <!-- 全部停止 -->
              <div class="flex items-center gap-3 rounded-md border border-devdock-border px-3 py-2.5">
                <div class="min-w-0 flex-1">
                  <div class="text-xs font-semibold text-devdock-text">全部停止</div>
                  <div class="text-[10px] text-devdock-muted">停止所有项目</div>
                </div>
                <div class="flex items-center gap-2">
                  <kbd
                    class="rounded bg-devdock-bg px-1.5 py-0.5 text-[10px] text-devdock-text"
                    :class="{ 'opacity-40': !settings.hotkeys.stopAll.enabled }"
                  >
                    {{ settings.hotkeys.stopAll.keys.join(' + ') }}
                  </kbd>
                  <button
                    class="rounded border border-devdock-border px-1.5 py-0.5 text-[10px] text-devdock-muted transition hover:bg-devdock-hover hover:text-devdock-text"
                    @click="startRecord('stopAll')"
                  >
                    {{ recording === 'stopAll' ? '按下新快捷键…' : '录制' }}
                  </button>
                  <label class="relative inline-block h-4 w-8 cursor-pointer">
                    <input
                      type="checkbox"
                      class="peer sr-only"
                      :checked="settings.hotkeys.stopAll.enabled"
                      @change="settings.update('stopAll', { enabled: ($event.target as HTMLInputElement).checked })"
                    />
                    <span class="absolute inset-0 rounded-full bg-devdock-soft transition peer-checked:bg-devdock-accent"></span>
                    <span class="absolute left-0.5 top-0.5 h-3 w-3 rounded-full bg-white transition peer-checked:translate-x-4"></span>
                  </label>
                </div>
              </div>

              <!-- 数字键切换主窗口 -->
              <div class="flex items-center gap-3 rounded-md border border-devdock-border px-3 py-2.5">
                <div class="min-w-0 flex-1">
                  <div class="text-xs font-semibold text-devdock-text">数字键切换主窗口</div>
                  <div class="text-[10px] text-devdock-muted">前缀键 + 数字 1~9，按激活顺序切换</div>
                </div>
                <div class="flex items-center gap-2">
                  <div class="flex items-center gap-1.5 text-[10px] text-devdock-muted">
                    <label
                      v-for="m in ['Ctrl', 'Alt', 'Shift']"
                      :key="m"
                      class="flex cursor-pointer items-center gap-1"
                    >
                      <input
                        type="checkbox"
                        class="accent-devdock-accent"
                        :checked="focusModifiers.includes(m)"
                        @change="toggleModifier(m)"
                      />
                      {{ m }}
                    </label>
                  </div>
                  <kbd
                    class="rounded bg-devdock-bg px-1.5 py-0.5 text-[10px] text-devdock-text"
                    :class="{ 'opacity-40': !settings.hotkeys.focusByNumber.enabled }"
                  >
                    {{ focusDisplay }}
                  </kbd>
                  <label class="relative inline-block h-4 w-8 cursor-pointer">
                    <input
                      type="checkbox"
                      class="peer sr-only"
                      :checked="settings.hotkeys.focusByNumber.enabled"
                      @change="settings.update('focusByNumber', { enabled: ($event.target as HTMLInputElement).checked })"
                    />
                    <span class="absolute inset-0 rounded-full bg-devdock-soft transition peer-checked:bg-devdock-accent"></span>
                    <span class="absolute left-0.5 top-0.5 h-3 w-3 rounded-full bg-white transition peer-checked:translate-x-4"></span>
                  </label>
                </div>
              </div>
            </div>

            <p class="mt-2 text-[10px] leading-relaxed text-devdock-muted">
              录制时需按住至少一个修饰键（Ctrl / Alt / Shift）+ 一个主键，按 Esc 取消。
            </p>
            <p
              v-if="recording"
              class="mt-1 rounded-md border border-devdock-accent/30 bg-devdock-accent/10 px-2.5 py-1.5 text-[11px] text-devdock-accent"
            >
              正在录制「{{ recording === 'startAll' ? '全部启动' : '全部停止' }}」… 按下新快捷键（Esc 取消）
            </p>
            <p
              v-if="error"
              class="mt-1 rounded-md border border-rose-500/30 bg-rose-500/10 px-2.5 py-1.5 text-[11px] text-rose-400"
            >
              {{ error }}
            </p>
          </div>

          <!-- 外观 -->
          <div>
            <h3 class="mb-2 text-[11px] font-semibold uppercase tracking-wider text-devdock-muted">外观</h3>
            <div class="flex items-center gap-3 rounded-md border border-devdock-border px-3 py-2.5">
              <div class="min-w-0 flex-1">
                <div class="text-xs font-semibold text-devdock-text">界面主题</div>
                <div class="text-[10px] text-devdock-muted">切换整体亮暗风格</div>
              </div>
              <div class="flex shrink-0 items-center gap-1 rounded-md border border-devdock-border bg-devdock-bg p-0.5">
                <button
                  class="rounded px-2.5 py-1 text-[11px] transition"
                  :class="settings.preferences.theme === 'dark' ? 'bg-devdock-accent text-white' : 'text-devdock-muted hover:text-devdock-text'"
                  @click="settings.updatePreference('theme', 'dark')"
                >
                  暗色
                </button>
                <button
                  class="rounded px-2.5 py-1 text-[11px] transition"
                  :class="settings.preferences.theme === 'light' ? 'bg-devdock-accent text-white' : 'text-devdock-muted hover:text-devdock-text'"
                  @click="settings.updatePreference('theme', 'light')"
                >
                  亮色
                </button>
              </div>
            </div>
            <div class="mt-2 flex items-center gap-3 rounded-md border border-devdock-border px-3 py-2.5">
              <div class="min-w-0 flex-1">
                <div class="text-xs font-semibold text-devdock-text">终端面板</div>
                <div class="text-[10px] text-devdock-muted">整体调节所有终端明暗（独立于界面主题）</div>
              </div>
              <div class="flex shrink-0 items-center gap-1 rounded-md border border-devdock-border bg-devdock-bg p-0.5">
                <button
                  class="rounded px-2.5 py-1 text-[11px] transition"
                  :class="settings.preferences.terminalTheme === 'dark' ? 'bg-devdock-accent text-white' : 'text-devdock-muted hover:text-devdock-text'"
                  @click="settings.updatePreference('terminalTheme', 'dark')"
                >
                  暗色
                </button>
                <button
                  class="rounded px-2.5 py-1 text-[11px] transition"
                  :class="settings.preferences.terminalTheme === 'light' ? 'bg-devdock-accent text-white' : 'text-devdock-muted hover:text-devdock-text'"
                  @click="settings.updatePreference('terminalTheme', 'light')"
                >
                  亮色
                </button>
              </div>
            </div>
          </div>

          <!-- 性能与行为 -->
          <div>
            <h3 class="mb-2 text-[11px] font-semibold uppercase tracking-wider text-devdock-muted">性能与行为</h3>
            <div class="space-y-2">
              <div
                v-for="row in PREFERENCE_ROWS"
                :key="row.key"
                class="flex items-center gap-3 rounded-md border border-devdock-border px-3 py-2.5"
              >
                <div class="min-w-0 flex-1">
                  <div class="text-xs font-semibold text-devdock-text">{{ row.label }}</div>
                  <div class="text-[10px] text-devdock-muted">{{ row.desc }}</div>
                </div>
                <label class="relative inline-block h-4 w-8 shrink-0 cursor-pointer">
                  <input
                    type="checkbox"
                    class="peer sr-only"
                    :checked="settings.preferences[row.key]"
                    @change="settings.updatePreference(row.key, ($event.target as HTMLInputElement).checked)"
                  />
                  <span class="absolute inset-0 rounded-full bg-devdock-soft transition peer-checked:bg-devdock-accent"></span>
                  <span class="absolute left-0.5 top-0.5 h-3 w-3 rounded-full bg-white transition peer-checked:translate-x-4"></span>
                </label>
              </div>
            </div>
          </div>
        </div>

        <footer class="flex shrink-0 items-center justify-between border-t border-devdock-border px-5 py-3.5">
          <button
            class="rounded-md border border-devdock-border px-3 py-1.5 text-xs text-devdock-muted transition hover:bg-devdock-hover hover:text-devdock-text"
            @click="settings.reset()"
          >
            恢复默认
          </button>
          <button
            class="rounded-md bg-devdock-accent px-4 py-1.5 text-xs font-semibold text-white transition hover:brightness-110 active:scale-[0.98]"
            @click="emit('close')"
          >
            完成
          </button>
        </footer>
      </div>
    </div>
  </Teleport>
</template>
