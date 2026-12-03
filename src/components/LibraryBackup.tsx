import { useEffect, useRef, useState } from 'react'
import { Download, Upload } from 'lucide-react'
import type { Project } from '../types'
import { MAX_BACKUP_BYTES, parseBackup, serializeBackup } from '../lib/backup'
import {
  importBackupProjects,
  listProjects,
  readLibraryBackupSources,
  serializeProject,
} from '../lib/storage'
import { downloadFile } from '../lib/export'
import { Modal } from './Modal'
import './LibraryBackup.css'

export function LibraryBackup({
  current,
  onImported,
  onClose,
}: {
  current: Project
  onImported: (projects: Project[]) => void
  onClose: () => void
}) {
  const [preview, setPreview] = useState<ReturnType<typeof parseBackup> & { filename: string }>()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [message, setMessage] = useState('')
  const [savedCount] = useState(() => {
    try {
      return readLibraryBackupSources().projects.length
    } catch {
      return null
    }
  })
  const request = useRef(0)
  useEffect(
    () => () => {
      request.current++
    },
    [],
  )

  const close = () => {
    request.current++
    onClose()
  }

  const exportAll = () => {
    setError('')
    setMessage('')
    try {
      const { projects: saved, draft } = readLibraryBackupSources()
      let json = serializeBackup(saved, draft ?? current)
      if (draft && serializeProject(draft) !== serializeProject(current)) {
        json = serializeBackup(parseBackup(json).projects, current)
      }
      const count = parseBackup(json).projects.length
      downloadFile(
        json,
        `Pixel-Beads-作品库-${new Date().toISOString().slice(0, 10)}.json`,
        'application/json',
      )
      setMessage(`已准备 ${count} 件作品的备份，请查看浏览器下载。`)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '备份失败，请重试。')
    }
  }

  const readFile = async (file: File) => {
    const ownRequest = ++request.current
    setPreview(undefined)
    setLoading(true)
    setError('')
    setMessage('')
    try {
      if (file.size > MAX_BACKUP_BYTES) throw new Error('备份文件过大，最大支持 20 MB。')
      const text = await file.text()
      if (ownRequest !== request.current) return
      setPreview({ ...parseBackup(text), filename: file.name })
    } catch (cause) {
      if (ownRequest === request.current)
        setError(cause instanceof Error ? cause.message : '文件读取失败，请重新选择。')
    } finally {
      if (ownRequest === request.current) setLoading(false)
    }
  }

  const importAll = () => {
    if (!preview || loading) return
    setError('')
    try {
      importBackupProjects(preview.projects)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : '导入失败，本页预览仍保留，可重试。')
      return
    }
    setPreview(undefined)
    request.current++
    try {
      onImported(listProjects())
    } catch {
      setError('作品已导入，但暂时无法刷新作品列表。请重新打开「我的作品」查看，无需再次导入。')
    }
  }

  return (
    <Modal title="作品库备份" subtitle="把本地作品一起带走，换设备后继续创作。" onClose={close}>
      <div className="library-backup">
        <section aria-labelledby="backup-export-heading">
          <h3 id="backup-export-heading">保存一份完整图纸合集</h3>
          <p>
            {savedCount === 0
              ? '还没有收藏作品，当前图纸仍可备份。'
              : savedCount === null
                ? '导出时将读取本地作品库。'
                : `当前有 ${savedCount} 件收藏作品。`}
            收藏、浏览器存稿和当前画面的不同版本会一起保留。
          </p>
          <p className="library-backup-note">
            包含图纸、色卡、豆子直径和已拼进度；不含原图、会话撤销历史和偏好设置。
          </p>
          <button className="button secondary" onClick={exportAll}>
            <Download size={16} />
            导出全部作品
          </button>
        </section>
        <section aria-labelledby="backup-import-heading">
          <h3 id="backup-import-heading">从备份恢复作品</h3>
          <p>先查看文件内容，再将每件作品作为新副本加入「我的作品」。本地原作和当前画面会保留。</p>
          <label className="library-backup-upload">
            <span>
              <Upload size={16} />
              选择备份文件
            </span>
            <input
              type="file"
              accept=".json,application/json"
              aria-label="导入作品库备份"
              onChange={(event) => {
                const file = event.target.files?.[0]
                event.target.value = ''
                if (file) void readFile(file)
              }}
            />
          </label>
          <p className="library-backup-note">
            每个文件最多 100 件作品、20 MB。单件项目 JSON 请使用「导入项目」。
          </p>
          {loading && <p role="status">正在读取备份…</p>}
          {preview && (
            <div className="library-backup-preview">
              <p>
                <strong>待导入 {preview.projects.length} 件作品</strong>
                <br />
                <span>{preview.filename}</span>
              </p>
              <ul aria-label="待导入作品">
                {preview.projects.map((project) => (
                  <li key={project.id}>
                    <strong>{project.name}</strong>
                    <span>
                      {project.width} × {project.height} 格 · {project.cells.filter(Boolean).length}{' '}
                      颗 · 已完成 {project.completed.length}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}
          <button className="button primary" disabled={!preview || loading} onClick={importAll}>
            作为新副本导入
          </button>
        </section>
        {error && (
          <p className="library-backup-error" role="alert">
            {error}
          </p>
        )}
        {message && (
          <p className="library-backup-message" role="status">
            {message}
          </p>
        )}
      </div>
    </Modal>
  )
}
