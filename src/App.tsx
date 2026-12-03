import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  ArrowDownToLine,
  ArrowLeft,
  ArrowRight,
  CheckCheck,
  ChevronDown,
  CircleHelp,
  Copy,
  Download,
  Eraser,
  FileJson,
  FileSpreadsheet,
  FolderOpen,
  Grid2X2,
  Hand,
  Heart,
  Image,
  Keyboard,
  Layers,
  LoaderCircle,
  Maximize,
  Minus,
  Moon,
  MousePointer2,
  PaintBucket,
  Pencil,
  Pipette,
  Play,
  Plus,
  Redo2,
  RotateCw,
  Save,
  ScanLine,
  Search,
  ShieldCheck,
  Sparkles,
  Square,
  Scan,
  Sun,
  Trash2,
  Undo2,
  X,
  FlipHorizontal2,
  FlipVertical2,
  Printer,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import type { ConvertOptions, Pattern, Project, RenderMode, Template, Tool } from './types'
import { PALETTES, MARD_ATTRIBUTION } from './data/palettes'
import { TEMPLATES } from './data/templates'
import { countColors, replaceColor, transformPattern, resizePattern } from './core/pattern'
import {
  createProject,
  copyProject,
  projectModifiedAt,
  safeDisplayName,
  deleteProject,
  listProjects,
  loadDraft,
  parseProject,
  saveDraft,
  saveProject,
  serializeProject,
  DraftConflictError,
  LibraryConflictError,
  CorruptDraftError,
  replaceCorruptDraft,
} from './lib/storage'
import {
  downloadFile,
  exportCSV,
  exportPNG,
  exportSVG,
  printProject,
  exportChartPNG,
  exportChartSVG,
} from './lib/export'
import { loadImageFile, imageToData } from './lib/image'
import { assessImageSize, recommendImageSize, type ImageSize } from './core/imageSizing'
import { useHistory } from './hooks/history'
import { remapPalette, removeIsolatedCells, cropImageData } from './core/enhance'
import { TextCreator } from './components/TextCreator'
import { CropImage } from './components/CropImage'
import { BeadCanvas } from './components/BeadCanvas'
import { SourcePanel } from './components/SourcePanel'
import { PalettePanel } from './components/PalettePanel'
import { PatternPreview } from './components/PatternPreview'
import { Modal } from './components/Modal'
import { AvailableColors } from './components/AvailableColors'
import { availableColors, readAvailability, saveAvailability } from './lib/availableColors'
import { CraftNavigator } from './components/CraftNavigator'
import { SelectionTools } from './components/SelectionTools'
import { useSelectionEditor } from './hooks/useSelectionEditor'
import { LibraryBackup } from './components/LibraryBackup'
import { MaterialsPlanner } from './components/MaterialsPlanner'
import { RecycleBin } from './components/RecycleBin'

const defaults: ConvertOptions = {
  width: 32,
  height: 32,
  maxColors: 16,
  brightness: 0,
  contrast: 0,
  saturation: 0,
  dithering: false,
  removeBackground: false,
  backgroundTolerance: 18,
}
const tools: { id: Tool; name: string; key: string; icon: typeof Pencil }[] = [
  { id: 'pencil', name: '画笔', key: 'B', icon: Pencil },
  { id: 'eraser', name: '橡皮', key: 'E', icon: Eraser },
  { id: 'fill', name: '填充', key: 'F', icon: PaintBucket },
  { id: 'picker', name: '吸色', key: 'I', icon: Pipette },
  { id: 'line', name: '直线', key: 'L', icon: Minus },
  { id: 'rectangle', name: '矩形', key: 'R', icon: Square },
  { id: 'select', name: '矩形选区', key: 'M', icon: Scan },
  { id: 'hand', name: '拖动画布', key: 'H', icon: Hand },
]
type Page = 'studio' | 'gallery' | 'library' | 'guide'
type Dialog =
  | 'export'
  | 'new'
  | 'help'
  | 'replace'
  | 'color'
  | 'text'
  | 'crop'
  | 'image-size'
  | 'clean'
  | 'available'
  | 'backup'
  | 'materials'
  | 'recycle'
  | null

