import { convertImageData } from '../core/convert'
self.onmessage = (e) => {
  try {
    self.postMessage({ pattern: convertImageData(e.data.image, e.data.palette, e.data.options) })
  } catch (error) {
    self.postMessage({
      error: error instanceof Error ? error.message : '图片转换失败，请尝试其他图片。',
    })
  }
}
