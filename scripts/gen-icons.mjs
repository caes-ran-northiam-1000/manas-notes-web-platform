// Generates PWA icons (PNG) without external deps.
// Usage: node scripts/gen-icons.mjs
import zlib from 'node:zlib'
import fs from 'node:fs'
import path from 'node:path'

const BG = [98, 85, 242] // #6255F2
const NOTE = [255, 255, 255]
const LINE = [210, 205, 250]

const crcTable = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf) {
  let c = 0xffffffff
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type, data) {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

function encodePNG(width, height, rgba) {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(width, 0)
  ihdr.writeUInt32BE(height, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // RGBA
  const raw = Buffer.alloc(height * (1 + width * 4))
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4)
    raw[rowStart] = 0 // filter: none
    rgba.copy(raw, rowStart + 1, y * width * 4, (y + 1) * width * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ])
}

// --- raster helpers (rendered at SSx then box-downsampled) ---

function inRoundRect(px, py, x, y, w, h, r) {
  const cx = Math.min(Math.max(px, x + r), x + w - r)
  const cy = Math.min(Math.max(py, y + r), y + h - r)
  const dx = px - cx
  const dy = py - cy
  return dx * dx + dy * dy <= r * r || (px >= x + r && px <= x + w - r && py >= y && py <= y + h) ||
    (py >= y + r && py <= y + h - r && px >= x && px <= x + w)
}

function inTri(px, py, x1, y1, x2, y2, x3, y3) {
  const d = (py - y3) * (x2 - x1) - (px - x3) * (y2 - y1)
  const a = ((py - y1) * (x3 - x1) - (px - x1) * (y3 - y1)) / d
  const b = ((py - y2) * (x1 - x2) - (px - x2) * (y1 - y2)) / d
  return a >= 0 && b >= 0 && a + b <= 1
}

function renderIcon(size, { maskable = false } = {}) {
  const SS = 3
  const W = size * SS
  const buf = Buffer.alloc(W * W * 4)

  const u = (v) => v * size * SS // design units -> supersampled px

  // geometry (fractions of canvas)
  const pad = maskable ? 0.14 : 0 // maskable: keep glyph inside safe zone
  const noteW = 0.46 - pad * 0.5
  const noteH = 0.56 - pad * 0.5
  const noteX = (1 - noteW) / 2
  const noteY = maskable ? 0.2 : 0.17
  const noteR = 0.05
  const fold = 0.11

  const lineH = 0.024
  const lineYs = [0.36, 0.45, 0.54]
  const lineWs = [0.62, 0.5, 0.38]

  for (let py = 0; py < W; py++) {
    for (let px = 0; px < W; px++) {
      const fx = px / W
      const fy = py / W
      let col = null

      const bgShape = maskable
        ? fx >= 0 && fx <= 1 && fy >= 0 && fy <= 1
        : inRoundRect(fx, fy, 0, 0, 1, 1, maskable ? 0 : 0.225)
      if (bgShape) col = BG

      if (col && inRoundRect(fx, fy, noteX, noteY, noteW, noteH, noteR)) {
        // folded corner cutout
        const fxr = noteX + noteW
        const fyt = noteY
        const fd = fold
        const inFold = inTri(fx, fy, fxr - fd, fyt, fxr, fyt, fxr, fyt + fd)
        if (inFold) col = BG
        else col = NOTE
      }

      // text lines
      if (col === NOTE || (col && inRoundRect(fx, fy, noteX, noteY, noteW, noteH, noteR))) {
        const inNote = inRoundRect(fx, fy, noteX, noteY, noteW, noteH, noteR) &&
          !inTri(fx, fy, noteX + noteW - fold, noteY, noteX + noteW, noteY, noteX + noteW, noteY + fold)
        if (inNote && fy > noteY + 0.1) {
          for (let i = 0; i < lineYs.length; i++) {
            const lw = lineWs[i]
            const lx = noteX + (1 - lw) / 2
            const ly = lineYs[i]
            if (inRoundRect(fx, fy, lx, ly, lw, lineH, lineH / 2)) {
              col = LINE
              break
            }
          }
        }
      }

      if (col) {
        const i = (py * W + px) * 4
        buf[i] = col[0]
        buf[i + 1] = col[1]
        buf[i + 2] = col[2]
        buf[i + 3] = 255
      }
    }
  }

  // downsample SS x SS -> size
  const out = Buffer.alloc(size * size * 4)
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0
      for (let sy = 0; sy < SS; sy++) {
        for (let sx = 0; sx < SS; sx++) {
          const i = ((y * SS + sy) * W + (x * SS + sx)) * 4
          r += buf[i]; g += buf[i + 1]; b += buf[i + 2]; a += buf[i + 3]
        }
      }
      const n = SS * SS
      const o = (y * size + x) * 4
      out[o] = Math.round(r / n)
      out[o + 1] = Math.round(g / n)
      out[o + 2] = Math.round(b / n)
      out[o + 3] = Math.round(a / n)
    }
  }
  return out
}

const outDir = path.resolve('public/icons')
fs.mkdirSync(outDir, { recursive: true })

for (const [name, size, opts] of [
  ['icon-192.png', 192, {}],
  ['icon-512.png', 512, {}],
  ['maskable-512.png', 512, { maskable: true }],
]) {
  fs.writeFileSync(path.join(outDir, name), encodePNG(size, size, renderIcon(size, opts)))
  console.log('wrote', name)
}
