import type { ElectronAPI } from '@electron-toolkit/preload'
import type {
  AppConfig,
  AppSettings,
  GitStatusPayload,
  LayoutConfig,
  SessionStartInput,
  SessionStatusPayload,
  SessionState,
  StatusPayload,
  SystemStats
} from '../shared/types'

declare global {
  interface Window {
    electron: ElectronAPI
    api: {
      getConfig(): Promise<AppConfig>
      saveConfig(cfg: AppConfig): Promise<void>
      saveLayout(layout: LayoutConfig): Promise<void>

      getSettings(): Promise<AppSettings>
      saveSettings(settings: AppSettings): Promise<void>

      getSession(): Promise<SessionState>
      saveSession(activeIds: string[]): Promise<void>

      startProject(id: string): Promise<{ ok: boolean }>
      stopProject(id: string): Promise<{ ok: boolean }>
      startAll(): Promise<{ ok: boolean }>
      stopAll(): Promise<{ ok: boolean }>

      attachPty(id: string): Promise<{ buffer: string }>
      detachPty(id: string): Promise<void>
      resizePty(id: string, cols: number, rows: number): Promise<void>
      writePty(id: string, data: string): Promise<void>

      startSession(input: SessionStartInput): Promise<{ ok: boolean }>
      stopSession(id: string): Promise<{ ok: boolean }>
      attachSession(id: string): Promise<{ buffer: string }>
      detachSession(id: string): Promise<void>
      resizeSession(id: string, cols: number, rows: number): Promise<void>
      writeSession(id: string, data: string): Promise<void>

      onPtyData(id: string, cb: (data: string) => void): () => void
      onProjectStatus(cb: (payload: StatusPayload) => void): () => void
      onSessionData(id: string, cb: (data: string) => void): () => void
      onSessionStatus(cb: (payload: SessionStatusPayload) => void): () => void
      onGitUpdate(cb: (results: GitStatusPayload[]) => void): () => void
      onStats(cb: (stats: SystemStats) => void): () => void
    }
  }
}

export {}
