import { CircleCheck, TriangleAlert } from 'lucide-react'
import { assessImageSize, type ImageSize } from '../core/imageSizing'

export function ImageSizeAdvice({
  source,
  target,
  onMatch,
  onCrop,
}: {
  source: ImageSize
  target: ImageSize
  onMatch: () => void
  onCrop: () => void
}) {
  const advice = assessImageSize(source, target)
  const shape =
    source.width === source.height ? '方图' : source.width > source.height ? '横图' : '竖图'
  return (
    <div
      className={`image-size-advice ${advice.ratioMismatch ? 'has-warning' : ''}`}
      role="status"
      aria-label="尺寸可行性"
      aria-live="polite"
      aria-atomic="true"
    >
      <p className="image-size-detected">
        已识别{shape} · {source.width} × {source.height} 像素
      </p>
      <strong className="image-size-verdict">
        {advice.ratioMismatch ? <TriangleAlert size={15} /> : <CircleCheck size={15} />}
        {advice.cannotMatchRatio
          ? '建议先裁切'
          : advice.ratioMismatch
            ? '比例不匹配'
            : '比例匹配，可生成'}
      </strong>
      {advice.cannotMatchRatio ? (
        <p>图片比例超出 8–128 格画板可保持的范围，当前尺寸会拉伸画面。请先裁切主体。</p>
      ) : advice.ratioMismatch ? (
        <p>
          当前尺寸会拉伸画面，比例偏差约 {advice.distortionPercent.toFixed(1)}%。建议使用{' '}
          {advice.recommendation.width} × {advice.recommendation.height} 格，或先裁切图片。
        </p>
      ) : (
        <p>
          当前 {target.width} × {target.height} 格，按原图比例取整。
        </p>
      )}
      {advice.limitedDetail && <p>细节有限：格子较少，适合简洁轮廓；人像、文字等细节可能丢失。</p>}
      {advice.exceedsResolution && <p>格数超过图片像素，放大不会增加细节。</p>}
      <p className="image-size-footnote">
        满铺最多 {(target.width * target.height).toLocaleString()}{' '}
        颗。提示按尺寸估算，细节请以生成预览为准。
      </p>
      {advice.ratioMismatch && (
        <div className="image-size-actions">
          {!advice.cannotMatchRatio && (
            <button className="text-button" onClick={onMatch}>
              按原图比例匹配
            </button>
          )}
          <button className="text-button" onClick={onCrop}>
            先裁切图片
          </button>
        </div>
      )}
    </div>
  )
}
