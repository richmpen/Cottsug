/** Client-side image preparation: resize + WebP (JPEG fallback for Safari). */

async function encode(bitmap, maxW, maxH, quality) {
  const s = Math.min(1, maxW / bitmap.width, maxH / bitmap.height)
  const w = Math.max(1, Math.round(bitmap.width * s))
  const h = Math.max(1, Math.round(bitmap.height * s))
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(bitmap, 0, 0, w, h)
  let blob = await new Promise((r) => canvas.toBlob(r, 'image/webp', quality))
  let ext = 'webp'
  if (!blob || blob.type !== 'image/webp') {
    blob = await new Promise((r) => canvas.toBlob(r, 'image/jpeg', quality))
    ext = 'jpg'
  }
  return { blob, ext, width: w, height: h }
}

/** @returns full (≤2400px long side) + thumb (600px wide) */
export async function prepareImage(file) {
  if (!file.type.startsWith('image/')) throw new Error(`${file.name}: это не картинка`)
  const bitmap = await createImageBitmap(file)
  try {
    const full = await encode(bitmap, 2400, 2400, 0.9)
    const thumb = await encode(bitmap, 600, 10000, 0.82)
    return { full, thumb }
  } finally {
    bitmap.close?.()
  }
}

export const slug = () => `work-${new Date().toISOString().slice(0, 10)}-${Math.random().toString(36).slice(2, 7)}`
