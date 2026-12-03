import { useEffect, useMemo, useState } from 'react'
import type { BeadColor, Pattern } from '../types'
import { convertImageData } from '../core/convert'
import { Modal } from './Modal'
import { PatternPreview } from './PatternPreview'

export function TextCreator({
  palette,
  onCreate,
  onClose,
}: {
  palette: BeadColor[]
  onCreate: (pattern: Pattern, name: string) => void
  onClose: () => void
}) {
  const [text, setText] = useState('LOVE')
  const [size, setSize] = useState(64)
  const [color, setColor] = useState(palette[6]?.id || palette[0].id)
  const [pattern, setPattern] = useState<Pattern | null>(null)
  const [family, setFamily] = useState('sans-serif')
  const ink = useMemo(() => palette.find((c) => c.id === color) || palette[0], [palette, color])
  useEffect(() => {
    const trimmed = text.trim()
    if (!trimmed) {
      setPattern(null)
      return
    }
    const canvas = document.createElement('canvas'),
      ctx = canvas.getContext('2d')!
    const lines = trimmed.split('\n').slice(0, 4)
    ctx.font = `bold 80px ${family}`
    const width = Math.ceil(Math.max(...lines.map((line) => ctx.measureText(line).width))) + 24
    canvas.width = width
    canvas.height = lines.length * 100 + 24
    ctx.font = `bold 80px ${family}`
    ctx.textBaseline = 'top'
    ctx.fillStyle = ink.hex
    lines.forEach((line, i) => ctx.fillText(line, 12, 12 + i * 100))
    const height = Math.max(8, Math.min(128, Math.round((size * canvas.height) / width)))
    setPattern(
      convertImageData(ctx.getImageData(0, 0, width, canvas.height), [ink], {
        width: size,
        height,
        maxColors: 1,
        brightness: 0,
        contrast: 0,
        saturation: 0,
        dithering: false,
        removeBackground: false,
        backgroundTolerance: 0,
      }),
    )
  }, [text, size, ink, family])
  return (
    <Modal
      title="把心意，拼成一句话"
      subtitle="制作名字、字母徽章或一份特别的祝福。"
      onClose={onClose}
    >
      <label className="form-label">
        文字内容（最多 24 字，4 行）
        <textarea
          aria-label="文字内容"
          value={text}
          maxLength={24}
          rows={3}
          onChange={(e) => setText(e.target.value)}
        />
      </label>
      <div className="text-options">
        <label className="form-label">
          宽度
          <select aria-label="文字图案宽度" value={size} onChange={(e) => setSize(+e.target.value)}>
            {[32, 48, 64, 96, 128].map((n) => (
              <option key={n} value={n}>
                {n} 格
              </option>
            ))}
          </select>
        </label>
        <label className="form-label">
          字形
          <select aria-label="文字字形" value={family} onChange={(e) => setFamily(e.target.value)}>
            <option value="sans-serif">简洁黑体</option>
            <option value="serif">经典衬线</option>
            <option value="monospace">等宽字母</option>
          </select>
        </label>
        <label className="form-label">
          颜色
          <select aria-label="文字颜色" value={color} onChange={(e) => setColor(e.target.value)}>
            {palette.map((c) => (
              <option key={c.id} value={c.id}>
                {c.id} · {c.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <div className="text-preview">
        {pattern ? (
          <PatternPreview pattern={pattern} label="文字图案预览" />
        ) : (
          <span>输入文字开始预览</span>
        )}
      </div>
      <p className="form-note">字体来自你的设备，复杂汉字建议选 96–128 格。创建后可逐格修整。</p>
      <button
        className="button primary full-width"
        disabled={!pattern}
        onClick={() => {
          if (pattern)
            onCreate({ ...pattern, palette }, text.trim().replace(/\n/g, ' ').slice(0, 24))
        }}
      >
        创建文字图纸
      </button>
    </Modal>
  )
}
