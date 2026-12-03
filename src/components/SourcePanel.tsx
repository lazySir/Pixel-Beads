import { useEffect, useRef, useState } from 'react'
import {
  Upload,
  ImagePlus,
  ChevronDown,
  WandSparkles,
  SlidersHorizontal,
  LockKeyhole,
  UnlockKeyhole,
  Plus,
  FileUp,
  ShieldCheck,
  Crop,
  Type,
  Paintbrush,
} from 'lucide-react'
import type { ConvertOptions, Palette, Template } from '../types'
import { PatternPreview } from './PatternPreview'
import { recommendImageSize, type ImageSize } from '../core/imageSizing'
import { ImageSizeAdvice } from './ImageSizeAdvice'

export function SourcePanel({
  palettes,
  paletteId,
  onPalette,
  options,
  onOptions,
  image,
  imageName,
  imageSize,
  onFile,
  onConvert,
  busy,
  onNew,
  onImport,
  templates,
  onTemplate,
  onGallery,
  onText,
  onCrop,
  onRemap,
  availableCount,
  onAvailableColors,
  currentSize,
  onResize,
}: {
  palettes: Palette[]
  paletteId: string
  onPalette: (id: string) => void
  options: ConvertOptions
  onOptions: (options: ConvertOptions) => void
  image: string | null
  imageName: string
  imageSize?: ImageSize
  onFile: (file: File) => void
  onConvert: () => void
  busy: boolean
  onNew: () => void
  onImport: () => void
  templates: Template[]
  onTemplate: (template: Template) => void
  onGallery: () => void
  onText: () => void
  onCrop: () => void
  onRemap: () => void
  availableCount?: number
  onAvailableColors?: () => void
  currentSize?: { width: number; height: number }
  onResize?: () => void
}) {
  const input = useRef<HTMLInputElement>(null)
  const [dragging, setDragging] = useState(false)
  const [locked, setLocked] = useState(true)
  const [dimensions, setDimensions] = useState({
    width: String(options.width),
    height: String(options.height),
  })
  useEffect(() => {
    setDimensions({ width: String(options.width), height: String(options.height) })
  }, [options.width, options.height])
  useEffect(() => {
    setLocked(true)
  }, [imageSize])
  const matchImage = () => {
    if (!imageSize) return
    setLocked(true)
    onOptions({ ...options, ...recommendImageSize(imageSize, options.width) })
  }
  const presets = [24, 32, 48, 64]
    .map((size) =>
      imageSize && locked ? recommendImageSize(imageSize, size) : { width: size, height: size },
    )
    .filter(
      (size, index, sizes) =>
        sizes.findIndex((other) => other.width === size.width && other.height === size.height) ===
        index,
    )
  const patch = (key: keyof ConvertOptions, value: number | boolean) =>
    onOptions({ ...options, [key]: value })
  const dimension = (key: 'width' | 'height') => {
    const value = dimensions[key].trim()
    if (!value || !Number.isFinite(Number(value))) {
      setDimensions((current) => ({ ...current, [key]: String(options[key]) }))
      return
    }
    const size = Math.max(8, Math.min(128, Math.round(Number(value))))
    const other = key === 'width' ? 'height' : 'width'
    const next = {
      ...options,
      [key]: size,
      ...(locked && imageSize
        ? recommendImageSize(imageSize, size, key)
        : locked
          ? {
              [other]: Math.max(
                8,
                Math.min(128, Math.round((size / options[key]) * options[other])),
              ),
            }
          : {}),
    }
    setDimensions({ width: String(next.width), height: String(next.height) })
    if (next.width !== options.width || next.height !== options.height) onOptions(next)
  }
  return (
    <aside className="panel source-panel" aria-label="图纸设置">
      <div className="panel-heading">
        <span className="step-badge">01</span>
        <h2>从灵感开始</h2>
        <ImagePlus size={17} />
      </div>
      <input
        ref={input}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className="sr-only"
        aria-label="上传图片"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) onFile(file)
          e.target.value = ''
        }}
      />
      <button
        className={`upload-zone ${dragging ? 'dragging' : ''} ${image ? 'has-image' : ''}`}
        onClick={() => input.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setDragging(true)
        }}
        onDragLeave={() => setDragging(false)}
        onDrop={(e) => {
          e.preventDefault()
          setDragging(false)
          const file = e.dataTransfer.files[0]
          if (file) onFile(file)
        }}
      >
        {image ? (
          <img src={image} alt="待转换的原图" />
        ) : (
          <span className="upload-icon">
            <Upload size={24} strokeWidth={1.6} />
          </span>
        )}
        <strong>{image ? '更换图片' : '点击或拖入图片'}</strong>
        <span>{image ? imageName : '把喜欢的照片，变成拼豆图纸'}</span>
        <small>PNG · JPG · WebP · GIF / 最大 20 MB</small>
      </button>
      <div className="source-actions">
        <button onClick={onNew}>
          <Plus size={15} />
          空白创作
        </button>
        <button onClick={onText}>
          <Type size={15} />
          文字图案
        </button>
        <button onClick={onImport}>
          <FileUp size={15} />
          导入
        </button>
      </div>
      {image && (
        <button className="crop-source-button" onClick={onCrop}>
          <Crop size={14} />
          裁切图片，聚焦主体
        </button>
      )}
      <div className="section-divider" />
      <div className="section-label">
        <h3>{image ? '图片生成尺寸' : '图纸尺寸'}</h3>
        <span>8–128 格</span>
      </div>
      <div className="size-presets">
        {presets.map((size) => (
          <button
            key={`${size.width}-${size.height}`}
            className={
              options.width === size.width && options.height === size.height ? 'active' : ''
            }
            onClick={() => onOptions({ ...options, ...size })}
          >
            {size.width} × {size.height}
          </button>
        ))}
      </div>
      {imageSize && (
        <p className="image-size-lock-note">
          {locked
            ? '快捷尺寸保持原图比例；解锁后可选方形或自定宽高。'
            : '已解锁，可分别设置宽高；请留意下方比例提示。'}
        </p>
      )}
      <div className="dimensions">
        <label>
          宽度
          <input
            type="number"
            min={8}
            max={128}
            value={dimensions.width}
            onChange={(e) => setDimensions((current) => ({ ...current, width: e.target.value }))}
            onBlur={() => dimension('width')}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                dimension('width')
              }
            }}
          />
        </label>
        <button
          className={`icon-button ${locked ? 'active' : ''}`}
          title={locked ? '解除比例锁定' : '锁定宽高比例'}
          aria-label={locked ? '解除比例锁定' : '锁定宽高比例'}
          aria-pressed={locked}
          onClick={() => {
            if (!locked && imageSize) matchImage()
            else setLocked(!locked)
          }}
        >
          {locked ? <LockKeyhole size={16} /> : <UnlockKeyhole size={16} />}
        </button>
        <label>
          高度
          <input
            type="number"
            min={8}
            max={128}
            value={dimensions.height}
            onChange={(e) => setDimensions((current) => ({ ...current, height: e.target.value }))}
            onBlur={() => dimension('height')}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault()
                dimension('height')
              }
            }}
          />
        </label>
      </div>
      {imageSize && (
        <ImageSizeAdvice source={imageSize} target={options} onMatch={matchImage} onCrop={onCrop} />
      )}
      {!image && currentSize && (
        <div className="resize-current-pattern">
          <p className="form-note">
            当前图纸：{currentSize.width} × {currentSize.height} 格
          </p>
          {onResize &&
            (options.width !== currentSize.width || options.height !== currentSize.height) && (
              <>
                <p className="form-note">按最近邻缩放现有格子，不增加细节。</p>
                <button className="button secondary full-width" onClick={onResize}>
                  调整当前图纸尺寸
                </button>
              </>
            )}
        </div>
      )}
      <label className="field-label" htmlFor="palette-select">
        转换色卡
      </label>
      <div className="select-wrap">
        <select id="palette-select" value={paletteId} onChange={(e) => onPalette(e.target.value)}>
          {palettes.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </select>
        <ChevronDown size={15} />
      </div>
      {onAvailableColors && (
        <button className="remap-button" onClick={onAvailableColors}>
          <Paintbrush size={12} />
          可用豆色 {availableCount ?? palettes.find((p) => p.id === paletteId)?.colors.length ?? 0}/
          {palettes.find((p) => p.id === paletteId)?.colors.length ?? 0}
        </button>
      )}
      <button className="remap-button" onClick={onRemap}>
        <Paintbrush size={12} />
        将当前图纸匹配到此色卡
      </button>
      <div className="range-label">
        <label htmlFor="max-colors">最大颜色数</label>
        <output>
          {options.maxColors}
          <small> 色</small>
        </output>
      </div>
      <input
        id="max-colors"
        type="range"
        min="2"
        max="48"
        value={options.maxColors}
        onChange={(e) => patch('maxColors', +e.target.value)}
      />
      <div className="range-captions">
        <span>简洁易拼</span>
        <span>保留细节</span>
      </div>
      <details className="advanced">
        <summary>
          <SlidersHorizontal size={15} />
          图像优化
          <ChevronDown size={14} />
        </summary>
        <div className="advanced-body">
          {(['brightness', 'contrast', 'saturation'] as const).map((key, i) => (
            <label key={key} className="adjustment">
              {['亮度', '对比度', '饱和度'][i]}
              <output>{options[key]}</output>
              <input
                aria-label={['亮度', '对比度', '饱和度'][i]}
                type="range"
                min="-100"
                max="100"
                value={options[key]}
                onChange={(e) => patch(key, +e.target.value)}
              />
            </label>
          ))}
          <label className="check-line">
            <input
              type="checkbox"
              checked={options.dithering}
              onChange={(e) => patch('dithering', e.target.checked)}
            />
            <span>
              抖动优化<small>用相邻颜色模拟平滑过渡</small>
            </span>
          </label>
          <label className="check-line">
            <input
              type="checkbox"
              checked={options.removeBackground}
              onChange={(e) => patch('removeBackground', e.target.checked)}
            />
            <span>
              去除边缘背景<small>适合纯色背景的图片</small>
            </span>
          </label>
          {options.removeBackground && (
            <label className="adjustment">
              背景容差<output>{options.backgroundTolerance}</output>
              <input
                aria-label="背景容差"
                type="range"
                min="0"
                max="100"
                value={options.backgroundTolerance}
                onChange={(e) => patch('backgroundTolerance', +e.target.value)}
              />
            </label>
          )}
          <button
            className="text-button"
            onClick={() =>
              onOptions({
                ...options,
                brightness: 0,
                contrast: 0,
                saturation: 0,
                dithering: false,
                removeBackground: false,
              })
            }
          >
            重置图像优化
          </button>
        </div>
      </details>
      <button
        className="button primary convert-button"
        disabled={!image || busy}
        onClick={onConvert}
      >
        <WandSparkles size={17} className={busy ? 'spin' : ''} />
        {busy ? '正在生成图纸…' : '生成拼豆图纸'}
      </button>
      <div className="privacy-note">
        <ShieldCheck size={13} />
        图片仅在你的设备上处理
      </div>
      <div className="section-divider" />
      <div className="section-label">
        <h3>试试这些灵感</h3>
        <button className="text-button" onClick={onGallery}>
          全部 →
        </button>
      </div>
      <div className="mini-templates">
        {templates.slice(0, 3).map((t) => (
          <button
            key={t.id}
            onClick={() => onTemplate(t)}
            title={`使用${t.name}模板`}
            style={{ background: t.background }}
          >
            <PatternPreview pattern={t.pattern} label={t.name} />
            <span>{t.name}</span>
          </button>
        ))}
      </div>
    </aside>
  )
}
