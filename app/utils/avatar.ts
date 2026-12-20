import { AVATAR_MAX_BYTES, AVATAR_MIME, AVATAR_SIZE } from '#shared/schemas/account'

/**
 * How a photo sits in the round crop: `zoom` 1 makes its shorter side fill the circle's box;
 * `x` and `y` move its centre away from the box's centre, in box pixels.
 */
export interface Crop { zoom: number; x: number; y: number }

/** Scale at zoom 1: the shorter side fills the box, so the circle is never empty. */
export const coverScale = (width: number, height: number, box: number) => box / Math.min(width, height)

/** Keeps the photo covering the whole box at any zoom: it can't be dragged past an edge. */
export function clampCrop(crop: Crop, width: number, height: number, box: number): Crop {
  const scale = coverScale(width, height, box) * crop.zoom
  const maxX = Math.max(0, (width * scale - box) / 2)
  const maxY = Math.max(0, (height * scale - box) / 2)
  return { zoom: crop.zoom, x: Math.min(maxX, Math.max(-maxX, crop.x)), y: Math.min(maxY, Math.max(-maxY, crop.y)) }
}

/** Draws the photo as `crop` places it in a box of `box` pixels onto a `size` × `size` canvas. */
export function drawCrop(ctx: CanvasRenderingContext2D, image: CanvasImageSource & { width: number; height: number }, crop: Crop, box: number, size: number) {
  const ratio = size / box
  const scale = coverScale(image.width, image.height, box) * crop.zoom * ratio
  const w = image.width * scale
  const h = image.height * scale
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(image, size / 2 + crop.x * ratio - w / 2, size / 2 + crop.y * ratio - h / 2, w, h)
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality))

const toDataUrl = (blob: Blob) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader()
  reader.onload = () => resolve(String(reader.result))
  reader.onerror = () => reject(reader.error ?? new Error('read failed'))
  reader.readAsDataURL(blob)
})

/**
 * The stored photo: 256 × 256, clipped to a circle (transparent corners), as WebP, usually
 * 10–30 KB however big the original was. Browsers that can't write WebP get PNG. Quality steps
 * down until it fits the server's limit.
 */
export async function encodeAvatar(image: CanvasImageSource & { width: number; height: number }, crop: Crop, box: number): Promise<string> {
  const canvas = document.createElement('canvas')
  canvas.width = AVATAR_SIZE
  canvas.height = AVATAR_SIZE
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('no canvas')
  ctx.beginPath()
  ctx.arc(AVATAR_SIZE / 2, AVATAR_SIZE / 2, AVATAR_SIZE / 2, 0, Math.PI * 2)
  ctx.clip()
  drawCrop(ctx, image, crop, box, AVATAR_SIZE)
  for (const quality of [0.85, 0.7, 0.5]) {
    const blob = await toBlob(canvas, AVATAR_MIME.webp, quality)
    if (blob?.type === AVATAR_MIME.webp && blob.size <= AVATAR_MAX_BYTES) return toDataUrl(blob)
    if (blob && blob.type !== AVATAR_MIME.webp) break
  }
  const png = await toBlob(canvas, AVATAR_MIME.png)
  if (!png || png.size > AVATAR_MAX_BYTES) throw new Error('too big')
  return toDataUrl(png)
}
