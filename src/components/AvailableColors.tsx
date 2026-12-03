import { useMemo, useState } from 'react'
import type { BeadColor, Palette } from '../types'
import { Modal } from './Modal'

export function AvailableColors({
  palette,
  selected,
  onApply,
  onClose,
}: {
  palette: Palette
  selected: BeadColor[]
  onApply: (ids: string[]) => void
  onClose: () => void
}) {
  const [ids, setIds] = useState(() => new Set(selected.map((color) => color.id)))
  const [query, setQuery] = useState('')
  const visible = useMemo(
    () =>
      palette.colors.filter((color) =>
        `${color.id} ${color.name} ${color.hex}`.toLowerCase().includes(query.trim().toLowerCase()),
      ),
    [palette, query],
  )
  return (
    <Modal
      title="只用手边的豆色"
      subtitle={`${palette.name} · 勾选你已有的颜色`}
      onClose={onClose}
      wide
    >
      <p className="form-note">
        用于图片生成和整图重匹配。手动画图仍可使用完整色卡；颜色上限继续生效。
      </p>
      <div className="availability-controls">
        <input
          type="search"
          aria-label="搜索可用豆色"
          placeholder="搜索色号、名称、色值"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <button
          className="text-button"
          onClick={() => setIds(new Set(palette.colors.map((color) => color.id)))}
        >
          全选色卡
        </button>
        <button className="text-button" onClick={() => setIds(new Set())}>
          清空选择
        </button>
      </div>
      <div className="availability-grid" role="group" aria-label="可用豆色清单">
        {visible.map((color) => (
          <label
            className={`availability-swatch ${ids.has(color.id) ? 'selected' : ''}`}
            key={color.id}
          >
            <input
              type="checkbox"
              checked={ids.has(color.id)}
              onChange={(e) =>
                setIds((current) => {
                  const next = new Set(current)
                  if (e.target.checked) next.add(color.id)
                  else next.delete(color.id)
                  return next
                })
              }
              aria-label={`${color.id} ${color.name}`}
            />
            <i style={{ background: color.hex }} />
            <span>
              <strong>{color.id}</strong>
              <small>{color.name}</small>
            </span>
          </label>
        ))}
        {!visible.length && <p className="form-note">没有找到这个豆色，请换个关键词。</p>}
      </div>
      <div className="availability-footer">
        <span role="status">
          已选 {ids.size} / {palette.colors.length} 色{!ids.size && ' · 至少选择一种颜色'}
        </span>
        <button
          className="button primary"
          disabled={!ids.size}
          onClick={() =>
            onApply(palette.colors.filter((color) => ids.has(color.id)).map((color) => color.id))
          }
        >
          应用可用豆色
        </button>
      </div>
    </Modal>
  )
}
