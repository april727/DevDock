import { app, BrowserWindow, Menu, nativeImage, Tray, type NativeImage } from 'electron'
import zlib from 'node:zlib'
import { startAll, stopAll } from './ptyManager'

let tray: Tray | null = null
let isQuitting = false
let getWindow: () => BrowserWindow | null = () => null

export function setQuitting(): void {
  isQuitting = true
}

export function isAppQuitting(): boolean {
  return isQuitting
}

function toggleWindow(): void {
  const win = getWindow()
  if (!win || win.isDestroyed()) return
  if (win.isVisible()) {
    win.hide()
  } else {
    win.show()
    win.focus()
  }
}

export function createTray(opts: { getWindow: () => BrowserWindow | null }): Tray {
  getWindow = opts.getWindow

  tray = new Tray(createTrayIcon())
  tray.setToolTip('DevDock 开发环境管理器')
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: '显示 / 隐藏窗口', click: () => toggleWindow() },
      { type: 'separator' },
      { label: '全部启动', click: () => startAll() },
      { label: '全部停止', click: () => stopAll() },
      { type: 'separator' },
      {
        label: '退出 DevDock',
        click: () => {
          setQuitting()
          app.quit()
        }
      }
    ])
  )
  // 单击托盘图标切换窗口（Windows 上右键才弹菜单）
  tray.on('click', () => toggleWindow())

  return tray
}

/* ---------- 运行时生成托盘图标（无需额外资源文件） ---------- */

function createTrayIcon(): NativeImage {
  const size = 32
  const buf = Buffer.alloc(size * size * 4)
  const center = (size - 1) / 2
  const radius = size / 2 - 3

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      const d = Math.hypot(x - center, y - center)
      if (d <= radius) {
        // 主体：DevDock 紫色
        buf[i] = 0x7f
        buf[i + 1] = 0x77
        buf[i + 2] = 0xdd
        buf[i + 3] = 255
      } else if (d <= radius + 2) {
        // 边缘半透明过渡
        buf[i] = 0x7f
        buf[i + 1] = 0x77
        buf[i + 2] = 0xdd
        buf[i + 3] = 110
      }
      // 其余透明
    }
  }
  return nativeImage.createFromBuffer(encodePng(buf, size, size))
}

/** 把 RGBA 像素数组编码为标准 PNG（支持 zlib.deflateSync + 手动 CRC32） */
function encodePng(rgba: Buffer, w: number, h: number): Buffer {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // color type: RGBA
  ihdr[10] = 0
  ihdr[11] = 0
  ihdr[12] = 0

  // 每行前加 1 字节 filter(0)
  const stride = w * 4 + 1
  const raw = Buffer.alloc(h * stride)
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0
    rgba.copy(raw, y * stride + 1, y * w * 4, (y + 1) * w * 4)
  }

  return Buffer.concat([
    sig,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', zlib.deflateSync(raw)),
    pngChunk('IEND', Buffer.alloc(0))
  ])
}

function pngChunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crcBuf])
}

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
