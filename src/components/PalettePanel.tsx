import { useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Palette,
  Search,
  ArrowRightLeft,
  Check,
  Focus,
  RotateCcw,
  Package,
  ShoppingBag,
} from 'lucide-react'
import type { Project, ColorCount } from '../types'
import { colorSymbol } from '../core/symbols'

export function PalettePanel({
  project,
  counts,
  selected,
  onSelect,
  crafting,
  focusColor,
  onFocus,
  onMarkColor,
  onResetProgress,
  onReplace,
  onCustomColor,
  navigator,
  onMaterials,
}: {
  project: Project
  counts: ColorCount[]
  selected: string
  onSelect: (id: string) => void
  crafting: boolean
  focusColor: string | null
  onFocus: (id: string | null) => void
  onMarkColor: (id: string) => void
  onResetProgress: () => void
  onReplace: (id: string) => void
  onCustomColor: () => void
  navigator?: ReactNode
  onMaterials: () => void
}) {
  const [tab, setTab] = useState<'used' | 'all'>('used')
  const [query, setQuery] = useState('')
  const [spare, setSpare] = useState(10)
  const [unitPrice, setUnitPrice] = useState(0.02)
  useEffect(() => setQuery(''), [project.id, project.palette])
  const total = counts.reduce((a, c) => a + c.count, 0)
  const completedCounts = useMemo(() => {
    const result = new Map<string, number>()
    for (const index of project.completed) {
      const id = project.cells[index]
      if (id) result.set(id, (result.get(id) || 0) + 1)
    }
    return result
  }, [project.cells, project.completed])
  const colorCounts = new Map(counts.map((c) => [c.color.id, c.count]))
  const colors = useMemo(
    () =>
      (tab === 'used' ? counts.map((c) => c.color) : project.palette).filter((c) =>
        `${c.id} ${c.name} ${c.hex}`.toLowerCase().includes(query.toLowerCase()),
      ),
    [tab, counts, project.palette, query],
  )
  return (
    <aside className="panel palette-panel" aria-label="配色与用量">
      <div className="panel-heading">
        <span className="step-badge green">03</span>
        <h2>{crafting ? '专注拼制' : '配色与用量'}</h2>
        <Palette size={17} />
      </div>
      <div className="stat-cards">
        <div>
          <strong data-testid="bead-count">{total.toLocaleString()}</strong>
          <span>所需豆子</span>
        </div>
        <div>
          <strong>
            {counts.length}
            <small> 色</small>
          </strong>
          <span>图纸用色</span>
        </div>
      </div>
      {crafting && (
        <div className="craft-progress">
          <div>
            <strong>
              已完成 {project.completed.length} / {total}
            </strong>
            <span>{total ? Math.round((project.completed.length / total) * 100) : 0}%</span>
          </div>
          <progress value={project.completed.length} max={total || 1} />
          <p>选择一种颜色，专注眼前的小进步。</p>
          <button className="text-button" onClick={() => onFocus(null)}>
            <Focus size={14} />
            查看全部颜色
          </button>
        </div>
      )}
      {crafting && navigator}
      <div className="segmented palette-tabs">
        <button className={tab === 'used' ? 'active' : ''} onClick={() => setTab('used')}>
          图纸用色 <span>{counts.length}</span>
        </button>
        <button className={tab === 'all' ? 'active' : ''} onClick={() => setTab('all')}>
          全部颜色
        </button>
      </div>
      <div className="search-field">
        <Search size={15} />
        <input
          aria-label="搜索颜色"
          placeholder="搜索色号、颜色…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
      </div>
      <div className="color-list" role="list" aria-label="颜色清单">
        {colors.length ? (
          colors.map((c) => {
            const count = colorCounts.get(c.id) || 0
            const done = completedCounts.get(c.id) || 0
            const symbol = colorSymbol(project.palette, c.id)
            return (
              <div
                role="listitem"
                key={c.id}
                className={`color-row ${(selected === c.id && !crafting) || (crafting && focusColor === c.id) ? 'selected' : ''}`}
              >
                <button
                  className="color-select"
                  aria-description={`图例 ${symbol}，${count} 颗，${done} 颗已完成，参考色 ${c.hex}`}
                  onClick={() => {
                    onSelect(c.id)
                    if (crafting) onFocus(focusColor === c.id ? null : c.id)
                  }}
                >
                  <span className="sr-only">选择颜色 </span>
                  <span className="color-swatch" style={{ background: c.hex }}>
                    {selected === c.id && !crafting && <span className="swatch-dot" />}
                  </span>
                  <span className="color-description">
                    <strong>
                      <span className="color-id">{c.id}</span> <small>{c.name}</small>
                      <span className="symbol-badge" aria-hidden="true">
                        图例 {symbol}
                      </span>
                    </strong>
                    <span>{crafting ? `${done} / ${count} 已完成` : c.hex.toUpperCase()}</span>
                  </span>
                  <span className="color-quantity">
                    {count}
                    <small>颗</small>
                  </span>
                </button>
                {crafting ? (
                  <button
                    className={`row-action ${done === count && count > 0 ? 'done' : ''}`}
                    disabled={!count}
                    aria-label={`标记${c.id}全部完成`}
                    title="标记此颜色全部完成"
                    onClick={() => onMarkColor(c.id)}
                  >
                    <Check size={15} />
                  </button>
                ) : (
                  <button
                    className="row-action"
                    title="替换此颜色"
                    aria-label={`替换颜色 ${c.id}`}
                    onClick={() => onReplace(c.id)}
                  >
                    <ArrowRightLeft size={13} />
                  </button>
                )}
              </div>
            )
          })
        ) : (
          <div className="empty-mini">
            {query ? '没有找到这个颜色' : '画布还是空的，选择「全部颜色」开始绘制。'}
          </div>
        )}
      </div>
      {!crafting && (
        <button className="add-color-button" onClick={onCustomColor}>
          ＋ 添加自定义颜色
        </button>
      )}
      {crafting && (
        <button
          className="text-button reset-progress"
          disabled={!project.completed.length}
          onClick={onResetProgress}
        >
          <RotateCcw size={14} />
          清空拼制进度
        </button>
      )}
      <div className="materials-note">
        <div>
          <Package size={16} />
          <strong>备豆小助手</strong>
        </div>
        <label>
          预留损耗
          <select aria-label="预留损耗" value={spare} onChange={(e) => setSpare(+e.target.value)}>
            {[0, 5, 10, 15, 20].map((n) => (
              <option key={n} value={n}>
                {n}%
              </option>
            ))}
          </select>
        </label>
        <label>
          单颗参考价（元）
          <input
            aria-label="单颗参考价"
            type="number"
            min="0"
            max="100"
            step="0.01"
            value={unitPrice}
            onChange={(e) => setUnitPrice(Math.max(0, Math.min(100, +e.target.value)))}
          />
        </label>
        <div className="estimate">
          <span>
            <ShoppingBag size={13} />
            建议备豆
          </span>
          <strong>
            {counts
              .reduce((n, c) => n + Math.ceil((c.count * (100 + spare)) / 100), 0)
              .toLocaleString()}{' '}
            颗
          </strong>
        </div>
        <div className="estimate">
          <span>材料估价</span>
          <strong>
            ¥{' '}
            {(
              counts.reduce((n, c) => n + Math.ceil((c.count * (100 + spare)) / 100), 0) * unitPrice
            ).toFixed(2)}
          </strong>
        </div>
        <p>屏幕色仅供参考，请以实物色卡为准。</p>
        <button className="button secondary full-width" onClick={onMaterials}>
          <ShoppingBag size={15} />
          库存与缺豆清单
        </button>
      </div>
    </aside>
  )
}
