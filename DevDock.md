DevDock — 开发环境管理器 实现报告
一、调研摘要

搜索 GitHub 后，与本需求最相关的参考项目有以下几类：

终端多路复用器 (Electron + xterm.js + node-pty)
wmux 是一个 Windows 端的终端多路复用器，采用双进程 Electron 模型：主进程负责 PTY 衍生（通过 node-pty / ConPTY）、IPC 服务、端口扫描与多窗口生命周期管理；渲染进程运行 React + Zustand + xterm.js（WebGL 加速），实现递归分割面板布局与侧边栏。这一架构模式完全可以迁移到本工具。 
GitHub

项目感知型终端管理器
Termul 是一个基于 Tauri 和 React 构建的跨平台桌面终端管理器，以工作区（workspace）为第一公民，支持按项目组织终端、持久化会话、多 shell 支持、分割面板，以及内嵌浏览器标签页。它的 workspace-first 设计思路与本工具的"按项目管理"需求完全吻合。 
GitHub

核心终端渲染层
xterm.js 被 Portainer、JupyterLab、Theia、Proxmox VE 等知名项目广泛采用，是目前最成熟的 Web 终端渲染方案。 
GitHub

Node.js 环境下的多路复用 CLI
stmux 是专为 Node.js 构建环境设计的简单终端多路复用器，内部基于 Blessed 和 xterm.js，通过 node-pty 实现伪终端集成，支持在 package.json 脚本中并排运行多个 npm 命令。它的 package.json 集成模式可以作为配置格式参考。 
GitHub

二、技术方案选型
层级	技术选择	理由
框架外壳	Electron	Windows 原生支持最佳，node-pty 兼容稳定
渲染层 UI	Vue 3 + TypeScript	与你现有技术栈一致，上手零成本
样式	Tailwind CSS v4	同栈，快速开发
终端渲染	xterm.js + xterm-addon-fit	业界标准，WebGL 加速
伪终端	node-pty	主进程调用，生成真实 shell 子进程
进程通信	Electron IPC (ipcMain / ipcRenderer)	安全隔离，双向通信
状态管理	Pinia	Vue 3 原生配套
配置持久化	electron-store	轻量 JSON 持久化，无需 DB
三、核心功能设计
3.1 项目配置结构
json
// devdock.config.json
{
  "projects": [
    {
      "id": "studyflow",
      "name": "StudyFlow",
      "path": "D:/Projects/studyflow",
      "command": "npm run dev",
      "port": 3000,
      "color": "#7F77DD",
      "autoStart": true
    }
  ],
  "layout": {
    "primaryId": "studyflow",
    "primaryRatio": 0.6
  }
}
3.2 主进程 — PTY 进程池
typescript
// main/ptyManager.ts
import { IPty, spawn } from 'node-pty'

const ptyMap = new Map<string, IPty>()

ipcMain.handle('start-project', (_, project: Project) => {
  const pty = spawn('cmd.exe', [], {
    name: 'xterm-color',
    cwd: project.path,
    env: process.env
  })
  
  pty.write(`${project.command}\r`)
  
  // 将输出流式传给渲染进程
  pty.onData(data => {
    mainWindow.webContents.send(`pty-data:${project.id}`, data)
  })
  
  ptyMap.set(project.id, pty)
})
3.3 终端网格布局算法（监控画面模式）

这是本工具最核心的视觉特性。布局规则如下：

总共 N 个项目，其中 1 个为主窗口：

主窗口占比：60% 宽 × 100% 高（左侧）
从窗口区域：40% 宽（右侧），N-1 个窗口均分高度

例：3 个项目
┌──────────────────┬──────────┐
│                  │ 项目 B   │ 50%高
│    主窗口 (A)    ├──────────┤
│    60% 宽        │ 项目 C   │ 50%高
└──────────────────┴──────────┘

切换焦点时用 CSS transition 实现平滑动画：

typescript
// 点击任意从窗口 → 它变成主窗口
function setPrimary(projectId: string) {
  store.layout.primaryId = projectId
  // Vue 响应式自动触发 grid 重算
}
css
/* 终端面板平滑过渡 */
.terminal-pane {
  transition: flex 0.3s cubic-bezier(0.4, 0, 0.2, 1),
              opacity 0.2s ease;
}
四、项目结构规划
devdock/
├── electron/
│   ├── main.ts           # 入口，窗口创建
│   ├── ptyManager.ts     # node-pty 进程池
│   └── store.ts          # electron-store 配置持久化
├── src/
│   ├── components/
│   │   ├── ProjectSidebar.vue    # 左侧项目列表
│   │   ├── TerminalGrid.vue      # 网格布局容器
│   │   ├── TerminalPane.vue      # 单个 xterm.js 实例
│   │   └── StatusBar.vue         # 底部状态栏
│   ├── stores/
│   │   ├── projects.ts           # 项目列表 + 状态
│   │   └── layout.ts             # 主窗口 ID + 布局比例
│   └── composables/
│       └── useTerminal.ts        # xterm.js 初始化逻辑
├── electron-builder.config.ts
└── vite.config.ts
五、分阶段实现路线

Phase 1（1周）— MVP 核心
目标：能启动、能看终端输出。

Electron + Vue 3 脚手架搭建（用 electron-vite 模板）
实现 devdock.config.json 读取与界面渲染
node-pty 启动项目进程，xterm.js 显示输出
左侧勾选启动 / 全部启动按钮

Phase 2（1周）— 布局引擎
目标：监控画面效果上线。

实现 1+N 网格布局（主窗口大 + 从窗口小）
点击从窗口切换主窗口，带平滑 CSS 动画
底部状态栏显示进程数、CPU、内存

Phase 3（1周）— 完善体验

系统托盘图标，最小化到托盘后台运行
配置界面 UI（添加/删除/编辑项目）
终端可交互（可在面板内输入命令）
electron-builder 打包为 .exe
六、可扩展功能（未来方向）

参考 Termul 的功能集合，包括标签页切换、多 shell 环境支持（PowerShell、WSL、Git Bash 自动检测）、Git 面板与 Git Worktree 支持，以及内嵌浏览器标注功能——这些都是可以逐步叠加的扩展方向： 
Termul

内嵌浏览器预览：主窗口切换为 BrowserView，直接预览项目页面
端口监听检测：自动识别项目启动完成（监测 localhost:PORT 可达），状态从"启动中"变"就绪"
快捷键系统：Ctrl+1~9 切换主窗口，Ctrl+Shift+A 全部启动
启动配置组 (Profile)：比如"前端组"只启 StudyFlow + creader，"全栈组"全启
日志搜索：在终端面板内 Ctrl+F 搜索历史输出
七、项目初始化命令

直接用 electron-vite 官方 Vue 模板起步，省去大量配置工作：

bash
npm create @quick-start/electron devdock --template vue-ts
cd devdock
npm install
npm install node-pty xterm xterm-addon-fit xterm-addon-web-links electron-store
npm run dev

node-pty 在 Windows 下需要 node-gyp 编译环境（需提前安装 Visual Studio Build Tools），这是唯一的环境依赖门槛，其他部分与普通 Vue 开发体验完全一致。

这个工具对你这样同时维护 5~8 个 Nuxt/Vue 项目的开发者来说，每天能节省大量"打开文件夹 → 输命令"的重复操作。Phase 1 完成后就已经具备核心使用价值，后续的监控画面布局是亮点功能。需要我开始写某个具体模块的代码吗？