export default function App() {
  const startupError = useRef('')
  const startupCorrupt = useRef<string | null>(null)
  const draftBase = useRef<Project | null>(null)
  const galleryBase = useRef(new Map<string, Project>())
  const history = useHistory<Project>(() => {
    try {
      const draft = loadDraft()
      draftBase.current = draft
      listProjects().forEach((p) => galleryBase.current.set(p.id, p))
      if (draft) return draft
    } catch (e) {
      startupError.current = String(e)
      if (e instanceof CorruptDraftError) startupCorrupt.current = e.raw
    }
    return createProject(TEMPLATES[0].pattern, TEMPLATES[0].name, PALETTES[0].id)
  })
  const project = history.value
  const [page, setPage] = useState<Page>('studio')
  const [dialog, setDialog] = useState<Dialog>(null)
  const [tool, setTool] = useState<Tool>('pencil')
  const [color, setColor] = useState(
    project.palette.find((c) => c.hex.toLowerCase() === '#e88a45')?.id || project.palette[0].id,
  )
  const [mode, setMode] = useState<RenderMode>('beads')
  const [grid, setGrid] = useState(false)
  const [boards, setBoards] = useState(false)
  const [zoom, setZoom] = useState(1)
  const [brush, setBrush] = useState(1)
  const [mirror, setMirror] = useState(false)
  const [crafting, setCrafting] = useState(false)
  const [focusColor, setFocusColor] = useState<string | null>(null)
  const [options, setOptions] = useState<ConvertOptions>({
    ...defaults,
    width: project.width,
    height: project.height,
  })
  const [paletteId, setPaletteId] = useState(
    PALETTES.some((p) => p.id === project.paletteId) ? project.paletteId : PALETTES[0].id,
  )
  const [availability, setAvailability] = useState(readAvailability)
  const [saveConflict, setSaveConflict] = useState(false)
  const [libraryConflict, setLibraryConflict] = useState(false)
  const [corruptDraft, setCorruptDraft] = useState<string | null>(startupCorrupt.current)
  const [confirmDraftReplace, setConfirmDraftReplace] = useState(false)
  const [navigationTarget, setNavigationTarget] = useState<{
    index: number
    token: number
    focus?: boolean
  }>()
  const [exportCompleted, setExportCompleted] = useState(false)
  const [exportFocus, setExportFocus] = useState(false)
  const [source, setSource] = useState<{
    data: ImageData
    url: string
    name: string
    dimensions: ImageSize
  } | null>(null)
  const [busy, setBusy] = useState(false)
  const [saved, setSaved] = useState('正在保存…')
  const [toast, setToast] = useState('')
  const [mobileTab, setMobileTab] = useState('canvas')
  const [hover, setHover] = useState([0, 0])
  const [library, setLibrary] = useState<Project[]>([])
  const [filter, setFilter] = useState('全部')
  const [search, setSearch] = useState('')
  const [newName, setNewName] = useState('我的新作品')
  const [newSize, setNewSize] = useState(32)
  const [replaceFrom, setReplaceFrom] = useState('')
  const [replaceTo, setReplaceTo] = useState('')
  const [customHex, setCustomHex] = useState('#e77d55')
  const [customName, setCustomName] = useState('我的颜色')
  const [dark, setDark] = useState(() => {
    try {
      return localStorage.getItem('pixel-beads:theme') === 'dark'
    } catch {
      return false
    }
  })
  const [online, setOnline] = useState(navigator.onLine)
  const fileInput = useRef<HTMLInputElement>(null)
  const worker = useRef<Worker | null>(null)
  const conversionCancel = useRef<(() => void) | null>(null)
  const imageRequest = useRef(0)
  const currentProject = useRef(project)
  const projectSwitch = useRef(0)
  currentProject.current = project
  const notice = useCallback((message: string) => setToast(message), [])
  const counts = useMemo(() => countColors(project), [project])
  const total = counts.reduce((sum, c) => sum + c.count, 0)
  const activeColor = project.palette.find((c) => c.id === color) || project.palette[0]
  const palette = PALETTES.find((p) => p.id === paletteId) || PALETTES[0]
  const candidates = useMemo(() => availableColors(palette, availability), [palette, availability])
  const cancelConversion = useCallback(() => {
    conversionCancel.current?.()
    conversionCancel.current = null
  }, [])
  const persistDraft = useCallback((next: Project) => {
    try {
      saveDraft(next, draftBase.current)
    } catch (cause) {
      if (cause instanceof CorruptDraftError) setCorruptDraft(cause.raw)
      throw cause
    }
    draftBase.current = next
    setSaveConflict(false)
  }, [])
  const persistProject = useCallback(async (next: Project) => {
    try {
      await saveProject(next, galleryBase.current.get(next.id) ?? null)
      setLibraryConflict(false)
    } catch (cause) {
      if (cause instanceof LibraryConflictError) setLibraryConflict(true)
      throw cause
    }
    galleryBase.current.set(next.id, next)
  }, [])

  useEffect(() => {
    cancelConversion()
    // Conversion may already have finished and be waiting for the library write lock.
    // Any changed input must invalidate that pending project switch as well.
    projectSwitch.current++
  }, [project, source, options, paletteId, availability, cancelConversion])

  useEffect(() => {
    if (!toast) return
    const timeout = window.setTimeout(() => setToast(''), 4800)
    return () => clearTimeout(timeout)
  }, [toast])
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light'
    try {
      localStorage.setItem('pixel-beads:theme', dark ? 'dark' : 'light')
    } catch {
      /* Theme does not require persistence. */
    }
  }, [dark])
  useEffect(() => {
    const change = () => setOnline(navigator.onLine)
    addEventListener('online', change)
    addEventListener('offline', change)
    return () => {
      removeEventListener('online', change)
      removeEventListener('offline', change)
    }
  }, [])
  useEffect(() => {
    setSaved('正在保存…')
    const timer = setTimeout(() => {
      try {
        persistDraft(project)
        setSaved('已自动保存')
      } catch (e) {
        if (e instanceof DraftConflictError) setSaveConflict(true)
        setSaved('保存失败，请导出备份')
        notice(e instanceof Error ? e.message : '本地存储不可用，请导出项目文件备份。')
      }
    }, 500)
    return () => clearTimeout(timer)
  }, [project, notice, persistDraft])
  useEffect(() => {
    const persist = () => {
      try {
        persistDraft(currentProject.current)
      } catch (e) {
        if (e instanceof DraftConflictError) setSaveConflict(true)
      }
    }
    addEventListener('pagehide', persist)
    return () => {
      persist()
      removeEventListener('pagehide', persist)
      worker.current?.terminate()
      conversionCancel.current?.()
    }
  }, [persistDraft])
  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key !== 'pixel-beads:draft:v1') return
      try {
        const next = loadDraft()
        setCorruptDraft(null)
        if (
          (next ? serializeProject(next) : null) !==
          (draftBase.current ? serializeProject(draftBase.current) : null)
        ) {
          setSaveConflict(true)
          setSaved('另一标签页有新存稿')
        }
      } catch (cause) {
        if (cause instanceof CorruptDraftError) setCorruptDraft(cause.raw)
      }
    }
    addEventListener('storage', changed)
    return () => removeEventListener('storage', changed)
  }, [])
  useEffect(() => {
    if (startupError.current) notice('上次存稿暂时无法读取，你仍可创作并导出备份。')
  }, [notice])
  useEffect(() => {
    if (!project.palette.some((c) => c.id === color)) setColor(project.palette[0].id)
  }, [project.palette, color])
  useEffect(() => {
    if (focusColor && !project.palette.some((c) => c.id === focusColor)) setFocusColor(null)
  }, [project.palette, focusColor])

  const changePattern = useCallback(
    (pattern: Pattern, nextPaletteId?: string) => {
      history.update((previous) => {
        if (
          pattern.cells.length === previous.cells.length &&
          pattern.cells.every((c, i) => c === previous.cells[i]) &&
          pattern.width === previous.width &&
          pattern.height === previous.height &&
          pattern.palette === previous.palette &&
          (!nextPaletteId || nextPaletteId === previous.paletteId)
        )
          return previous
        const sameDimensions =
          previous.width === pattern.width && previous.height === pattern.height
        const completed = sameDimensions
          ? previous.completed.filter(
              (i) => pattern.cells[i] === previous.cells[i] && pattern.cells[i] !== null,
            )
          : []
        return {
          ...previous,
          ...pattern,
          paletteId: nextPaletteId ?? previous.paletteId,
          completed,
          updatedAt: projectModifiedAt(previous),
        }
      })
    },
    [history.update],
  )
  const selectionEditor = useSelectionEditor(project, changePattern, notice)
  const startSelectionPaste = useCallback(() => {
    if (!selectionEditor.clipboard) return
    setTool('select')
    setMobileTab('canvas')
    selectionEditor.beginPaste()
    setNavigationTarget({
      index:
        (selectionEditor.selection?.y ?? 0) * project.width + (selectionEditor.selection?.x ?? 0),
      token: Date.now(),
      focus: true,
    })
  }, [
    selectionEditor.clipboard,
    selectionEditor.beginPaste,
    selectionEditor.selection,
    project.width,
  ])
  useEffect(() => {
    if (tool !== 'select' || crafting) {
      selectionEditor.setSelection(null)
      selectionEditor.cancel()
    }
  }, [tool, crafting, selectionEditor.setSelection, selectionEditor.cancel])
  useEffect(() => {
    setOptions((value) => ({ ...value, width: project.width, height: project.height }))
  }, [project.width, project.height])
  const save = useCallback(async () => {
    try {
      if (saveConflict) throw new DraftConflictError()
      const current = currentProject.current
      persistDraft(current)
      await persistProject(current)
      setSaved('已自动保存')
      notice('作品已收藏到「我的作品」，随时回来继续。')
    } catch (e) {
      if (e instanceof DraftConflictError) setSaveConflict(true)
      notice(e instanceof Error ? e.message : '保存失败，请导出项目备份。')
    }
  }, [notice, persistDraft, persistProject, saveConflict])
  const beginProject = async (next: Project, savedBaseline?: Project) => {
    const switchRequest = ++projectSwitch.current
    cancelConversion()
    imageRequest.current++
    if (saveConflict) {
      notice('另一标签页有新存稿，请先另存本页副本，再切换作品。')
      return false
    }
    if (next.id === currentProject.current.id) next = currentProject.current
    const previous = currentProject.current
    try {
      persistDraft(previous)
      await persistProject(previous)
    } catch (e) {
      if (e instanceof DraftConflictError) setSaveConflict(true)
      notice(e instanceof Error ? e.message : '旧作品保存失败，请先导出备份。')
      return false
    }
    if (switchRequest !== projectSwitch.current) return false
    if (currentProject.current !== previous) {
      notice('等待保存时图纸有新修改，请再次选择要打开的作品。')
      return false
    }
    // Commit the switch synchronously so two queued opens cannot replace one another.
    try {
      persistDraft(next)
    } catch (cause) {
      if (cause instanceof DraftConflictError) setSaveConflict(true)
      notice(cause instanceof Error ? cause.message : '切换前保存失败，请导出当前作品。')
      return false
    }
    currentProject.current = next
    if (savedBaseline && next.id !== previous.id) galleryBase.current.set(next.id, savedBaseline)
    history.reset(next)
    setCrafting(false)
    setFocusColor(null)
    setZoom(1)
    setNavigationTarget(undefined)
    setPage('studio')
    setMobileTab('canvas')
    setColor(next.palette[0].id)
    setDialog(null)
    setOptions((o) => ({ ...o, width: next.width, height: next.height }))
    setPaletteId(PALETTES.some((p) => p.id === next.paletteId) ? next.paletteId : PALETTES[0].id)
    return true
  }
  const useTemplate = async (template: Template) => {
    if (await beginProject(createProject(template.pattern, template.name, PALETTES[0].id)))
      notice(`已打开「${template.name}」，现在就添上你的创意吧。`)
  }
  const showPage = (next: Page) => {
    if (next === 'library') {
      try {
        const savedProjects = listProjects()
        savedProjects.forEach((p) => {
          if (!galleryBase.current.has(p.id)) galleryBase.current.set(p.id, p)
        })
        setLibrary(savedProjects)
      } catch (e) {
        notice(e instanceof Error ? e.message : '作品列表读取失败。')
      }
    }
    setPage(next)
    setSearch('')
    setFilter('全部')
  }
  const completeCells = (indices: number[]) =>
    history.update((previous) => {
      const done = new Set(previous.completed)
      indices.forEach((i) => {
        if (previous.cells[i] && (!focusColor || previous.cells[i] === focusColor)) {
          if (done.has(i)) done.delete(i)
          else done.add(i)
        }
      })
      return { ...previous, completed: [...done], updatedAt: projectModifiedAt(previous) }
    })
  const markColor = (id: string) =>
    history.update((previous) => ({
      ...previous,
      completed: [
        ...new Set([
          ...previous.completed,
          ...previous.cells.map((c, i) => (c === id ? i : -1)).filter((i) => i >= 0),
        ]),
      ],
      updatedAt: projectModifiedAt(previous),
    }))
  const onFile = async (file: File) => {
    cancelConversion()
    projectSwitch.current++
    const request = ++imageRequest.current
    try {
      const image = await loadImageFile(file)
      if (request !== imageRequest.current) return
      const data = imageToData(image, 1024)
      const canvas = document.createElement('canvas')
      canvas.width = data.width
      canvas.height = data.height
      canvas.getContext('2d')!.putImageData(data, 0, 0)
      const dimensions = { width: image.naturalWidth, height: image.naturalHeight }
      setSource({ data, url: canvas.toDataURL('image/png'), name: file.name, dimensions })
      setOptions((o) => ({
        ...o,
        ...recommendImageSize(dimensions, o.width),
      }))
      notice('已识别图片尺寸并自动匹配画板，请查看尺寸提示后生成图纸。')
    } catch (e) {
      if (request === imageRequest.current)
        notice(e instanceof Error ? e.message : '图片无法读取，请换一张试试。')
    }
  }
  const convert = (allowDistortion = false) => {
    if (!source || busy) return
    if (saveConflict) {
      notice('请先处理另一标签页的新存稿，再生成图纸。')
      return
    }
    if (!allowDistortion && assessImageSize(source.dimensions, options).ratioMismatch) {
      setDialog('image-size')
      return
    }
    setDialog(null)
    cancelConversion()
    projectSwitch.current++
    const original = currentProject.current
    let active = true
    let timeout: number | undefined
    let nextWorker: Worker | undefined
    const finish = () => {
      active = false
      clearTimeout(timeout)
      nextWorker?.terminate()
      worker.current = null
      conversionCancel.current = null
      setBusy(false)
    }
    try {
      setBusy(true)
      nextWorker = new Worker(new URL('./workers/convert.worker.ts', import.meta.url), {
        type: 'module',
      })
      worker.current = nextWorker
      conversionCancel.current = finish
      timeout = window.setTimeout(() => {
        finish()
        notice('转换耗时过长，请降低图纸尺寸后重试。')
      }, 30000)
      nextWorker.onmessage = async (event) => {
        if (!active || currentProject.current !== original) return
        finish()
        if (event.data.error) {
          notice(event.data.error)
          return
        }
        try {
          const next = createProject(
            { ...event.data.pattern, palette: palette.colors },
            source.name.replace(/\.[^.]+$/, '').slice(0, 100),
            palette.id,
          )
          if (await beginProject(next))
            notice(`图纸生成完成，使用 ${countColors(next).length} 种颜色。`)
        } catch (e) {
          notice(e instanceof Error ? e.message : '无法创建图纸，请重试。')
        }
      }
      nextWorker.onerror = () => {
        if (!active) return
        finish()
        notice('转换失败，请刷新页面后重试，作品已留在本地。')
      }
      nextWorker.postMessage({ image: source.data, palette: candidates, options })
    } catch {
      finish()
      notice('转换无法启动，请刷新页面后重试，或继续手动创作。')
    }
  }
  const importProject = async (file: File) => {
    const request = ++imageRequest.current
    projectSwitch.current++
    try {
      if (file.size > 2 * 1024 * 1024) throw new Error('项目文件过大，最大支持 2 MB。')
      const next = parseProject(await file.text())
      if (request !== imageRequest.current) return
      if (await beginProject(copyProject(next))) notice('项目导入成功，颜色和拼制进度已恢复。')
    } catch (e) {
      notice(e instanceof Error ? e.message : '无法读取这个项目文件。')
    }
  }
  const doExport = async (kind: string) => {
    try {
      const chartOptions = {
        showCompleted: exportCompleted,
        focusColor: exportFocus ? focusColor : null,
      }
      if (kind === 'chart-png') await exportChartPNG(project, chartOptions)
      if (kind === 'chart-svg') exportChartSVG(project, chartOptions)
      if (kind === 'png') await exportPNG(project, mode)
      if (kind === 'svg') exportSVG(project)
      if (kind === 'csv') exportCSV(project)
      if (kind === 'json')
        downloadFile(
          serializeProject(project),
          `${project.name.replace(/[<>:"/\\|?*]/g, '_')}.pixel-beads.json`,
          'application/json',
        )
      if (kind === 'print') {
        printProject(project, chartOptions)
        notice('打印预览已打开，可在打印窗口选择「另存为 PDF」。')
        return
      }
      notice('文件已准备好，请查看浏览器下载。')
    } catch (e) {
      notice(e instanceof Error ? e.message : '导出失败，请重试。')
    }
  }
  useEffect(() => {
    const shortcut = (e: globalThis.KeyboardEvent) => {
      if (dialog || page !== 'studio') return
      const target = e.target as HTMLElement
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName) || target.isContentEditable)
        return
      const mod = e.ctrlKey || e.metaKey
      if (!crafting && (mod || e.key === 'Delete' || e.key === 'Escape')) {
        const key = e.key.toLowerCase()
        if (mod && key === 'c' && selectionEditor.selection && !selectionEditor.pasting) {
          e.preventDefault()
          selectionEditor.copy()
          return
        }
        if (mod && key === 'x' && selectionEditor.selection && !selectionEditor.pasting) {
          e.preventDefault()
          selectionEditor.copy(true)
          return
        }
        if (mod && key === 'v' && selectionEditor.clipboard) {
          e.preventDefault()
          startSelectionPaste()
          return
        }
        if (key === 'delete' && selectionEditor.selection && !selectionEditor.pasting) {
          e.preventDefault()
          selectionEditor.remove()
          return
        }
        if (key === 'escape') {
          e.preventDefault()
          if (selectionEditor.pasting) selectionEditor.cancel()
          else selectionEditor.setSelection(null)
          return
        }
      }
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        if (e.shiftKey) history.redo()
        else history.undo()
        return
      }
      if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        history.redo()
        return
      }
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault()
        save()
        return
      }
      if (mod || e.altKey) return
      const matched = tools.find((t) => t.key.toLowerCase() === e.key.toLowerCase())
      if (matched && !crafting) setTool(matched.id)
      if (e.key.toLowerCase() === 'g') setGrid((v) => !v)
      if (e.key === '+' || e.key === '=') setZoom((v) => Math.min(16, v + 0.25))
      if (e.key === '-') setZoom((v) => Math.max(0.5, v - 0.25))
      if (e.key === '0') setZoom(1)
      if (e.key === '?') setDialog('help')
    }
    addEventListener('keydown', shortcut)
    return () => removeEventListener('keydown', shortcut)
  }, [
    dialog,
    page,
    crafting,
    history.undo,
    history.redo,
    save,
    selectionEditor,
    startSelectionPaste,
  ])

  return (
    <div className="app-shell">
      <a className="skip-link" href="#main">
        跳到创作区域
      </a>
      <header className="site-header">
        <div className="header-inner">
          <button
            className="brand"
            onClick={() => showPage('studio')}
            aria-label="PixelBeads 拼豆工坊首页"
          >
            <span className="brand-mark">
              {Array.from({ length: 9 }, (_, i) => (
                <i key={i} />
              ))}
            </span>
            <span>
              Pixel<span className="brand-light">Beads</span>
              <small>拼豆工坊</small>
            </span>
          </button>
          <nav aria-label="主导航">
            {(
              [
                { id: 'studio', name: '创作工作台' },
                { id: 'gallery', name: '灵感图鉴' },
                { id: 'library', name: '我的作品' },
                { id: 'guide', name: '使用指南' },
              ] as const
            ).map((item) => (
              <button
                key={item.id}
                className={page === item.id ? 'active' : ''}
                onClick={() => showPage(item.id)}
              >
                {item.name}
                {item.id === 'gallery' && <span className="nav-dot" />}
              </button>
            ))}
          </nav>
          <div className="header-actions">
            <span className="local-badge">
              <span />
              {online ? '本地创作 · 安心保存' : '离线模式 · 继续创作'}
            </span>
            <button
              className="icon-button"
              aria-label={dark ? '切换浅色模式' : '切换深色模式'}
              onClick={() => setDark(!dark)}
            >
              {dark ? <Sun size={18} /> : <Moon size={18} />}
            </button>
            <button
              className="icon-button"
              aria-label="快捷键帮助"
              onClick={() => setDialog('help')}
            >
              <CircleHelp size={19} />
            </button>
          </div>
        </div>
      </header>
      <main id="main">
        {libraryConflict && (
          <div className="save-conflict" role="alert">
            <div>
              <strong>另一页面更改了作品库</strong>
              <p>当前画面仍保留。另存一份新作品后继续编辑，已有收藏和回收作品会保留。</p>
            </div>
            <button
              className="button secondary"
              onClick={async () => {
                const source = currentProject.current
                const copy = copyProject(
                  source,
                  safeDisplayName(source.name, '未命名作品', 114) + ' · 副本',
                )
                try {
                  await saveProject(copy, null)
                  galleryBase.current.set(copy.id, copy)
                  if (currentProject.current !== source) {
                    notice('操作期间画面有新修改，操作前的副本已收藏；请核对当前画面后再保存。')
                    return
                  }
                  persistDraft(copy)
                  currentProject.current = copy
                  history.reset(copy)
                  setLibraryConflict(false)
                  notice('本页已另存为新作品，原收藏与回收记录仍保留。')
                } catch (cause) {
                  if (cause instanceof DraftConflictError) setSaveConflict(true)
                  notice(cause instanceof Error ? cause.message : '另存失败，请导出当前画面。')
                }
              }}
            >
              将本页另存为新作品
            </button>
            <button className="text-button" onClick={() => void doExport('json')}>
              导出当前作品
            </button>
          </div>
        )}
        {corruptDraft !== null && (
          <div className="save-conflict" role="alert">
            <div>
              <strong>上次存稿无法读取，原始内容已保护</strong>
              <p>
                自动保存已暂停。可以先下载原文留存，或导出当前画面；确认后才用当前画面替换损坏存稿。
              </p>
            </div>
            <button
              className="button secondary"
              onClick={() =>
                downloadFile(corruptDraft, 'Pixel-Beads-原始存稿.txt', 'text/plain;charset=utf-8')
              }
            >
              下载原始存稿
            </button>
            <button className="text-button" onClick={() => void doExport('json')}>
              导出当前画面
            </button>
            {!confirmDraftReplace ? (
              <button className="text-button" onClick={() => setConfirmDraftReplace(true)}>
                替换损坏存稿…
              </button>
            ) : (
              <>
                <span>原始存稿将被当前画面替换。请先保留所需备份。</span>
                <button
                  className="button secondary"
                  onClick={() => {
                    try {
                      replaceCorruptDraft(currentProject.current, corruptDraft)
                      draftBase.current = currentProject.current
                      setCorruptDraft(null)
                      setConfirmDraftReplace(false)
                      setSaveConflict(false)
                      setSaved('已自动保存')
                      notice('已用当前画面替换损坏存稿，自动保存恢复。')
                    } catch (cause) {
                      notice(cause instanceof Error ? cause.message : '替换失败，原文已保留。')
                    }
                  }}
                >
                  确认用当前画面替换
                </button>
                <button className="text-button" onClick={() => setConfirmDraftReplace(false)}>
                  取消替换
                </button>
              </>
            )}
          </div>
        )}
        {saveConflict && (
          <div className="save-conflict" role="alert">
            <div>
              <strong>另一标签页已更新存稿</strong>
              <p>本页作品仍在，另存副本后可继续编辑；另一页的新稿会保留到「我的作品」。</p>
            </div>
            <button
              className="button secondary"
              onClick={async () => {
                const source = currentProject.current
                try {
                  const latest = loadDraft()
                  if (latest) {
                    const savedVersion = listProjects().find((p) => p.id === latest.id)
                    const backup =
                      savedVersion && serializeProject(savedVersion) !== serializeProject(latest)
                        ? copyProject(
                            latest,
                            safeDisplayName(latest.name, '未命名作品', 108) + ' · 另一页存稿',
                          )
                        : latest
                    await saveProject(backup, savedVersion?.id === backup.id ? savedVersion : null)
                    galleryBase.current.set(backup.id, backup)
                  }
                  const copy = copyProject(
                    source,
                    safeDisplayName(source.name, '未命名作品', 114) + ' · 副本',
                  )
                  await saveProject(copy)
                  galleryBase.current.set(copy.id, copy)
                  if (currentProject.current !== source) {
                    notice(
                      '操作期间画面有新修改，操作前的副本已收藏；当前修改仍保留，请重新另存或导出。',
                    )
                    return
                  }
                  saveDraft(copy, latest)
                  draftBase.current = copy
                  currentProject.current = copy
                  setSaveConflict(false)
                  history.reset(copy)
                  notice('两份作品都已保留，可在「我的作品」查看。')
                } catch (e) {
                  notice(e instanceof Error ? e.message : '保存失败，请导出本页备份。')
                }
              }}
            >
              本页另存为副本
            </button>
            <button className="text-button" onClick={() => void doExport('json')}>
              导出本页备份
            </button>
          </div>
        )}
        {page === 'studio' ? (
          <>
            <section className="page-intro">
              <div>
                <div className="eyebrow">
                  <span /> MADE OF LITTLE MOMENTS
                </div>
                <h1>
                  让灵感，一颗颗成真<span>。</span>
                </h1>
                <p>从一张图片到一份手作，把喜欢的日常拼成小小美好。</p>
              </div>
              <div className="intro-actions">
                <button
                  className="button secondary"
                  aria-label="新建空白图纸"
                  onClick={() => setDialog('new')}
                >
                  <Plus size={17} />
                  新建空白图纸
                </button>
                <button className="button primary" onClick={() => setDialog('export')}>
                  <ArrowDownToLine size={17} />
                  导出图纸
                  <ChevronDown size={14} />
                </button>
              </div>
            </section>
            <div className="mobile-tabs">
              {[
                ['source', '素材与设置'],
                ['canvas', '创作画布'],
                ['palette', '配色与用量'],
              ].map(([id, name]) => (
                <button
                  key={id}
                  onClick={() => setMobileTab(id)}
                  className={mobileTab === id ? 'active' : ''}
                >
                  {name}
                </button>
              ))}
            </div>
            <div className={`workspace mobile-${mobileTab}`}>
              <SourcePanel
                palettes={PALETTES}
                paletteId={paletteId}
                onPalette={(id) => {
                  cancelConversion()
                  setPaletteId(id)
                }}
                options={options}
                currentSize={{ width: project.width, height: project.height }}
                onResize={() => {
                  cancelConversion()
                  changePattern(resizePattern(project, options.width, options.height))
                  setZoom(1)
                  notice('已按最近邻调整当前图纸尺寸，可撤销恢复。')
                }}
                onOptions={(next) => {
                  cancelConversion()
                  setOptions(next)
                }}
                availableCount={candidates.length}
                onAvailableColors={() => setDialog('available')}
                image={source?.url || null}
                imageName={source?.name || ''}
                imageSize={source?.dimensions}
                onFile={onFile}
                onConvert={() => convert()}
                busy={busy}
                onNew={() => setDialog('new')}
                onImport={() => fileInput.current?.click()}
                templates={TEMPLATES}
                onTemplate={useTemplate}
                onGallery={() => showPage('gallery')}
                onText={() => setDialog('text')}
                onCrop={() => setDialog('crop')}
                onRemap={() => {
                  cancelConversion()
                  const pattern = remapPalette(project, candidates, options.maxColors)
                  history.update((p) => ({
                    ...p,
                    ...pattern,
                    palette: palette.colors,
                    paletteId: palette.id,
                    completed: [],
                    updatedAt: projectModifiedAt(p),
                  }))
                  notice('图纸已使用可用豆色匹配到 ' + palette.name + '，可撤销恢复。')
                }}
              />
              <section
                className={`editor panel ${crafting ? 'crafting' : ''}`}
                aria-label="创作画布"
              >
                <div className="editor-heading">
                  <div className="project-name">
                    <span className="step-badge violet">02</span>
                    <input
                      aria-label="作品名称"
                      maxLength={120}
                      value={project.name}
                      onChange={(e) =>
                        history.update((p) => ({
                          ...p,
                          name: e.target.value.replace(/[\u0000-\u001f\u007f]/g, ' '),
                          updatedAt: projectModifiedAt(p),
                        }))
                      }
                      onBlur={() => {
                        if (!project.name.trim())
                          history.update((p) => ({ ...p, name: '未命名作品' }))
                      }}
                    />
                    <Pencil size={12} />
                  </div>
                  <button className="save-button" aria-label="保存作品" onClick={save}>
                    <Save size={15} />
                    <span>保存作品</span>
                  </button>
                </div>
                <div className="editor-toolbar">
                  <div className="tool-group">
                    {tools.map((t) => (
                      <button
                        key={t.id}
                        aria-label={t.name}
                        title={`${t.name} (${t.key})`}
                        aria-pressed={tool === t.id}
                        className={`tool-button ${tool === t.id ? 'active' : ''}`}
                        disabled={crafting}
                        onClick={() => setTool(t.id)}
                      >
                        <t.icon size={17} />
                      </button>
                    ))}
                  </div>
                  <span className="toolbar-divider" />
                  <div className="tool-group">
                    <button
                      className="tool-button"
                      aria-label="撤销"
                      title="撤销 Ctrl+Z"
                      disabled={!history.canUndo}
                      onClick={history.undo}
                    >
                      <Undo2 size={17} />
                    </button>
                    <button
                      className="tool-button"
                      aria-label="重做"
                      title="重做 Ctrl+Shift+Z"
                      disabled={!history.canRedo}
                      onClick={history.redo}
                    >
                      <Redo2 size={17} />
                    </button>
                  </div>
                  <div className="toolbar-spacer" />
                  <button
                    className={`tool-button ${grid ? 'active' : ''}`}
                    aria-pressed={grid}
                    aria-label="显示网格"
                    title="网格 (G)"
                    onClick={() => setGrid(!grid)}
                  >
                    <Grid2X2 size={17} />
                  </button>
                  <button
                    className={`tool-button ${boards ? 'active' : ''}`}
                    aria-pressed={boards}
                    aria-label="显示底板分割线"
                    title="29格底板分割线"
                    onClick={() => setBoards(!boards)}
                  >
                    <ScanLine size={17} />
                  </button>
                </div>
                <div className="editor-subtoolbar">
                  <div className="active-color">
                    <span style={{ background: activeColor.hex }} />
                    {activeColor.id}
                    <small>
                      {crafting ? '点击豆子标记完成' : tools.find((t) => t.id === tool)?.name}
                    </small>
                  </div>
                  <div className="view-switch segmented">
                    {(
                      [
                        { id: 'beads', name: '拼豆' },
                        { id: 'pixels', name: '像素' },
                        { id: 'symbols', name: '工图编号' },
                      ] as const
                    ).map((m) => (
                      <button
                        key={m.id}
                        className={mode === m.id ? 'active' : ''}
                        onClick={() => setMode(m.id)}
                      >
                        {m.name}
                      </button>
                    ))}
                  </div>
                </div>
                {mode === 'symbols' && (
                  <p className="symbol-help">
                    格内数字对应配色清单的「图例」，与导出工图一致；完整色号见清单。
                  </p>
                )}
                {!crafting && tool === 'select' && (
                  <SelectionTools
                    editor={selectionEditor}
                    width={project.width}
                    height={project.height}
                    onPasteStart={startSelectionPaste}
                  />
                )}
                {crafting && (
                  <div className="craft-banner">
                    <FocusIcon />
                    拼制模式 <span>点击格子打卡，或在右侧按颜色完成</span>
                  </div>
                )}
                <BeadCanvas
                  key={project.id}
                  project={project}
                  tool={tool}
                  color={activeColor.id}
                  mode={mode}
                  grid={grid}
                  boards={boards}
                  zoom={zoom}
                  onZoom={setZoom}
                  navigationTarget={navigationTarget}
                  selection={selectionEditor.selection}
                  onSelectionChange={selectionEditor.setSelection}
                  pastePreview={
                    selectionEditor.preview?.ok ? selectionEditor.preview.pattern : null
                  }
                  pasteOrigin={selectionEditor.origin}
                  pasteSize={selectionEditor.pasting ? selectionEditor.clipboard : null}
                  onPastePosition={selectionEditor.position}
                  onPasteCommit={selectionEditor.commit}
                  brush={brush}
                  mirror={mirror}
                  crafting={crafting}
                  focusColor={focusColor}
                  onChange={changePattern}
                  onPick={(id) => {
                    setColor(id)
                    setTool('pencil')
                  }}
                  onComplete={completeCells}
                  onHover={(x, y) => setHover([x, y])}
                />
                <div className="canvas-bottom">
                  <div className="canvas-meta">
                    <span className="status-dot" />
                    {project.width} × {project.height}
                    <span>·</span>
                    {saved}
                  </div>
                  <div className="zoom-controls">
                    <button
                      className="icon-button"
                      aria-label="缩小"
                      disabled={zoom <= 0.5}
                      onClick={() => setZoom((z) => Math.max(0.5, z - 0.25))}
                    >
                      <ZoomOut size={16} />
                    </button>
                    <span>{Math.round(zoom * 100)}%</span>
                    <button
                      className="icon-button"
                      aria-label="放大"
                      disabled={zoom >= 16}
                      onClick={() => setZoom((z) => Math.min(16, z + 0.25))}
                    >
                      <ZoomIn size={16} />
                    </button>
                    <button
                      className="icon-button"
                      aria-label="适应画布"
                      onClick={() => setZoom(1)}
                    >
                      <Maximize size={16} />
                    </button>
                  </div>
                </div>
                <div className="editor-options">
                  <div>
                    <label className="brush-select">
                      笔触
                      <select
                        aria-label="笔触大小"
                        disabled={crafting}
                        value={brush}
                        onChange={(e) => setBrush(+e.target.value)}
                      >
                        {[1, 2, 3, 5].map((n) => (
                          <option key={n} value={n}>
                            {n} 格
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      className={`text-icon-button ${mirror ? 'active' : ''}`}
                      disabled={crafting}
                      onClick={() => setMirror(!mirror)}
                      aria-pressed={mirror}
                    >
                      <FlipHorizontal2 size={15} />
                      对称绘制
                    </button>
                    <button
                      className="icon-button"
                      aria-label="顺时针旋转"
                      disabled={crafting}
                      onClick={() => changePattern(transformPattern(project, 'rotate'))}
                    >
                      <RotateCw size={16} />
                    </button>
                    <button
                      className="icon-button"
                      aria-label="水平翻转"
                      disabled={crafting}
                      onClick={() => changePattern(transformPattern(project, 'flipH'))}
                    >
                      <FlipHorizontal2 size={16} />
                    </button>
                    <button
                      className="icon-button"
                      aria-label="垂直翻转"
                      disabled={crafting}
                      onClick={() => changePattern(transformPattern(project, 'flipV'))}
                    >
                      <FlipVertical2 size={16} />
                    </button>
                  </div>
                  <button
                    className="text-icon-button clean-button"
                    disabled={crafting}
                    onClick={() => setDialog('clean')}
                    title="移除没有相邻同色豆子的单颗杂点"
                  >
                    <Sparkles size={14} />
                    清理杂点
                  </button>
                  <span className="coordinates">
                    X {hover[0] + 1} · Y {hover[1] + 1}
                  </span>
                </div>
                <div className="project-summary">
                  <div>
                    <span className="summary-icon">
                      <Layers size={18} />
                    </span>
                    <div>
                      <strong>
                        {((project.width * project.beadSize) / 10).toFixed(1)} ×{' '}
                        {((project.height * project.beadSize) / 10).toFixed(1)} cm
                      </strong>
                      <span>
                        <label>
                          豆子直径{' '}
                          <select
                            aria-label="豆子直径"
                            value={project.beadSize}
                            onChange={(e) =>
                              history.update((p) => ({ ...p, beadSize: +e.target.value }))
                            }
                          >
                            <option value={2.6}>2.6 mm</option>
                            <option value={5}>5 mm</option>
                          </select>
                        </label>{' '}
                        · {Math.ceil(project.width / 29) * Math.ceil(project.height / 29)} 块底板
                      </span>
                    </div>
                  </div>
                  <button
                    className={`button ${crafting ? 'secondary' : 'soft-green'}`}
                    onClick={() => {
                      setCrafting(!crafting)
                      setFocusColor(null)
                      if (!crafting) setMode('symbols')
                    }}
                  >
                    {crafting ? <Pencil size={15} /> : <Play size={15} />}
                    {crafting ? '返回编辑' : '开始拼豆'}
                    <ArrowRight size={15} />
                  </button>
                </div>
              </section>
              <PalettePanel
                onMaterials={() => setDialog('materials')}
                navigator={
                  <CraftNavigator
                    project={project}
                    focusColor={focusColor}
                    onLocate={(index) => {
                      setMobileTab('canvas')
                      setZoom((z) => Math.max(z, 8))
                      setNavigationTarget((previous) => ({
                        index,
                        token: (previous?.token ?? 0) + 1,
                        focus: true,
                      }))
                      setHover([index % project.width, Math.floor(index / project.width)])
                    }}
                    onMark={(indices) =>
                      history.update((previous) => ({
                        ...previous,
                        completed: [
                          ...new Set([
                            ...previous.completed,
                            ...indices.filter(
                              (i) =>
                                previous.cells[i] &&
                                (!focusColor || previous.cells[i] === focusColor),
                            ),
                          ]),
                        ],
                        updatedAt: projectModifiedAt(previous),
                      }))
                    }
                  />
                }
                project={project}
                counts={counts}
                selected={activeColor.id}
                onSelect={setColor}
                crafting={crafting}
                focusColor={focusColor}
                onFocus={setFocusColor}
                onMarkColor={markColor}
                onResetProgress={() => history.update((p) => ({ ...p, completed: [] }))}
                onReplace={(id) => {
                  setReplaceFrom(id)
                  setReplaceTo(
                    activeColor.id === id
                      ? project.palette.find((c) => c.id !== id)?.id || id
                      : activeColor.id,
                  )
                  setDialog('replace')
                }}
                onCustomColor={() => setDialog('color')}
              />
            </div>
            <div className="workspace-footnote">
              <span>
                <ShieldCheck size={14} />
                无需登录 · 图片不上传 · 作品只在本机保存
              </span>
              <button onClick={() => setDialog('help')}>
                <Keyboard size={14} />
                快捷键，让创作更顺手
                <ArrowRight size={13} />
              </button>
            </div>
          </>
        ) : page === 'gallery' ? (
          <section className="content-page">
            <div className="eyebrow">A LITTLE INSPIRATION</div>
            <h1>
              灵感，随手可得<span>。</span>
            </h1>
            <p className="page-description">从一份原创小图纸开始，给平凡日常加一点可爱。</p>
            <div className="gallery-controls">
              <div className="filter-chips">
                {['全部', ...new Set(TEMPLATES.map((t) => t.category))].map((c) => (
                  <button
                    key={c}
                    className={filter === c ? 'active' : ''}
                    onClick={() => setFilter(c)}
                  >
                    {c}
                  </button>
                ))}
              </div>
              <div className="search-field">
                <Search size={16} />
                <input
                  placeholder="寻找一份灵感…"
                  aria-label="搜索模板"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
            </div>
            <div className="template-grid">
              {TEMPLATES.filter(
                (t) =>
                  (filter === '全部' || filter === t.category) &&
                  `${t.name}${t.description}`.includes(search),
              ).map((t) => (
                <button className="template-card" key={t.id} onClick={() => useTemplate(t)}>
                  <div className="template-art" style={{ background: t.background }}>
                    <span className="template-tag">{t.category}</span>
                    <PatternPreview pattern={t.pattern} label={t.name} />
                    <span className="template-start">
                      开始创作 <ArrowRight size={16} />
                    </span>
                  </div>
                  <div className="template-info">
                    <h2>{t.name}</h2>
                    <p>{t.description}</p>
                    <div>
                      <span>
                        {t.pattern.width} × {t.pattern.height} 格
                      </span>
                      <span>
                        {countColors(t.pattern).length} 色 ·{' '}
                        {t.pattern.cells.filter(Boolean).length} 颗
                      </span>
                    </div>
                  </div>
                </button>
              ))}
            </div>
            {!TEMPLATES.some(
              (t) =>
                (filter === '全部' || filter === t.category) &&
                `${t.name}${t.description}`.includes(search),
            ) && (
              <div className="empty-state">
                <Search />
                <h2>还没有找到这份灵感</h2>
                <p>换个关键词或看看全部模板吧。</p>
              </div>
            )}
            <div className="gallery-note">
              <Heart size={16} />
              全部为原创像素模板，可自由改色、再创作与导出。
            </div>
          </section>
        ) : page === 'library' ? (
          <section className="content-page">
            <div className="eyebrow">YOUR LITTLE COLLECTION</div>
            <div className="page-title-row">
              <div>
                <h1>
                  我的作品<span>。</span>
                </h1>
                <p className="page-description">
                  每一颗灵感，都值得好好收藏。作品保存在当前浏览器。
                </p>
              </div>
              <div className="library-header-actions">
                <button className="button secondary" onClick={() => setDialog('recycle')}>
                  <Trash2 size={17} />
                  回收站
                </button>
                <button className="button secondary" onClick={() => setDialog('backup')}>
                  <Download size={17} />
                  作品库备份
                </button>
                <button className="button primary" onClick={() => fileInput.current?.click()}>
                  <FolderOpen size={17} />
                  导入项目
                </button>
              </div>
            </div>
            {library.length ? (
              <div className="template-grid library-grid">
                {library.map((p) => (
                  <article className="template-card" key={p.id}>
                    <button
                      className="template-art"
                      onClick={() => {
                        void beginProject(p, p)
                      }}
                    >
                      <PatternPreview pattern={p} label={p.name} />
                      <span className="template-start">
                        继续创作 <ArrowRight size={16} />
                      </span>
                    </button>
                    <div className="template-info">
                      <h2>{p.name}</h2>
                      <p>
                        {p.width} × {p.height} 格 · {p.cells.filter(Boolean).length} 颗 ·{' '}
                        {new Date(p.updatedAt).toLocaleDateString('zh-CN')}
                      </p>
                      <div className="library-actions">
                        <button
                          onClick={() => {
                            void beginProject(p, p)
                          }}
                        >
                          <Pencil size={14} />
                          打开
                        </button>
                        <button
                          aria-label={`复制${p.name}`}
                          onClick={async () => {
                            try {
                              await saveProject(copyProject(p, `${p.name.slice(0, 110)} 副本`))
                              setLibrary(listProjects())
                              notice('副本已创建。')
                            } catch (e) {
                              notice(String(e))
                            }
                          }}
                        >
                          <Copy size={14} />
                          复制
                        </button>
                        <button
                          aria-label={`删除${p.name}`}
                          onClick={async () => {
                            try {
                              await deleteProject(p.id, p)
                              galleryBase.current.delete(p.id)
                              setLibrary(listProjects())
                              notice('已移入回收站，可随时恢复；当前画布存稿仍保留。')
                            } catch (e) {
                              notice(String(e))
                            }
                          }}
                        >
                          <Trash2 size={14} />
                        </button>
                      </div>
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <div className="empty-state">
                <span>
                  <FolderOpen size={36} />
                </span>
                <h2>你的作品集，等第一颗灵感</h2>
                <p>
                  在工作台点击「保存作品」，就能在这里找到它。
                  <br />
                  也可以导入之前下载的项目文件。
                </p>
                <button className="button primary" onClick={() => showPage('studio')}>
                  开始我的创作
                  <ArrowRight size={16} />
                </button>
              </div>
            )}
            <div className="info-banner">
              <ShieldCheck size={18} />
              <p>
                清除浏览器数据会删除本地作品。重要作品请导出「项目文件」备份；换设备时导入即可接着创作。
              </p>
            </div>
          </section>
        ) : (
          <Guide onStart={() => showPage('studio')} />
        )}
      </main>
      <footer className="site-footer">
        <span className="footer-brand">
          Pixel Beads <i>拼豆工坊</i>
        </span>
        <span>
          小小豆子，大大灵感。
          <Heart size={12} />
        </span>
        <button onClick={() => showPage('guide')}>使用与数据说明</button>
      </footer>
      <div className="attribution">
        MARD 社区色卡数据：
        <a href={MARD_ATTRIBUTION.authorUrl} target="_blank" rel="noreferrer">
          MakeBead
        </a>{' '}
        ·{' '}
        <a href={MARD_ATTRIBUTION.licenseUrl} target="_blank" rel="noreferrer">
          CC BY 4.0
        </a>{' '}
        · 屏幕色仅供参考，请以实物色卡为准。
      </div>
      {dialog === 'backup' && (
        <LibraryBackup
          current={project}
          onClose={() => setDialog(null)}
          onImported={(projects) => {
            setLibrary(projects)
            setDialog(null)
            notice('备份已作为新副本加入「我的作品」，当前图纸仍保留。')
          }}
        />
      )}
      {dialog === 'materials' && (
        <MaterialsPlanner project={project} onClose={() => setDialog(null)} />
      )}
      {dialog === 'recycle' && (
        <RecycleBin
          library={library}
          onClose={() => setDialog(null)}
          onChanged={(projects) => {
            setLibrary(projects)
          }}
        />
      )}
      {dialog === 'text' && (
        <TextCreator
          palette={palette.colors}
          onClose={() => setDialog(null)}
          onCreate={async (pattern, name) => {
            try {
              if (await beginProject(createProject(pattern, name, palette.id)))
                notice('文字图纸已创建，可以继续逐格修整。')
            } catch (e) {
              notice(e instanceof Error ? e.message : '无法创建文字图纸，请重试。')
            }
          }}
        />
      )}
      {dialog === 'image-size' && source && (
        <Modal
          title="图片与画板比例不一致"
          subtitle={`图片 ${source.dimensions.width} × ${source.dimensions.height} 像素 · 画板 ${options.width} × ${options.height} 格`}
          onClose={() => setDialog(null)}
        >
          <p className="form-note">继续生成会将整张图片拉伸到所选画板，主体可能变宽或变窄。</p>
          <div className="image-size-confirm-actions">
            {assessImageSize(source.dimensions, options).cannotMatchRatio ? (
              <p className="form-note">图片比例超出 8–128 格画板可保持的范围，建议先裁切主体。</p>
            ) : (
              <button
                className="button primary full-width"
                onClick={() => {
                  setOptions((o) => ({ ...o, ...recommendImageSize(source.dimensions, o.width) }))
                  setDialog(null)
                }}
              >
                使用推荐尺寸 {recommendImageSize(source.dimensions, options.width).width} ×{' '}
                {recommendImageSize(source.dimensions, options.width).height} 格
              </button>
            )}
            <button className="button secondary full-width" onClick={() => setDialog('crop')}>
              先裁切图片
            </button>
            <button className="text-button" onClick={() => convert(true)}>
              仍按此尺寸生成
            </button>
          </div>
        </Modal>
      )}
      {dialog === 'crop' && source && (
        <CropImage
          url={source.url}
          onClose={() => setDialog(null)}
          onApply={(rect) => {
            imageRequest.current++
            cancelConversion()
            const cropped = cropImageData(source.data, rect)
            const data = new ImageData(
              new Uint8ClampedArray(cropped.data),
              cropped.width,
              cropped.height,
            )
            const canvas = document.createElement('canvas')
            canvas.width = data.width
            canvas.height = data.height
            canvas.getContext('2d')!.putImageData(data, 0, 0)
            const dimensions = { width: data.width, height: data.height }
            setSource({ ...source, data, url: canvas.toDataURL('image/png'), dimensions })
            setOptions((o) => ({
              ...o,
              ...recommendImageSize(dimensions, o.width),
            }))
            setDialog(null)
            notice('裁切完成，点击生成即可转换新选区。')
          }}
        />
      )}
      {dialog === 'clean' && (
        <Modal
          title="让图纸更干净一点"
          subtitle="移除上下左右都没有同色邻居的单颗豆子。"
          onClose={() => setDialog(null)}
        >
          <p className="cleanup-note">
            本次会移除{' '}
            <strong>
              {project.cells.filter(Boolean).length -
                removeIsolatedCells(project).cells.filter(Boolean).length}
            </strong>{' '}
            颗孤立豆子。眼睛、星星等小细节也可能被选中，应用后可立即撤销。
          </p>
          <div className="text-preview">
            <PatternPreview pattern={removeIsolatedCells(project)} label="清理杂点后的图纸预览" />
          </div>
          <button
            className="button primary full-width"
            onClick={() => {
              changePattern(removeIsolatedCells(project))
              setDialog(null)
              notice('杂点已清理，可使用撤销恢复。')
            }}
          >
            应用清理
          </button>
        </Modal>
      )}
      <input
        className="sr-only"
        ref={fileInput}
        type="file"
        accept=".json,application/json"
        aria-label="导入项目文件"
        onChange={(e) => {
          const f = e.target.files?.[0]
          if (f) void importProject(f)
          e.target.value = ''
        }}
      />
      {toast && (
        <div className="toast" role="status">
          <span>{toast}</span>
          <button aria-label="关闭提示" onClick={() => setToast('')}>
            <X size={16} />
          </button>
        </div>
      )}
      {busy && (
        <Modal title="正在把灵感变成图纸" onClose={cancelConversion}>
          <div className="conversion-progress" role="status">
            <LoaderCircle className="spin" size={28} />
            <p>颜色匹配在你的设备上完成，请稍等片刻。</p>
          </div>
          <button className="button secondary full-width" onClick={cancelConversion}>
            取消转换
          </button>
        </Modal>
      )}
      {dialog === 'available' && (
        <AvailableColors
          key={palette.id}
          palette={palette}
          selected={candidates}
          onClose={() => setDialog(null)}
          onApply={(ids) => {
            cancelConversion()
            const next = { ...availability, [palette.id]: ids }
            setAvailability(next)
            setDialog(null)
            try {
              saveAvailability(next)
              notice('可用豆色已更新，将用于下一次生成或整图重匹配。')
            } catch (e) {
              notice(e instanceof Error ? e.message : '偏好保存失败。')
            }
          }}
        />
      )}
      {dialog === 'new' && (
        <Modal
          title="一张空白，无限可能"
          subtitle="选个合适的大小，开始自己的像素创作。"
          onClose={() => setDialog(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              beginProject(
                createProject(
                  {
                    width: newSize,
                    height: newSize,
                    cells: Array(newSize * newSize).fill(null),
                    palette: palette.colors,
                  },
                  newName || '我的新作品',
                  palette.id,
                ),
              )
            }}
          >
            <label className="form-label">
              作品名称
              <input maxLength={120} value={newName} onChange={(e) => setNewName(e.target.value)} />
            </label>
            <label className="form-label">
              正方形画布尺寸
              <select value={newSize} onChange={(e) => setNewSize(+e.target.value)}>
                {[16, 24, 29, 32, 48, 58, 64, 96, 128].map((n) => (
                  <option value={n} key={n}>
                    {n} × {n} 格{n === 29 ? ' · 单块标准底板' : n === 58 ? ' · 四块标准底板' : ''}
                  </option>
                ))}
              </select>
            </label>
            <p className="form-note">当前作品会自动收藏，随时可在「我的作品」继续。</p>
            <button className="button primary full-width" type="submit">
              <Plus size={17} />
              创建图纸
            </button>
          </form>
        </Modal>
      )}
      {dialog === 'export' && (
        <Modal
          title="让作品走出屏幕"
          subtitle={`${project.name || '未命名作品'} · ${project.width} × ${project.height} 格 · ${total} 颗豆子`}
          onClose={() => setDialog(null)}
        >
          <div className="export-preferences">
            <label className="check-line">
              <input
                type="checkbox"
                checked={exportCompleted}
                onChange={(e) => setExportCompleted(e.target.checked)}
              />
              <span>工图与打印显示已完成标记</span>
            </label>
            {focusColor && (
              <label className="check-line">
                <input
                  type="checkbox"
                  checked={exportFocus}
                  onChange={(e) => setExportFocus(e.target.checked)}
                />
                <span>突出当前聚焦色 {focusColor}</span>
              </label>
            )}
            <p className="form-note">
              工图保留全部格子，使用短编号对应完整色号图例。空白格不放豆。
            </p>
          </div>
          <div className="export-options">
            {[
              {
                id: 'chart-png',
                icon: Grid2X2,
                title: '坐标工图 PNG',
                text: '四边坐标、短编号、用量图例与底板统计，保存到相册照着拼',
              },
              {
                id: 'chart-svg',
                icon: ScanLine,
                title: '坐标工图 SVG',
                text: '完整矢量工图，放大查格子和剩余用量',
              },
              {
                id: 'png',
                icon: Image,
                title: '高清 PNG 图片',
                text: '保留拼豆 / 像素样式；工图编号模式自动附上坐标和图例',
              },
              {
                id: 'print',
                icon: Printer,
                title: '打印图纸 / PDF',
                text: '按 29 × 29 底板分页，含坐标、色号与材料清单',
              },
              {
                id: 'svg',
                icon: Layers,
                title: 'SVG 矢量图纸',
                text: '无限放大依然清晰，方便设计软件继续编辑',
              },
              {
                id: 'csv',
                icon: FileSpreadsheet,
                title: '材料清单 CSV',
                text: '每种颜色的用量，方便核对与采购',
              },
              {
                id: 'json',
                icon: FileJson,
                title: '项目文件 JSON',
                text: '完整保存颜色、图纸和拼制进度，换设备继续',
              },
            ].map((e) => (
              <button key={e.id} onClick={() => void doExport(e.id)}>
                <span className="export-icon">
                  <e.icon size={22} />
                </span>
                <span>
                  <strong>{e.title}</strong>
                  <small>{e.text}</small>
                </span>
                <Download size={17} />
              </button>
            ))}
          </div>
          <p className="form-note">所有导出都在浏览器完成，文件不会上传到任何服务器。</p>
        </Modal>
      )}
      {dialog === 'help' && (
        <Modal
          title="顺手的小快捷键"
          subtitle="鼠标、触控或键盘，都能把创作变简单。"
          onClose={() => setDialog(null)}
        >
          <div className="shortcut-grid">
            {tools.map((t) => (
              <div key={t.id}>
                <span>
                  <t.icon size={16} />
                  {t.name}
                </span>
                <kbd>{t.key}</kbd>
              </div>
            ))}
            {[
              ['显示网格', 'G'],
              ['撤销', 'Ctrl / ⌘ Z'],
              ['重做', 'Ctrl / ⌘ ⇧ Z'],
              ['保存作品', 'Ctrl / ⌘ S'],
              ['复制 / 剪切选区', 'Ctrl / ⌘ C / X'],
              ['预览粘贴', 'Ctrl / ⌘ V'],
              ['扩展选区', 'Shift + 方向键'],
              ['确认 / 取消粘贴', 'Enter / Esc'],
              ['缩放画布', '＋ / −'],
              ['适应画布', '0'],
            ].map(([name, key]) => (
              <div key={name}>
                <span>{name}</span>
                <kbd>{key}</kbd>
              </div>
            ))}
          </div>
          <div className="info-banner">
            <Keyboard size={20} />
            <p>
              聚焦画布后，用方向键选择格子，空格或回车绘制。拼制模式下空格标记完成。快捷键在输入框内不会触发。
            </p>
          </div>
        </Modal>
      )}
      {dialog === 'replace' && (
        <Modal
          title="为作品换一种心情"
          subtitle={`把全部 ${replaceFrom} 色豆子替换为另一种颜色，可撤销。`}
          onClose={() => setDialog(null)}
        >
          <label className="form-label">
            替换为
            <select value={replaceTo} onChange={(e) => setReplaceTo(e.target.value)}>
              {project.palette
                .filter((c) => c.id !== replaceFrom)
                .map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.id} · {c.name} · {c.hex}
                  </option>
                ))}
            </select>
          </label>
          <div className="color-replacement-preview">
            <span style={{ background: project.palette.find((c) => c.id === replaceFrom)?.hex }} />
            <ArrowRight />
            <span style={{ background: project.palette.find((c) => c.id === replaceTo)?.hex }} />
          </div>
          <button
            className="button primary full-width"
            disabled={!replaceTo || replaceTo === replaceFrom}
            onClick={() => {
              changePattern(replaceColor(project, replaceFrom, replaceTo))
              setDialog(null)
              notice('颜色已替换，可使用撤销恢复。')
            }}
          >
            替换全部同色豆子
          </button>
        </Modal>
      )}
      {dialog === 'color' && (
        <Modal
          title="加入你的专属颜色"
          subtitle="输入实物色号作为名称，方便拼制时对照。"
          onClose={() => setDialog(null)}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault()
              if (project.palette.length >= 256) {
                notice('一份图纸最多使用 256 种颜色。')
                return
              }
              const id = `C${Date.now().toString(36).toUpperCase()}`
              history.update((p) => ({
                ...p,
                palette: [
                  ...p.palette,
                  { id, name: safeDisplayName(customName, '自定义颜色', 80), hex: customHex },
                ],
                updatedAt: projectModifiedAt(p),
              }))
              setColor(id)
              setDialog(null)
            }}
          >
            <label className="form-label">
              颜色名称
              <input
                value={customName}
                maxLength={80}
                onChange={(e) => setCustomName(e.target.value)}
              />
            </label>
            <label className="form-label">
              屏幕参考色
              <input
                className="color-input"
                type="color"
                value={customHex}
                onChange={(e) => setCustomHex(e.target.value)}
              />
              <span>{customHex.toUpperCase()}</span>
            </label>
            <button className="button primary full-width" type="submit">
              添加到图纸色卡
            </button>
          </form>
        </Modal>
      )}
    </div>
  )
}

