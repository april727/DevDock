import { Terminal } from '@xterm/xterm'
import { FitAddon } from '@xterm/addon-fit'
import { SearchAddon } from '@xterm/addon-search'
import { WebLinksAddon } from '@xterm/addon-web-links'
import '@xterm/xterm/css/xterm.css'

/** 终端数据源：项目主终端 或 附加/独立会话终端 */
export interface TerminalSource {
  id: string
  kind: 'project' | 'session'
}

/** xterm 暗色配色 */
const DARK_THEME = {
  background: '#0a0c10',
  foreground: '#c9d1d9',
  cursor: '#7f77dd',
  cursorAccent: '#0a0c10',
  selectionBackground: 'rgba(127, 119, 221, 0.35)',
  black: '#0d1117',
  brightBlack: '#6e7681'
}

/** xterm 亮色配色 */
const LIGHT_THEME = {
  background: '#ffffff',
  foreground: '#24292f',
  cursor: '#6d64cf',
  cursorAccent: '#ffffff',
  selectionBackground: 'rgba(109, 100, 207, 0.3)',
  black: '#f6f8fa',
  brightBlack: '#6e7781'
}

/**
 * 在单个容器内挂载一个 xterm.js 实例，并打通与主进程 node-pty 的数据通道。
 * 生命周期完全跟随宿主组件（onMounted / onBeforeUnmount）。
 */
export function useTerminal(source: TerminalSource) {
  const isProject = source.kind === 'project'

  let term: Terminal | null = null
  let fitAddon: FitAddon | null = null
  let searchAddon: SearchAddon | null = null
  let disposeFns: (() => void)[] = []

  async function mount(container: HTMLElement): Promise<void> {
    term = new Terminal({
      fontFamily: '"JetBrains Mono", "Cascadia Code", Consolas, "Courier New", monospace',
      fontSize: 13,
      lineHeight: 1.25,
      cursorBlink: true,
      cursorStyle: 'bar',
      scrollback: 5000,
      allowTransparency: true,
      theme: DARK_THEME
    })

    fitAddon = new FitAddon()
    term.loadAddon(fitAddon)
    searchAddon = new SearchAddon()
    term.loadAddon(searchAddon)
    term.loadAddon(new WebLinksAddon())
    term.open(container)
    try {
      fitAddon.fit()
    } catch {
      /* 容器尺寸为 0（尚未布局）时忽略，ResizeObserver 会随后触发 */
    }

    // 先订阅实时输出，再取缓冲，避免间隙丢数据
    const offData = isProject
      ? window.api.onPtyData(source.id, (data) => term?.write(data))
      : window.api.onSessionData(source.id, (data) => term?.write(data))

    // 冲刷主进程缓冲的启动输出
    const buffered = isProject ? await window.api.attachPty(source.id) : await window.api.attachSession(source.id)
    // await 期间组件可能已被卸载
    if (!term) {
      offData()
      return
    }
    if (buffered.buffer) term.write(buffered.buffer)

    // 键盘输入回传主进程
    const offInput = term.onData((data) => {
      if (isProject) void window.api.writePty(source.id, data)
      else void window.api.writeSession(source.id, data)
    })

    // 尺寸变化同步给 node-pty
    const offResize = term.onResize(({ cols, rows }) => {
      if (isProject) void window.api.resizePty(source.id, cols, rows)
      else void window.api.resizeSession(source.id, cols, rows)
    })

    // 面板尺寸自适应（布局切换 / 窗口缩放时触发），防抖避免过渡抖动
    let fitTimer: ReturnType<typeof setTimeout> | null = null
    const ro = new ResizeObserver(() => {
      if (fitTimer) clearTimeout(fitTimer)
      fitTimer = setTimeout(() => {
        try {
          fitAddon?.fit()
        } catch {
          /* 面板隐藏或尺寸为 0 时可能抛错，忽略 */
        }
      }, 100)
    })
    ro.observe(container)

    disposeFns.push(() => {
      offData()
      offInput.dispose()
      offResize.dispose()
      if (fitTimer) clearTimeout(fitTimer)
      ro.disconnect()
      term?.dispose()
      term = null
      fitAddon = null
      searchAddon = null
    })
  }

  function dispose(): void {
    disposeFns.forEach((fn) => fn())
    disposeFns = []
    term?.dispose()
    term = null
    fitAddon = null
    searchAddon = null
    // 通知主进程该面板已卸载：恢复缓冲模式
    if (isProject) void window.api.detachPty(source.id)
    else void window.api.detachSession(source.id)
  }

  /* ---------- 日志搜索 ---------- */

  function searchNext(text: string): boolean {
    if (!text) return false
    return searchAddon?.findNext(text) ?? false
  }

  function searchPrevious(text: string): boolean {
    if (!text) return false
    return searchAddon?.findPrevious(text) ?? false
  }

  function clearSearch(): void {
    searchAddon?.clearDecorations()
  }

  function onSearchResults(cb: (info: { resultIndex: number; resultCount: number }) => void): () => void {
    if (!searchAddon) return () => {}
    const sub = searchAddon.onDidChangeResults((e) => cb({ resultIndex: e.resultIndex, resultCount: e.resultCount }))
    return () => sub.dispose()
  }

  /** 把键盘焦点交还给 xterm */
  function focus(): void {
    term?.focus()
  }

  /** 动态切换终端明暗配色（独立于 UI 主题） */
  function setTerminalTheme(dark: boolean): void {
    if (!term) return
    term.options.theme = dark ? DARK_THEME : LIGHT_THEME
  }

  return { mount, dispose, searchNext, searchPrevious, clearSearch, onSearchResults, focus, setTerminalTheme }
}
