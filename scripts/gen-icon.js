/**
 * DevDock 图标工具（二合一）
 *
 * 用法：
 *   node scripts/gen-icon.js                 → 生成内置占位图标
 *   node scripts/gen-icon.js <image.png>     → 读取指定 PNG 转为图标（正式图标）
 *
 * 输出：build/icon.ico（Windows 打包用）+ build/icon.png（源图，512x512）
 * 支持输入 PNG：8-bit、RGB/RGBA（colorType 2/6）、非隔行。
 */
const fs = require('node:fs')
const path = require('node:path')
const zlib = require('node:zlib')

/* ================= PNG 编码（RGBA → PNG） ================= */
function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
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
function pngChunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length, 0)
  const typeBuf = Buffer.from(type, 'ascii')
  const crcBuf = Buffer.alloc(4)
  crcBuf.writeUInt32BE(crc32(Buffer.concat([typeBuf, data])), 0)
  return Buffer.concat([len, typeBuf, data, crcBuf])
}
function encodePng(rgba, w, h) {
  const sig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(w, 0)
  ihdr.writeUInt32BE(h, 4)
  ihdr[8] = 8
  ihdr[9] = 6 // RGBA
  const stride = w * 4 + 1
  const raw = Buffer.alloc(h * stride)
  for (let y = 0; y < h; y++) {
    raw[y * stride] = 0
    rgba.copy(raw, y * stride + 1, y * w * 4, (y + 1) * w * 4)
  }
  return Buffer.concat([sig, pngChunk('IHDR', ihdr), pngChunk('IDAT', zlib.deflateSync(raw)), pngChunk('IEND', Buffer.alloc(0))])
}

/* ================= PNG 解码（简化：8-bit RGB/RGBA，非隔行） ================= */
function decodePng(buf) {
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
  for (let i = 0; i < 8; i++) if (buf[i] !== sig[i]) throw new Error('不是有效的 PNG 文件')

  let pos = 8
  let width = 0
  let height = 0
  let bitDepth = 0
  let colorType = 0
  let interlace = 0
  const idat = []
  while (pos < buf.length) {
    const len = buf.readUInt32BE(pos)
    const type = buf.toString('ascii', pos + 4, pos + 8)
    const data = buf.subarray(pos + 8, pos + 8 + len)
    if (type === 'IHDR') {
      width = data.readUInt32BE(0)
      height = data.readUInt32BE(4)
      bitDepth = data[8]
      colorType = data[9]
      interlace = data[12]
    } else if (type === 'IDAT') {
      idat.push(data)
    }
    pos += 12 + len
  }
  if (bitDepth !== 8) throw new Error('仅支持 8-bit 位深的 PNG')
  if (colorType !== 2 && colorType !== 6) throw new Error('仅支持 RGB/RGBA 的 PNG（colorType 2/6）')
  if (interlace !== 0) throw new Error('不支持隔行(interlaced) PNG')

  const raw = zlib.inflateSync(Buffer.concat(idat))
  const channels = colorType === 6 ? 4 : 3
  const stride = width * channels
  const out = Buffer.alloc(height * width * 4)

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)]
    const rowStart = y * (stride + 1) + 1
    for (let x = 0; x < stride; x++) {
      const i = rowStart + x
      const a = x >= channels ? raw[i - channels] : 0
      const b = y > 0 ? raw[i - stride - 1] : 0
      const c = y > 0 && x >= channels ? raw[i - stride - 1 - channels] : 0
      let val = raw[i]
      switch (filter) {
        case 0:
          val = raw[i]
          break
        case 1:
          val = raw[i] + a
          break
        case 2:
          val = raw[i] + b
          break
        case 3:
          val = raw[i] + ((a + b) >> 1)
          break
        case 4: {
          const p = a + b - c
          const pa = Math.abs(p - a)
          const pb = Math.abs(p - b)
          const pc = Math.abs(p - c)
          const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c
          val = raw[i] + pr
          break
        }
        default:
          throw new Error('未知的 PNG filter 类型')
      }
      raw[i] = val & 0xff
    }
    for (let x = 0; x < width; x++) {
      const src = rowStart + x * channels
      const dst = (y * width + x) * 4
      out[dst] = raw[src]
      out[dst + 1] = raw[src + 1]
      out[dst + 2] = raw[src + 2]
      out[dst + 3] = channels === 4 ? raw[src + 3] : 255
    }
  }
  return { width, height, rgba: out }
}

/* ================= 去白底 ================= */
/**
 * 把接近纯白的像素设为透明（阈值可调）。
 * 仅适合"背景为纯白、图标主体不含大面积白色"的图；图标内部有白色会被误抠。
 */
function removeWhiteBg(rgba, w, h, thr = 245) {
  let removed = 0
  for (let i = 0; i < w * h; i++) {
    const r = rgba[i * 4]
    const g = rgba[i * 4 + 1]
    const b = rgba[i * 4 + 2]
    if (r >= thr && g >= thr && b >= thr) {
      rgba[i * 4 + 3] = 0
      removed++
    }
  }
  return removed
}

