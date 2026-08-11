/**
 * 把 Vue 响应式对象（Proxy）深拷贝为普通对象。
 * Electron 的 IPC 用结构化克隆序列化参数，遇到 Proxy 会抛 DataCloneError，
 * 因此所有经 window.api 传给主进程的响应式数据都必须先转成普通对象。
 */
export function toPlain<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T
}
