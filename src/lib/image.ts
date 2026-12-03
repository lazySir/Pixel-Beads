const MAX_FILE_SIZE = 20 * 1024 * 1024
const MAX_DIMENSION = 8192
const MAX_PIXELS = 32_000_000
const IMAGE_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif'])

function validateDimensions(width: number, height: number): void {
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width <= 0 ||
    height <= 0 ||
    width > MAX_DIMENSION ||
    height > MAX_DIMENSION ||
    width * height > MAX_PIXELS
  ) {
    throw new Error(
      '图片尺寸无效或过大。请将边长缩至 8192 像素以内、总像素缩至 3200 万以内后重试。',
    )
  }
}

export async function loadImageFile(file: File): Promise<HTMLImageElement> {
  if (file.size > MAX_FILE_SIZE) throw new Error('图片超过 20MB，请压缩后重新上传。')
  if (file.size === 0) throw new Error('这张图片是空文件，请重新选择。')
  if (
    !IMAGE_TYPES.has(file.type.toLowerCase()) &&
    !(file.type === '' && /\.(png|jpe?g|webp|gif)$/i.test(file.name))
  ) {
    throw new Error('请选择 PNG、JPG、WebP 或 GIF 图片。GIF 将使用浏览器解码的静态画面。')
  }
  const url = URL.createObjectURL(file)
  return new Promise((resolve, reject) => {
    const image = new Image()
    image.decoding = 'async'
    const cleanup = () => {
      clearTimeout(timeout)
      image.onload = null
      image.onerror = null
      URL.revokeObjectURL(url)
    }
    const timeout = setTimeout(() => {
      cleanup()
      image.src = ''
      reject(new Error('图片读取超时，请尝试压缩图片或转换为 PNG 后再试。'))
    }, 30_000)
    image.onload = () => {
      try {
        validateDimensions(image.naturalWidth, image.naturalHeight)
        cleanup()
        resolve(image)
      } catch (error) {
        cleanup()
        image.src = ''
        reject(error)
      }
    }
    image.onerror = () => {
      cleanup()
      reject(new Error('无法解码这张图片，文件可能已损坏。请尝试重新保存为 PNG 或 JPG。'))
    }
    image.src = url
  })
}

export function imageToData(image: HTMLImageElement, maxSize = 1600): ImageData {
  validateDimensions(image.naturalWidth, image.naturalHeight)
  if (!Number.isFinite(maxSize) || maxSize < 1 || maxSize > 4096)
    throw new Error('图片处理尺寸须在 1–4096 像素之间。')
  const ratio = Math.min(1, maxSize / Math.max(image.naturalWidth, image.naturalHeight))
  const canvas = document.createElement('canvas')
  canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio))
  canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio))
  const context = canvas.getContext('2d', { willReadFrequently: true })
  if (!context) throw new Error('当前浏览器无法读取图片像素，请更新浏览器后重试。')
  try {
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return context.getImageData(0, 0, canvas.width, canvas.height)
  } catch {
    throw new Error('图片像素读取失败，请选择本地 PNG、JPG 或 WebP 图片重试。')
  }
}