function FocusIcon() {
  return <MousePointer2 size={14} />
}
function Guide({ onStart }: { onStart: () => void }) {
  return (
    <section className="content-page guide-page">
      <div className="eyebrow">SLOW DOWN & MAKE SOMETHING</div>
      <h1>
        第一份拼豆，从这里开始<span>。</span>
      </h1>
      <p className="page-description">不用会画画，也能把喜欢的事物变成触手可及的小作品。</p>
      <div className="guide-steps">
        {[
          {
            icon: Image,
            title: '选一份喜欢',
            text: '上传并裁切照片、选择原创模板，或输入一段文字。主体清晰、背景简洁，通常更容易获得理想效果。',
          },
          {
            icon: Grid2X2,
            title: '化成小格子',
            text: '先从 32 × 32 格、8–16 色开始。在「可用豆色」勾选已有颜色，生成和整图换色都只使用这些豆色。',
          },
          {
            icon: Pencil,
            title: '添一点创意',
            text: '用画笔修整轮廓、填充大色块，框选并复制重复图案，或替换颜色、清理杂点。对称绘制适合爱心、徽章和小动物。',
          },
          {
            icon: CheckCheck,
            title: '一颗颗完成',
            text: '开启拼制模式，选底板、定位下一颗或整行完成。导出带坐标的工图照着拼，再用 JSON 保存可编辑备份。',
          },
        ].map((s, i) => (
          <article key={s.title}>
            <span className="guide-number">0{i + 1}</span>
            <s.icon size={28} />
            <h2>{s.title}</h2>
            <p>{s.text}</p>
          </article>
        ))}
      </div>
      <div className="guide-columns">
        <div>
          <h2>一些让成品更好的小建议</h2>
          <details open>
            <summary>尺寸和底板怎么选？</summary>
            <p>
              图纸每一格对应一颗豆子。使用 5 mm 豆子时，32 格约为 16 cm；使用 2.6 mm 豆子约为 8.3
              cm。标准方形底板按 29 × 29 格估算，具体请以你的底板为准。
            </p>
          </details>
          <details>
            <summary>为什么屏幕颜色和实物不完全相同？</summary>
            <p>
              显示器、相机光照和不同品牌批次都会影响颜色。Studio
              色卡是原创屏幕参考色，不是品牌色号。MARD 221
              保留社区数据中的实物色号，但并非官方校准数据。可用「将当前图纸匹配到此色卡」统一换色；备豆仍请核对实物色卡，也可以添加自定义颜色。
            </p>
          </details>
          <details>
            <summary>怎样去掉图片背景？</summary>
            <p>
              在「图像优化」中打开「去除边缘背景」。它从图片边缘寻找相近颜色，适合纯色背景；通过背景容差调整范围。复杂背景可以转换后用橡皮手动清理。这不是需要上传照片的
              AI 抠图服务。
            </p>
          </details>
          <details>
            <summary>PNG、SVG、PDF 和项目文件有什么不同？</summary>
            <p>
              普通 PNG 适合分享，普通 SVG 可用于后续设计。坐标工图 PNG / SVG
              带四边坐标、短编号图例和用量， 适合照着拼；格内编号对应图例中的完整色号。打印可另存为
              PDF，按底板分页。 JSON 包含全部编辑数据和拼制进度，可导入继续创作。
            </p>
          </details>
          <details>
            <summary>怎样复制一部分图案？</summary>
            <p>
              选择「矩形选区」拖动框选，或聚焦画布后按 Shift +
              方向键。复制后可在本页其它作品中粘贴，点击画布或输入行列调整位置，确认后才写入。
              默认跳过透明格，可勾选「透明格覆盖目标」擦除原内容。超出边缘的部分会裁去；剪切、删除和确认粘贴均可撤销。
              剪贴板只在当前页面保留，刷新后清空。
            </p>
          </details>
          <details>
            <summary>还缺多少豆？怎样迁移库存？</summary>
            <p>
              在「配色与用量」打开「库存与缺豆清单」，填写盒内可用豆数。留空表示未盘点，0
              表示确认没有。
              可按整幅图纸或未完成部分计算，并设置份数和损耗；多份“未完成部分”表示重复当前待拼区域。
              库存不含底板上的豆，导出和进度打卡都不扣库存。不同豆径分别保存，自定义颜色只属于当前作品；新副本不会自动关联其旧库存。
              库存需要在此窗口单独导出备份，导入时选择保留本地数量或使用备份数量，数量不相加。
            </p>
          </details>
          <details>
            <summary>误删作品能找回来吗？</summary>
            <p>
              在「我的作品 → 回收站」恢复或单独导出。回收站最多 20
              件，不自动过期；满后须先恢复或明确永久删除，才能继续移除作品。
              全部作品备份会包含回收作品，导入后作为普通新副本。清除网站数据也会清除回收站，请先下载备份。
            </p>
          </details>
          <details>
            <summary>怎样一次备份所有作品？</summary>
            <p>
              在「我的作品」打开「作品库备份」，导出全部收藏、回收作品、浏览器存稿和当前画面的不同版本。
              换设备后在同一入口选择文件，核对清单后作为新副本导入。备份包含图纸、色卡、豆径和进度；原图、撤销历史、偏好和库存不在其中。
              升级后旧版数据会保留，旧页面的新改动可在这里展开「旧版作品」单独导出恢复，不会自动合入新版作品库。
            </p>
          </details>
          <details>
            <summary>能在手机上用吗？</summary>
            <p>
              可以。手机端通过「素材与设置 / 创作画布 /
              配色与用量」切换区域。一指绘制、双指缩放和平移，最高可放大至 1600%。
              跟拼定位会自动切回画布；复杂精修建议使用更大的屏幕。
            </p>
          </details>
        </div>
        <div className="privacy-card">
          <ShieldCheck size={30} />
          <h2>你的灵感，属于你自己</h2>
          <p>图片处理、配色、保存和导出全部在浏览器完成。没有账号，没有后端，也没有照片上传。</p>
          <ul>
            <li>自动存稿保存在当前浏览器。</li>
            <li>「保存作品」可收藏多个项目。</li>
            <li>清理浏览器数据前，请在「我的作品」导出作品库备份。</li>
            <li>首次打开完成缓存后，可以离线继续使用。</li>
            <li>图片支持 PNG、JPG、WebP、GIF 静态画面，最大 20 MB。</li>
          </ul>
          <button className="button primary" onClick={onStart}>
            <Sparkles size={17} />
            开始我的第一份创作
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
      <button className="text-button back-link" onClick={onStart}>
        <ArrowLeft size={16} />
        回到工作台
      </button>
    </section>
  )
}
