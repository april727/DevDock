import { defineStore } from 'pinia'
import { computed, ref, watch } from 'vue'
import type { AppConfig, Project, ProjectRuntimeStatus } from '@shared/types'
import { toPlain } from '../utils/plain'
import { useLayoutStore } from './layout'
import { useSettingsStore } from './settings'

export const useProjectsStore = defineStore('projects', () => {
  const config = ref<AppConfig>({
    projects: [],
    layout: { primaryId: null, primaryRatio: 0.6 },
    profiles: []
  })
  /** 显示在网格中的项目 id（有序） */
  const activeIds = ref<string[]>([])
  /** id → 运行时状态 */
  const statuses = ref<Record<string, ProjectRuntimeStatus>>({})

  let unsubStatus: (() => void) | null = null

  const projects = computed<Project[]>(() => config.value.projects)

  const profiles = computed(() => config.value.profiles)

  /** 按激活顺序返回项目对象 */
  const activeProjects = computed<Project[]>(() =>
    activeIds.value
      .map((id) => projects.value.find((p) => p.id === id))
      .filter((p): p is Project => Boolean(p))
  )

  /** 进程已启动但尚未就绪（不含 ready） */
  const runningCount = computed(() => Object.values(statuses.value).filter((s) => s === 'running').length)
  /** 端口就绪的项目数 */
  const readyCount = computed(() => Object.values(statuses.value).filter((s) => s === 'ready').length)
  /** 过渡态：启动中 + 停止中 */
  const startingCount = computed(() =>
    Object.values(statuses.value).filter((s) => s === 'starting' || s === 'stopping').length
  )

  function statusOf(id: string): ProjectRuntimeStatus {
    return statuses.value[id] ?? 'stopped'
  }

  function isActive(id: string): boolean {
    return activeIds.value.includes(id)
  }

  /** 启动项目；失败时自动从激活列表撤下（避免残留 / 下次自动拉起又报错） */
  async function startProjectSafe(id: string): Promise<void> {
    const res = await window.api.startProject(id)
    if (!res?.ok) {
      activeIds.value = activeIds.value.filter((x) => x !== id)
    }
  }

  /** 项目离开激活列表时，若处于最小化状态则一并取消（避免下次勾选又最小化） */
  function unminimize(id: string): void {
    const layout = useLayoutStore()
    const key = `p:${id}`
    if (layout.isMinimized(key)) layout.toggleMinimize(key)
  }

  async function loadConfig(): Promise<void> {
    config.value = await window.api.getConfig()

    for (const p of config.value.projects) {
      statuses.value[p.id] = 'stopped'
    }

    // 主窗口项目 + autoStart 项目 + 上次会话激活的项目：自动恢复
    const autoStartIds = config.value.projects
      .filter((p) => p.id === config.value.layout.primaryId || p.autoStart)
      .map((p) => p.id)

    const session = await window.api.getSession()
    const sessionIds = session.activeIds.filter((id) => config.value.projects.some((p) => p.id === id))

    // 会话恢复开关：开启才自动拉起上次会话的项目
    const restoreIds = useSettingsStore().preferences.sessionRestore ? sessionIds : []

    const toActivate = [...new Set([...restoreIds, ...autoStartIds])]
    for (const id of toActivate) {
      if (!activeIds.value.includes(id)) activeIds.value.push(id)
      await startProjectSafe(id)
    }
  }

  async function toggleProject(id: string): Promise<void> {
    if (isActive(id)) {
      await window.api.stopProject(id)
      activeIds.value = activeIds.value.filter((x) => x !== id)
      unminimize(id)
    } else {
      activeIds.value.push(id)
      await startProjectSafe(id)
    }
  }

  async function startProject(id: string): Promise<void> {
    if (!isActive(id)) activeIds.value.push(id)
    await startProjectSafe(id)
  }

  async function stopProject(id: string): Promise<void> {
    await window.api.stopProject(id)
  }

  /** 添加新项目：id 唯一校验 → 写入配置 → 即时刷新列表 */
  async function addProject(project: Project): Promise<{ ok: boolean; error?: string }> {
    if (!project.name.trim() || !project.path.trim() || !project.command.trim()) {
      return { ok: false, error: '名称、路径、命令不能为空' }
    }
    if (!/^[A-Za-z0-9_-]+$/.test(project.id)) {
      return { ok: false, error: 'id 只能包含字母、数字、下划线和连字符' }
    }
    if (projects.value.some((p) => p.id === project.id)) {
      return { ok: false, error: `id「${project.id}」已存在` }
    }

    const normalized: Project = {
      ...project,
      name: project.name.trim(),
      path: project.path.trim(),
      command: project.command.trim(),
      port: project.port && project.port > 0 ? project.port : undefined,
      color: project.color || undefined,
      autoStart: Boolean(project.autoStart)
    }

    config.value.projects.push(normalized)
    statuses.value[normalized.id] = 'stopped'
    try {
      await window.api.saveConfig(toPlain(config.value)) // 主进程会同步刷新 ptyManager 缓存
    } catch (err) {
      // 保存失败：回滚内存中的新增项
      config.value.projects = config.value.projects.filter((p) => p.id !== normalized.id)
      console.error('[DevDock] 保存配置失败：', err)
      return { ok: false, error: '写入 devdock.config.json 失败' }
    }
    return { ok: true }
  }

  /** 更新已有项目（id 作为唯一键，不可修改） */
  async function updateProject(project: Project): Promise<{ ok: boolean; error?: string }> {
    const idx = projects.value.findIndex((p) => p.id === project.id)
    if (idx === -1) return { ok: false, error: '项目不存在' }
    if (!project.name.trim() || !project.path.trim() || !project.command.trim()) {
      return { ok: false, error: '名称、路径、命令不能为空' }
    }

    const original = projects.value[idx]
    const normalized: Project = {
      ...project,
      name: project.name.trim(),
      path: project.path.trim(),
      command: project.command.trim(),
      port: project.port && project.port > 0 ? project.port : undefined,
      color: project.color || undefined,
      autoStart: Boolean(project.autoStart)
    }

    config.value.projects[idx] = normalized
    try {
      await window.api.saveConfig(toPlain(config.value))
    } catch (err) {
      config.value.projects[idx] = original // 回滚
      console.error('[DevDock] 保存配置失败：', err)
      return { ok: false, error: '写入 devdock.config.json 失败' }
    }
    return { ok: true }
  }

  /** 删除项目：停止运行 → 移除激活 → 从配置删除 → 保存 */
  async function removeProject(id: string): Promise<{ ok: boolean; error?: string }> {
    const idx = projects.value.findIndex((p) => p.id === id)
    if (idx === -1) return { ok: false, error: '项目不存在' }

    const removed = projects.value[idx]
    const wasActive = activeIds.value.includes(id)
    const prevActiveIds = [...activeIds.value]
    const prevPrimaryId = config.value.layout.primaryId

    try {
      if (wasActive) {
        await window.api.stopProject(id)
        activeIds.value = activeIds.value.filter((x) => x !== id)
      }
      unminimize(id)
      config.value.projects.splice(idx, 1)
      delete statuses.value[id]

      // 若删除的是主窗口，重设为首个项目（可能为 null）
      if (config.value.layout.primaryId === id) {
        config.value.layout.primaryId = projects.value[0]?.id ?? null
      }

      await window.api.saveConfig(toPlain(config.value))
      await window.api.saveLayout({
        primaryId: config.value.layout.primaryId,
        primaryRatio: config.value.layout.primaryRatio
      })
      return { ok: true }
    } catch (err) {
      // 回滚内存状态
      config.value.projects.splice(idx, 0, removed)
      activeIds.value = prevActiveIds
      config.value.layout.primaryId = prevPrimaryId
      console.error('[DevDock] 删除项目失败：', err)
      return { ok: false, error: '删除失败' }
    }
  }

  async function startAll(): Promise<void> {
    for (const p of projects.value) {
      if (!isActive(p.id)) activeIds.value.push(p.id)
      await startProjectSafe(p.id)
    }
  }

  /** 一键启动配置组：激活并启动组内所有（存在的）项目 */
  async function startProfile(profileId: string): Promise<void> {
    const profile = config.value.profiles.find((p) => p.id === profileId)
    if (!profile) return
    for (const pid of profile.projectIds) {
      if (projects.value.some((p) => p.id === pid)) {
        if (!activeIds.value.includes(pid)) activeIds.value.push(pid)
        await startProjectSafe(pid)
      }
    }
  }

  async function stopAll(): Promise<void> {
    await window.api.stopAll()
    activeIds.value = []
  }

  function subscribe(): void {
    if (unsubStatus) return
    unsubStatus = window.api.onProjectStatus(({ projectId, status }) => {
      // 忽略已删除项目的状态广播，避免残留 key
      if (projects.value.some((p) => p.id === projectId)) {
        statuses.value[projectId] = status
      }
    })
  }

  // 激活集合变化时持久化会话（供下次启动自动恢复）
  watch(activeIds, (ids) => {
    void window.api.saveSession(toPlain(ids))
  })

  return {
    config,
    projects,
    profiles,
    activeIds,
    activeProjects,
    statuses,
    runningCount,
    readyCount,
    startingCount,
    statusOf,
    isActive,
    loadConfig,
    addProject,
    updateProject,
    removeProject,
    toggleProject,
    startProject,
    stopProject,
    startAll,
    stopAll,
    startProfile,
    subscribe
  }
})
