import { useEffect, useMemo, useRef, useState } from 'react'
import { Check, Download, Package, RefreshCw, Search, ShoppingBag, Upload } from 'lucide-react'
import type { Project } from '../types'
import { planMaterials, type MaterialOptions, type MaterialIdentity } from '../core/materials'
import {
  INVENTORY_KEY,
  MAX_INVENTORY_QUANTITY,
  MAX_INVENTORY_BYTES,
  loadInventory,
  setInventoryQuantity,
  serializeInventoryBackup,
  parseInventoryBackup,
  importInventoryBackup,
  previewInventoryImport,
  type InventorySnapshot,
  type InventoryBackup,
  type InventoryEntry,
} from '../lib/inventory'
import { buildMaterialsCSV, materialSourceLabel } from '../lib/materialsExport'
import { downloadFile } from '../lib/export'
import { Modal } from './Modal'
import './MaterialsPlanner.css'

type Edit = { text: string; expected: InventoryEntry | null }

export function MaterialsPlanner({ project, onClose }: { project: Project; onClose: () => void }) {
  const [snapshot, setSnapshot] = useState<InventorySnapshot | null>(null)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [changed, setChanged] = useState(false)
  const [busy, setBusy] = useState(false)
  const [scope, setScope] = useState<MaterialOptions['scope']>('whole')
  const [copiesText, setCopiesText] = useState('1')
  const [sparePercent, setSparePercent] = useState(10)
  const [filter, setFilter] = useState('all')
  const [query, setQuery] = useState('')
  const [edits, setEdits] = useState<Record<string, Edit>>({})
  const [preview, setPreview] = useState<{
    backup: InventoryBackup
    baseline: InventorySnapshot
    filename: string
  }>()
  const [importMode, setImportMode] = useState<'keep-existing' | 'replace'>('keep-existing')
  const fileRequest = useRef(0)
  const mounted = useRef(true)
  const input = useRef<HTMLInputElement>(null)
  const read = () => {
    try {
      setSnapshot(loadInventory())
      setChanged(false)
      setError('')
      setMessage('已读取最新库存。若该颜色已变化，请核对最新值，再保留输入或放弃输入。')
      setPreview(undefined)
    } catch (cause) {
      setSnapshot(null)
      setError(cause instanceof Error ? cause.message : '无法读取库存，请检查浏览器存储。')
    }
  }
  useEffect(() => {
    mounted.current = true
    try {
      setSnapshot(loadInventory())
    } catch (cause) {
      setError(String(cause))
    }
    const storage = (event: StorageEvent) => {
      if (event.key === INVENTORY_KEY || event.key === null) setChanged(true)
    }
    addEventListener('storage', storage)
    return () => {
      mounted.current = false
      fileRequest.current++
      removeEventListener('storage', storage)
    }
  }, [])
  const copies = /^\d+$/.test(copiesText) ? Number(copiesText) : 0
  const validCopies = Number.isInteger(copies) && copies >= 1 && copies <= 100
  const options: MaterialOptions = { scope, copies: validCopies ? copies : 1, sparePercent }
  const plan = useMemo(
    () =>
      planMaterials(
        project,
        { scope, copies: validCopies ? copies : 1, sparePercent },
        snapshot?.entries ?? [],
      ),
    [project, scope, copies, validCopies, sparePercent, snapshot],
  )
  const rows = plan.rows.filter(
    (row) =>
      (filter === 'all' ||
        (filter === 'short' ? (row.shortage ?? 0) > 0 : row.required > 0 && row.stock === null)) &&
      `${row.identity.code} ${row.identity.name} ${row.colorIds.join(' ')} ${row.identity.hex}`
        .toLowerCase()
        .includes(query.toLowerCase()),
  )
  const extra =
    snapshot?.entries.filter(
      (entry) => !plan.rows.some((row) => row.identity.key === entry.identity.key),
    ) ?? []
  const pending = Object.keys(edits).length > 0
  const stats = preview ? previewInventoryImport(preview.backup, preview.baseline) : null

  const save = async (identity: MaterialIdentity) => {
    const edit = edits[identity.key]
    if (!edit || busy || !snapshot) return
    const text = edit.text.trim()
    if (text && (!/^\d+$/.test(text) || Number(text) > MAX_INVENTORY_QUANTITY)) {
      setError(`库存请输入 0–${MAX_INVENTORY_QUANTITY} 的整数；留空表示未盘点。`)
      return
    }
    setBusy(true)
    setError('')
    setMessage('')
    try {
      const next = await setInventoryQuantity(
        identity,
        text === '' ? null : Number(text),
        edit.expected,
      )
      if (!mounted.current) return
      setSnapshot(next)
      setEdits((previous) => {
        const next = { ...previous }
        delete next[identity.key]
        return next
      })
      setMessage(
        `${identity.code} 库存已保存${text === '' ? '为未盘点' : `为 ${Number(text)} 颗`}。`,
      )
      setPreview(undefined)
    } catch (cause) {
      if (mounted.current)
        setError(cause instanceof Error ? cause.message : '库存保存失败，输入已保留。')
    } finally {
      if (mounted.current) setBusy(false)
    }
  }
  const change = (identity: MaterialIdentity, text: string) =>
    setEdits((previous) => ({
      ...previous,
      [identity.key]: {
        text,
        expected: previous[identity.key]
          ? previous[identity.key].expected
          : (snapshot?.entries.find((entry) => entry.identity.key === identity.key) ?? null),
      },
    }))
  const stockEditor = (identity: MaterialIdentity, quantity: number | null) => {
    const edit = edits[identity.key]
    const latest = snapshot?.entries.find((entry) => entry.identity.key === identity.key) ?? null
    const conflict = edit && JSON.stringify(edit.expected) !== JSON.stringify(latest)
    return (
      <div className="stock-editor">
        <input
          aria-label={`库存 ${identity.code}${identity.projectName ? ` ${identity.projectName}` : ''} ${identity.beadSize}毫米`}
          inputMode="numeric"
          placeholder="未盘点"
          value={edit?.text ?? (quantity === null ? '' : String(quantity))}
          disabled={busy || !snapshot}
          onChange={(event) => change(identity, event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              void save(identity)
            }
          }}
        />
        <button
          className="icon-button"
          aria-label={`保存库存 ${identity.code}`}
          title="保存此颜色库存"
          disabled={!edit || busy || !snapshot}
          onClick={() => void save(identity)}
        >
          <Check size={17} />
        </button>
        {edit && (
          <button
            className="text-button stock-reset"
            onClick={() =>
              setEdits((previous) => {
                const next = { ...previous }
                delete next[identity.key]
                return next
              })
            }
            disabled={busy}
          >
            放弃输入
          </button>
        )}
        {conflict && (
          <div className="stock-conflict">
            <span>最新库存：{latest ? `${latest.quantity} 颗` : '未盘点'}。上方保留你的输入。</span>
            <button
              className="text-button"
              disabled={busy}
              onClick={() => {
                setEdits((previous) => ({
                  ...previous,
                  [identity.key]: { ...previous[identity.key], expected: latest },
                }))
                setError('')
              }}
            >
              核对后保留此输入
            </button>
          </div>
        )}
      </div>
    )
  }
  const download = (kind: 'csv' | 'inventory') => {
    setError('')
    try {
      if (!snapshot) throw new Error('请先重新读取库存。')
      const latest = loadInventory()
      if (kind === 'csv' && JSON.stringify(latest) !== JSON.stringify(snapshot)) {
        setChanged(true)
        throw new Error('库存已变化，请重新读取并核对后导出清单。')
      }
      if (kind === 'csv')
        downloadFile(
          buildMaterialsCSV(project, options, latest.entries),
          'Pixel-Beads-备豆采购清单.csv',
          'text/csv;charset=utf-8',
        )
      else
        downloadFile(
          serializeInventoryBackup(latest),
          'Pixel-Beads-库存备份.json',
          'application/json',
        )
      setMessage('文件已准备好，请查看浏览器下载。库存数量未改变。')
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '导出失败。')
    }
  }
  const readBackup = async (file: File) => {
    const own = ++fileRequest.current
    setPreview(undefined)
    setError('')
    setMessage('')
    try {
      if (file.size > MAX_INVENTORY_BYTES) throw new Error('库存备份最大支持 4 MB。')
      const json = await file.text()
      if (own !== fileRequest.current) return
      const baseline = loadInventory()
      setSnapshot(baseline)
      setPreview({ backup: parseInventoryBackup(json), baseline, filename: file.name })
      setImportMode('keep-existing')
    } catch (cause) {
      if (own === fileRequest.current)
        setError(cause instanceof Error ? cause.message : '库存文件读取失败。')
    }
  }
  const importBackup = async () => {
    if (!preview || busy || pending) return
    setBusy(true)
    setError('')
    try {
      const next = await importInventoryBackup(preview.backup, preview.baseline, importMode)
      if (!mounted.current) return
      setSnapshot(next)
      setPreview(undefined)
      setChanged(false)
      setMessage('库存备份已导入。数量按选择保留或替换，没有累加。')
    } catch (cause) {
      if (mounted.current)
        setError(cause instanceof Error ? cause.message : '导入失败，请重新读取文件。')
    } finally {
      if (mounted.current) setBusy(false)
    }
  }

  return (
    <Modal
      title="库存与缺豆清单"
      subtitle={`${project.name} · ${project.beadSize} mm 拼豆`}
      wide
      onClose={onClose}
    >
      <div className="materials-planner">
        <p className="materials-intro">
          先盘点盒里的豆，再准备眼前的作品。留空是「未盘点」，填 0 是「确认没有」。
        </p>
        <div className="material-options">
          <label>
            计算范围
            <select
              aria-label="备豆计算范围"
              value={scope}
              onChange={(event) => setScope(event.target.value as MaterialOptions['scope'])}
            >
              <option value="whole">整幅图纸</option>
              <option value="remaining">未完成部分</option>
            </select>
          </label>
          <label>
            制作份数
            <input
              aria-label="制作份数"
              inputMode="numeric"
              value={copiesText}
              onChange={(event) => setCopiesText(event.target.value)}
            />
          </label>
          <label>
            预留损耗
            <select
              aria-label="清单预留损耗"
              value={sparePercent}
              onChange={(event) => setSparePercent(Number(event.target.value))}
            >
              {[0, 5, 10, 15, 20].map((value) => (
                <option key={value} value={value}>
                  {value}%
                </option>
              ))}
            </select>
          </label>
        </div>
        {!validCopies && <p role="alert">份数请输入 1–100 的整数；有效前不生成采购清单。</p>}
        <p className="material-note">
          {scope === 'remaining'
            ? '每份都按当前图纸未完成的部分计算。'
            : '每份都按完整图纸计算，包含已拼好的部分。'}
          库存指盒内可用量，不含底板上的豆；拼制打卡和导出都不会自动扣库存。
        </p>
        {validCopies && (
          <div className="material-summary" aria-label="备料汇总">
            <div>
              <Package size={19} />
              <strong>{plan.totalRequired.toLocaleString()}</strong>
              <span>含损耗需求 / 颗</span>
            </div>
            <div>
              <ShoppingBag size={19} />
              <strong>{plan.knownShortage.toLocaleString()}</strong>
              <span>已知缺豆 / 颗</span>
            </div>
            <div>
              <Search size={19} />
              <strong>{plan.unknownCount}</strong>
              <span>还需盘点 / 色</span>
            </div>
          </div>
        )}
        {(changed || !snapshot) && (
          <div className="material-warning" role="status">
            <span>
              {changed
                ? '另一页面更改了库存。请重新读取后核对；未保存的输入会保留。'
                : '暂时无法读取本地库存，清单按未知数量显示。'}
            </span>
            <button className="text-button" disabled={busy} onClick={read}>
              <RefreshCw size={15} />
              重新读取库存
            </button>
          </div>
        )}
        <div className="material-toolbar">
          <label className="search-field">
            <Search size={15} />
            <input
              aria-label="筛选备豆颜色"
              placeholder="搜索色号或颜色"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          </label>
          <select
            aria-label="备豆筛选"
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="all">全部用色</option>
            <option value="short">已知缺豆</option>
            <option value="unknown">需要盘点</option>
          </select>
        </div>
        <div className="material-list" aria-label="备豆用量清单">
          {rows.map((row) => (
            <article className="material-row" key={row.identity.key}>
              <div className="material-color">
                <span className="color-swatch" style={{ background: row.identity.hex }} />
                <div>
                  <strong className="color-id">
                    {row.identity.code} <small>{row.identity.name}</small>
                  </strong>
                  <span>
                    {materialSourceLabel[row.identity.source]} · 图例 {row.symbols.join(' / ')}
                  </span>
                  <span>
                    {row.identity.hex} · {row.identity.beadSize} mm
                  </span>
                  {row.colorIds.some((id) => id !== row.identity.code) && (
                    <span className="color-id">图纸别名：{row.colorIds.join(' / ')}</span>
                  )}
                </div>
              </div>
              <div className="material-numbers">
                <div>
                  <span>含损耗需求</span>
                  <strong>
                    {validCopies ? row.required.toLocaleString() : '—'} <small>颗</small>
                  </strong>
                </div>
                <div>
                  <span>盒内库存</span>
                  {stockEditor(row.identity, row.stock)}
                </div>
                <div className={row.shortage ? 'material-shortage' : ''}>
                  <span>还缺</span>
                  <strong>
                    {!validCopies
                      ? '—'
                      : row.shortage === null
                        ? '待盘点'
                        : `${row.shortage.toLocaleString()} 颗`}
                  </strong>
                </div>
              </div>
            </article>
          ))}
          {!rows.length && (
            <p className="empty-mini">
              {!plan.rows.length
                ? '这张图纸还是空白，画上几颗豆后就能准备材料。'
                : '当前筛选没有匹配颜色。'}
            </p>
          )}
        </div>
        {extra.length > 0 && (
          <details className="other-stock">
            <summary>其他颜色与作品库存 · {extra.length} 项</summary>
            <p className="material-note">
              不同直径分别保存。专属色按作品编号区分，复制或导入为新作品后不会自动关联旧库存。
            </p>
            {extra.map((entry) => (
              <div className="extra-stock-row" key={entry.identity.key}>
                <span className="color-id">
                  <strong>{entry.identity.code}</strong> · {entry.identity.name}
                  <small>
                    {materialSourceLabel[entry.identity.source]} · {entry.identity.beadSize} mm
                    {entry.identity.projectName ? ` · ${entry.identity.projectName}` : ''}
                  </small>
                </span>
                {stockEditor(entry.identity, entry.quantity)}
              </div>
            ))}
          </details>
        )}
        <p className="material-note">
          Studio 的 PB 编号是屏幕参考色，不是品牌实物色号。MARD
          为社区参考数据；请核对实物色卡后采购。相同物料合并需求后向上取整，库存仅抵扣一次。
        </p>
        {pending && (
          <p className="material-warning">
            有尚未保存的库存输入。逐色点击 ✓ 保存后，才能导出或导入；关闭窗口会放弃这些输入。
          </p>
        )}
        <div className="material-actions">
          <button
            className="button primary"
            disabled={!snapshot || !validCopies || busy || pending || changed}
            onClick={() => download('csv')}
          >
            <Download size={16} />
            导出备豆清单 CSV
          </button>
          <button className="button secondary" disabled={busy} onClick={read}>
            <RefreshCw size={16} />
            重新读取库存
          </button>
        </div>
        <details className="inventory-backup">
          <summary>备份与迁移库存</summary>
          <p className="material-note">
            库存单独保存，不在作品库备份中。导入只影响对应颜色，数量不会相加。作品专属色的编号会保留，原作品更换编号后请手动核对。
          </p>
          <div className="material-actions">
            <button
              className="button secondary"
              disabled={!snapshot || busy || pending}
              onClick={() => download('inventory')}
            >
              <Download size={16} />
              导出库存备份
            </button>
            <button
              className="button secondary"
              disabled={busy || pending}
              onClick={() => input.current?.click()}
            >
              <Upload size={16} />
              选择库存备份
            </button>
            <input
              ref={input}
              hidden
              type="file"
              accept=".json,application/json"
              aria-label="导入库存备份"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void readBackup(file)
              }}
            />
          </div>
          {preview && stats && (
            <div className="inventory-import-preview">
              <p>
                <strong>{preview.filename}</strong>
                <br />
                新增 {stats.added} 项 · 相同 {stats.identical} 项 · 数量不同 {stats.conflicts} 项
              </p>
              <label>
                同色数量不同时
                <select
                  aria-label="库存导入冲突处理"
                  value={importMode}
                  onChange={(event) => setImportMode(event.target.value as typeof importMode)}
                >
                  <option value="keep-existing">保留本地数量</option>
                  <option value="replace">使用备份中的数量</option>
                </select>
              </label>
              <button
                className="button primary"
                disabled={busy || pending}
                onClick={() => void importBackup()}
              >
                确认导入库存
              </button>
            </div>
          )}
        </details>
        {error && (
          <p className="material-warning" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="material-message" role="status">
            {message}
          </p>
        )}
      </div>
    </Modal>
  )
}
