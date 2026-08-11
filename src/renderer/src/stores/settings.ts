import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import { DEFAULT_HOTKEYS, defaultSettings } from '@shared/hotkeys'
import type { AppPreferences, AppSettings, HotkeySettings } from '@shared/types'
import { toPlain } from '../utils/plain'

export const useSettingsStore = defineStore('settings', () => {
  const settings = ref<AppSettings>(defaultSettings())
  /** 设置面板打开时置 true，全局快捷键暂停响应（避免录制/操作被快捷键打断） */
  const blocking = ref(false)

  const hotkeys = computed(() => settings.value.hotkeys)
  const preferences = computed(() => settings.value.preferences)

  async function load(): Promise<void> {
    settings.value = await window.api.getSettings()
  }

  /** 更新某个快捷键动作并立即持久化 */
  function update<K extends keyof HotkeySettings>(action: K, patch: Partial<HotkeySettings[K]>): void {
    settings.value.hotkeys[action] = { ...settings.value.hotkeys[action], ...patch } as HotkeySettings[K]
    persist()
  }

  /** 更新某个性能/行为偏好开关并立即持久化 */
  function updatePreference<K extends keyof AppPreferences>(key: K, value: AppPreferences[K]): void {
    settings.value.preferences[key] = value
    persist()
  }

  function reset(): void {
    settings.value.hotkeys = structuredClone(DEFAULT_HOTKEYS)
    persist()
  }

  function persist(): void {
    void window.api.saveSettings(toPlain(settings.value))
  }

  return { settings, hotkeys, preferences, blocking, load, update, updatePreference, reset }
})
