/**
 * pidtree 的本地类型声明。
 * npm 上不存在 @types/pidtree，若该包未来自带类型声明，此声明会被忽略。
 */
declare module 'pidtree' {
  function pidtree(
    pid: number,
    options?: { root?: boolean },
    callback?: (err: Error | null, pids: number[]) => void
  ): Promise<number[]>
  export = pidtree
}
