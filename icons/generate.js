/**
 * 纯 Node.js 生成 PNG 图标，无需任何第三方包
 * 图标样式：左半月亮（银色弯月）+ 右半太阳（黄色圆 + 射线）+ 圆形深色背景
 */
const zlib = require('zlib')
const fs = require('fs')
const path = require('path')

// ── CRC32 ──────────────────────────────────────────────
const crcTable = (() => {
  const t = new Uint32Array(256)
  for (let i = 0; i < 256; i++) {
    let c = i
    for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[i] = c
  }
  return t
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

// ── PNG 编码 ───────────────────────────────────────────
function chunk(type, data) {
  const tb = Buffer.from(type, 'ascii')
  const lb = Buffer.alloc(4); lb.writeUInt32BE(data.length, 0)
  const cb = Buffer.alloc(4); cb.writeUInt32BE(crc32(Buffer.concat([tb, data])), 0)
  return Buffer.concat([lb, tb, data, cb])
}

function encodePNG(width, height, rgba) {
  // 每行加一字节滤波器（0 = None）
  const rows = []
  for (let y = 0; y < height; y++) {
    const row = Buffer.alloc(1 + width * 4)
    row[0] = 0
    rgba.copy(row, 1, (y * width) * 4, (y * width + width) * 4)
    rows.push(row)
  }
  const raw = zlib.deflateSync(Buffer.concat(rows), { level: 9 })

  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0); ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8; ihdr[9] = 6 // 8-bit RGBA

  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', raw),
    chunk('IEND', Buffer.alloc(0))
  ])
}

// ── 绘图 ───────────────────────────────────────────────
function lerp(a, b, t) { return a + (b - a) * t }

// 返回点 (px,py) 到圆 (cx,cy,r) 的有符号距离（负=内部）
function sdf(px, py, cx, cy, r) {
  return Math.sqrt((px - cx) ** 2 + (py - cy) ** 2) - r
}

// 软边缘 alpha：距离 d，边缘宽度 w
function edgeAlpha(d, w) {
  return Math.max(0, Math.min(1, 0.5 - d / w))
}

function drawIcon(size) {
  const buf = Buffer.alloc(size * size * 4, 0)

  const cx = size / 2
  const cy = size / 2
  const bgR = size / 2 - 0.5     // 背景圆半径
  const edge = Math.max(1, size * 0.04) // 抗锯齿边宽

  // 太阳参数（右半）
  const sunCx = cx + size * 0.13
  const sunCy = cy
  const sunR = size * 0.17
  const rayInner = sunR + size * 0.04
  const rayOuter = sunR + size * 0.14
  const rayCount = 8
  const rayHalf = 0.22 // 射线半角（rad）

  // 月亮参数（左半，弯月 = 大圆 - 偏移小圆）
  const moonCx = cx - size * 0.1
  const moonCy = cy
  const moonR = size * 0.24
  const maskCx = moonCx + size * 0.15
  const maskCy = moonCy - size * 0.02
  const maskR = moonR * 0.78

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4

      // ── 背景圆 ──
      const dBg = sdf(x + 0.5, y + 0.5, cx, cy, bgR)
      if (dBg > edge) continue // 圆外透明

      const bgAlpha = edgeAlpha(dBg, edge)

      // 底色：深色
      let r = 20, g = 20, b = 20, a = bgAlpha

      const px = x + 0.5, py = y + 0.5

      if (px < cx) {
        // ── 左半：弯月 ──
        const dMoon = sdf(px, py, moonCx, moonCy, moonR)
        const dMask = sdf(px, py, maskCx, maskCy, maskR)
        // 弯月区域：在大圆内 且 在遮罩圆外
        if (dMoon < 0 && dMask > 0) {
          const moonAlpha = Math.min(edgeAlpha(dMoon, edge), edgeAlpha(-dMask, edge))
          r = lerp(r, 210, moonAlpha)
          g = lerp(g, 215, moonAlpha)
          b = lerp(b, 230, moonAlpha)
        }
      } else {
        // ── 右半：太阳 ──
        const dSun = sdf(px, py, sunCx, sunCy, sunR)

        // 太阳圆核
        if (dSun < 0) {
          const sunAlpha = edgeAlpha(dSun, edge)
          r = lerp(r, 253, sunAlpha)
          g = lerp(g, 194, sunAlpha)
          b = lerp(b, 38, sunAlpha)
        } else {
          // 射线
          const angle = Math.atan2(py - sunCy, px - sunCx)
          const dist = Math.sqrt((px - sunCx) ** 2 + (py - sunCy) ** 2)
          if (dist >= rayInner && dist <= rayOuter) {
            for (let i = 0; i < rayCount; i++) {
              const a0 = (i / rayCount) * Math.PI * 2
              let diff = Math.abs(angle - a0)
              if (diff > Math.PI) diff = Math.PI * 2 - diff
              if (diff < rayHalf) {
                const rayAlpha = Math.min(
                  edgeAlpha(diff - rayHalf, edge * 0.05), // 角度边缘
                  edgeAlpha(dist - rayOuter, edge),        // 外边缘
                  edgeAlpha(rayInner - dist, edge)         // 内边缘
                )
                r = lerp(r, 253, rayAlpha)
                g = lerp(g, 194, rayAlpha)
                b = lerp(b, 38, rayAlpha)
                break
              }
            }
          }
        }
      }

      buf[idx] = Math.round(r)
      buf[idx + 1] = Math.round(g)
      buf[idx + 2] = Math.round(b)
      buf[idx + 3] = Math.round(a * 255)
    }
  }
  return buf
}

// ── 生成文件 ───────────────────────────────────────────
for (const size of [16, 48]) {
  const pixels = drawIcon(size)
  const png = encodePNG(size, size, pixels)
  fs.writeFileSync(path.join(__dirname, `icon${size}.png`), png)
  console.log(`icon${size}.png generated (${png.length} bytes)`)
}
