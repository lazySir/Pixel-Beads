import { useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { Crop, RotateCcw } from 'lucide-react'
import { Modal } from './Modal'

export interface CropRect {
  x: number
  y: number
  width: number
  height: number
}
export function CropImage({
  url,
  onApply,
  onClose,
}: {
  url: string
  onApply: (rect: CropRect) => void
  onClose: () => void
}) {
  const [rect, setRect] = useState<CropRect>({ x: 0, y: 0, width: 1, height: 1 })
  const [start, setStart] = useState<[number, number] | null>(null)
  const ref = useRef<HTMLDivElement>(null)
  const pos = (e: PointerEvent) => {
    const b = ref.current!.getBoundingClientRect()
    return [
      Math.max(0, Math.min(1, (e.clientX - b.left) / b.width)),
      Math.max(0, Math.min(1, (e.clientY - b.top) / b.height)),
    ] as [number, number]
  }
  return (
    <Modal
      title="只留下喜欢的部分"
      subtitle="在图片上拖动选择区域，或使用下方滑块精细调整。"
      onClose={onClose}
    >
      <div
        className="crop-stage"
        ref={ref}
        onPointerDown={(e) => {
          e.preventDefault()
          e.currentTarget.setPointerCapture(e.pointerId)
          setStart(pos(e))
        }}
        onPointerMove={(e) => {
          if (!start) return
          const [x, y] = pos(e)
          setRect({
            x: Math.min(x, start[0]),
            y: Math.min(y, start[1]),
            width: Math.max(0.02, Math.abs(x - start[0])),
            height: Math.max(0.02, Math.abs(y - start[1])),
          })
        }}
        onPointerUp={() => setStart(null)}
        onPointerCancel={() => setStart(null)}
      >
        <img src={url} alt="选择图片裁切区域" draggable={false} />
        <div
          className="crop-selection"
          style={{
            left: `${rect.x * 100}%`,
            top: `${rect.y * 100}%`,
            width: `${Math.min(1 - rect.x, rect.width) * 100}%`,
            height: `${Math.min(1 - rect.y, rect.height) * 100}%`,
          }}
        />
      </div>
      <div className="crop-sliders">
        {(['x', 'y', 'width', 'height'] as const).map((key, i) => (
          <label key={key}>
            {['左侧起点', '顶部起点', '选区宽度', '选区高度'][i]}{' '}
            <output>{Math.round(rect[key] * 100)}%</output>
            <input
              aria-label={['裁切左侧起点', '裁切顶部起点', '裁切选区宽度', '裁切选区高度'][i]}
              type="range"
              min={i < 2 ? 0 : 2}
              max={i < 2 ? 98 : 100}
              value={Math.round(rect[key] * 100)}
              onChange={(e) => setRect((r) => ({ ...r, [key]: +e.target.value / 100 }))}
            />
          </label>
        ))}
      </div>
      <div className="crop-actions">
        <button
          className="button secondary"
          onClick={() => setRect({ x: 0, y: 0, width: 1, height: 1 })}
        >
          <RotateCcw size={15} />
          重置选区
        </button>
        <button
          className="button primary"
          onClick={() =>
            onApply({
              ...rect,
              width: Math.min(1 - rect.x, rect.width),
              height: Math.min(1 - rect.y, rect.height),
            })
          }
        >
          <Crop size={16} />
          应用裁切
        </button>
      </div>
    </Modal>
  )
}
