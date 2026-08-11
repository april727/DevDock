# DevDock

开发环境管理器 / 终端启动器 —— 用一套监控画面同时启动、查看和管理你所有的项目终端。

基于 Electron + Vue 3 + TypeScript 构建，专为「同时维护多个 Nuxt / Vue / Node 项目」的开发者设计。勾选项目即可启动，所有终端以 1+N 网格呈现在一个窗口里，像监控大屏一样一眼看清每个项目的运行状态。

## 功能特性

- **项目管理**：在界面里添加 / 编辑 / 删除项目，无需手改配置文件
- **一键启动**：全部启动 / 全部停止、按配置组（Profile）一键启动一组项目
- **多 shell 支持**：每项目可指定 cmd / PowerShell / Git Bash / WSL / 自定义 shell
- **多终端**：一个项目可开多个终端，也能开不关联项目的独立终端
- **1+N 监控网格**：主窗口大、从窗口均分；点击从窗口标题切换主窗口，拖拽分隔条调比例，窗口可最小化 / 关闭
- **端口就绪检测**：项目端口可达后状态变为「就绪」
- **Git 状态**：侧栏显示每个项目当前分支与未提交变更
- **终端搜索**：终端内 `Ctrl+F` 搜索历史日志
- **浏览器预览**：有端口的项目面板可一键切为 iframe 预览页面
- **命令面板**：`Ctrl+K` 快速启动 / 停止 / 切换主窗口 / 打开终端 / 打开设置
- **可配置快捷键**：录制 / 开关 / 恢复默认
- **主题**：界面亮 / 暗主题 + 终端明暗独立调节，均可持久化
- **常驻托盘**：最小化到系统托盘后台运行，就绪 / 退出有系统通知
- **性能开关**：资源监控、会话恢复、通知、端口检测、Git 采集等可独立关闭，按需取舍

## 技术栈

Electron · Vue 3 · TypeScript · Tailwind CSS v4 · xterm.js · node-pty · Pinia · electron-store · electron-vite

## 快速开始

### 方式一：直接使用安装包

从 GitHub Releases 下载 `devdock-*-setup.exe`，安装后即可使用。首次运行会在应用目录生成一份样例配置，也可以把 `devdock.config.example.json` 复制为 `devdock.config.json` 后按需编辑。

### 方式二：从源码运行

前置要求：

- Node.js 18+
- Windows 需安装 **Visual Studio Build Tools**（node-pty 原生模块编译需要）

```bash
npm install
npm run dev
```

## 项目配置

项目列表、布局、配置组都写在 `devdock.config.json`（首次运行自动生成，或参考 `devdock.config.example.json`）：

```jsonc
{
  "projects": [
    {
      "id": "myapp",            // 唯一标识（字母/数字/下划线/连字符）
      "name": "MyApp",          // 显示名称
      "path": "D:/Projects/myapp", // 项目绝对路径（终端工作目录）
      "command": "npm run dev", // 启动命令
      "shell": "cmd",           // 可选：cmd / powershell / git-bash / wsl / 自定义路径
      "port": 3000,             // 可选：开发端口（用于就绪检测 + 浏览器预览）
      "color": "#7F77DD",       // 可选：强调色
      "autoStart": false        // 可选：随应用启动自动运行
    }
  ],
  "layout": {
    "primaryId": null,          // 主窗口项目 id
    "primaryRatio": 0.6         // 主窗口占比
  },
  "profiles": [                 // 可选：启动配置组
    { "id": "frontend", "name": "前端组", "projectIds": ["myapp"] }
  ]
}
```

> 提示：该文件含本机路径，提交到公开仓库前建议排除（项目已默认加入 `.gitignore`）。

## 默认快捷键

| 快捷键 | 功能 |
| --- | --- |
| `Ctrl+Shift+A` | 全部启动 |
| `Ctrl+Shift+S` | 全部停止 |
| `Ctrl+1~9` | 切换主窗口（按激活顺序） |
| `Ctrl+K` | 命令面板 |
| `Ctrl+F` | 终端内日志搜索 |

快捷键均可在「设置 → 快捷键」中修改或关闭。

## 开发 / 构建

```bash
npm run dev         # 开发模式（热更新）
npm run typecheck   # 类型检查
npm run build:win   # 打包 Windows 安装包（产物在 dist/）
```

打包安装包请上传到 GitHub Releases 分发，无需提交 `dist/` 目录。

## 性能说明

DevDock 本体是 Electron 应用，内存大头主要来自你自己启动的项目进程。若想降低自身开销，可在「设置 → 性能与行为」关闭资源监控、Git 采集等后台轮询功能。

## 许可证

MIT
