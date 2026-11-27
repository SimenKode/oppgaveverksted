// Helpers for embedded images (data: URLs), shared by the QTI and Word exporters.
// Works in Node and in the browser (atob is global in both).

export interface DecodedImage {
  mime: string
  ext: 'png' | 'jpg' | 'gif' | 'bmp' | 'svg' | 'webp'
  bytes: Uint8Array
}

const EXT: Record<string, DecodedImage['ext']> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/jpg': 'jpg',
  'image/gif': 'gif',
  'image/bmp': 'bmp',
  'image/svg+xml': 'svg',
  'image/webp': 'webp'
}

export function isDataUrl(src: string): boolean {
  return /^data:image\//i.test(src.trim())
}

export function decodeDataUrl(src: string): DecodedImage | null {
  const m = src.trim().match(/^data:(image\/[a-z0-9.+-]+)(;base64)?,(.*)$/is)
  if (!m) return null
  const mime = m[1].toLowerCase()
  const ext = EXT[mime]
  if (!ext) return null
  let bytes: Uint8Array
  if (m[2]) {
    const bin = atob(m[3].replace(/\s+/g, ''))
    bytes = new Uint8Array(bin.length)
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
  } else {
    bytes = new TextEncoder().encode(decodeURIComponent(m[3]))
  }
  return { mime, ext, bytes }
}

/** Pixel size read from the file header (PNG, JPEG, GIF, BMP). Null when unknown. */
export function imageSize(img: DecodedImage): { width: number; height: number } | null {
  const b = img.bytes
  const u32 = (o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0
  const u16be = (o: number) => (b[o] << 8) | b[o + 1]
  const u16le = (o: number) => b[o] | (b[o + 1] << 8)
  if (img.ext === 'png' && b.length >= 24) return { width: u32(16), height: u32(20) }
  if (img.ext === 'gif' && b.length >= 10) return { width: u16le(6), height: u16le(8) }
  if (img.ext === 'bmp' && b.length >= 26) {
    const w = b[18] | (b[19] << 8) | (b[20] << 16) | (b[21] << 24)
    const h = b[22] | (b[23] << 8) | (b[24] << 16) | (b[25] << 24)
    return { width: Math.abs(w), height: Math.abs(h) }
  }
  if (img.ext === 'jpg') {
    let o = 2
    while (o + 9 < b.length) {
      if (b[o] !== 0xff) {
        o++
        continue
      }
      const marker = b[o + 1]
      const len = u16be(o + 2)
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
        return { width: u16be(o + 7), height: u16be(o + 5) }
      }
      o += 2 + len
    }
  }
  return null
}