/* ================= 最近邻缩放 ================= */
function resizeNearest(rgba, w, h, nw, nh) {
  const out = Buffer.alloc(nw * nh * 4)
  for (let y = 0; y < nh; y++) {
    const sy = Math.min(h - 1, Math.floor((y * h) / nh))
    for (let x = 0; x < nw; x++) {
      const sx = Math.min(w - 1, Math.floor((x * w) / nw))
      const s = (sy * w + sx) * 4
      const d = (y * nw + x) * 4
      out[d] = rgba[s]
      out[d + 1] = rgba[s + 1]
      out[d + 2] = rgba[s + 2]
      out[d + 3] = rgba[s + 3]
    }
  }
  return out
}

/* ================= ICO 打包（多尺寸 PNG） ================= */
function buildIco(pngs) {
  const header = Buffer.alloc(6)
  header.writeUInt16LE(0, 0)
  header.writeUInt16LE(1, 2)
  header.writeUInt16LE(pngs.length, 4)
  const entries = []
  const dataParts = []
  let offset = 6 + 16 * pngs.length
  for (const p of pngs) {
    const e = Buffer.alloc(16)
    e.writeUInt8(p.size >= 256 ? 0 : p.size, 0)
    e.writeUInt8(p.size >= 256 ? 0 : p.size, 1)
    e.writeUInt16LE(1, 4)
    e.writeUInt16LE(32, 6)
    e.writeUInt32LE(p.data.length, 8)
    e.writeUInt32LE(offset, 12)
    entries.push(e)
    dataParts.push(p.data)
    offset += p.data.length
  }
  return Buffer.concat([header, ...entries, ...dataParts])
}

/* ================= 内置占位图标绘制 ================= */
const PURPLE = [0x7f, 0x77, 0xdd]
const WHITE = [0xff, 0xff, 0xff]

function inRoundedRect(x, y, size, radius) {
  const cx = Math.min(Math.max(x, radius), size - 1 - radius)
  const cy = Math.min(Math.max(y, radius), size - 1 - radius)
  const dx = x - cx
  const dy = y - cy
  return dx * dx + dy * dy <= radius * radius
}
function drawPlaceholder(size) {
  const buf = Buffer.alloc(size * size * 4)
  const radius = size * 0.18
  const win = { x0: size * 0.19, x1: size * 0.81, y0: size * 0.22, y1: size * 0.78 }
  const th = size * 0.014
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4
      if (!inRoundedRect(x, y, size, radius)) {
        buf[i + 3] = 0
        continue
      }
      let [r, g, b] = PURPLE
      const inWin = x >= win.x0 && x <= win.x1 && y >= win.y0 && y <= win.y1
      if (inWin) {
        ;[r, g, b] = WHITE
        const onBorder =
          x <= win.x0 + th * 2 || x >= win.x1 - th * 2 || y <= win.y0 + th * 2 || y >= win.y1 - th * 2
        const titleLine = Math.abs(y - (win.y0 + size * 0.09)) < th
        const codeLine1 = Math.abs(y - (win.y0 + size * 0.24)) < th
        const codeLine2 = Math.abs(y - (win.y0 + size * 0.36)) < th
        const promptLine = Math.abs(y - (win.y1 - size * 0.08)) < th * 1.8
        if (onBorder || titleLine || codeLine1 || codeLine2 || promptLine) {
          ;[r, g, b] = PURPLE
        }
      }
      buf[i] = r
      buf[i + 1] = g
      buf[i + 2] = b
      buf[i + 3] = 255
    }
  }
  return buf
}

/* ================= 主流程 ================= */
const outDir = path.join(__dirname, '..', 'build')
fs.mkdirSync(outDir, { recursive: true })

const input = process.argv[2]
const removeWhite = process.argv.includes('--remove-white')
const ICO_SIZES = [16, 32, 48, 64, 128, 256]

function writeIcons(rgbaFn, label) {
  const pngs = ICO_SIZES.map((s) => ({ size: s, data: encodePng(rgbaFn(s), s, s) }))
  fs.writeFileSync(path.join(outDir, 'icon.ico'), buildIco(pngs))
  fs.writeFileSync(path.join(outDir, 'icon.png'), encodePng(rgbaFn(512), 512, 512))
  console.log(`已生成 build/icon.ico 和 build/icon.png（${label}）`)
}

if (input) {
  try {
    const { width, height, rgba } = decodePng(fs.readFileSync(input))
    if (removeWhite) {
      const n = removeWhiteBg(rgba, width, height)
      console.log(`已去白底：${n} 个像素转为透明（阈值 245）`)
    }
    writeIcons((s) => resizeNearest(rgba, width, height, s, s), '来自图片：' + input)
  } catch (err) {
    console.error('转换失败：' + err.message)
    console.error('请使用 8-bit、RGB/RGBA、非隔行的 PNG；或直接运行 node scripts/gen-icon.js 生成占位图标。')
    process.exit(1)
  }
} else {
  writeIcons((s) => drawPlaceholder(s), '内置占位图标')
}
