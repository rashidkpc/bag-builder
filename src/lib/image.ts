import type { ImageInfo } from '../model'

function readAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result))
    reader.onerror = () => reject(reader.error ?? new Error('Could not read file'))
    reader.readAsDataURL(file)
  })
}

function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => reject(new Error('Could not decode image'))
    img.src = src
  })
}

/**
 * Reads an image file, downscales very large photos for display/performance and
 * returns a data URL plus its pixel dimensions. The stored pixel dimensions are
 * the coordinate space the polygon lives in, so they must match the data URL.
 */
export async function loadImageFile(file: File, maxDim = 2400): Promise<ImageInfo> {
  const dataUrl = await readAsDataUrl(file)
  const img = await loadHtmlImage(dataUrl)
  const w0 = img.naturalWidth || img.width
  const h0 = img.naturalHeight || img.height
  if (!w0 || !h0) throw new Error('Empty image')

  const scale = Math.min(1, maxDim / Math.max(w0, h0))
  if (scale >= 1) return { src: dataUrl, width: w0, height: h0 }

  const width = Math.round(w0 * scale)
  const height = Math.round(h0 * scale)
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('Canvas is not supported')
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(img, 0, 0, width, height)
  const src = canvas.toDataURL('image/jpeg', 0.86)
  return { src, width, height }
}
