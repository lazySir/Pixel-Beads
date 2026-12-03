import { useCallback, useEffect, useRef, useState } from 'react'
import { Download, RotateCcw, Trash2 } from 'lucide-react'
import type { Project } from '../types'
import {
  type DeletedProject,
  MAX_DELETED_PROJECTS,
  listDeletedProjects,
  listProjects,
  purgeDeletedProject,
  restoreDeletedProject,
  serializeProject,
} from '../lib/storage'
import { downloadFile } from '../lib/export'
import { Modal } from './Modal'
import './RecycleBin.css'

function readSnapshot(): { entries: DeletedProject[]; error: string } {
  try {
    return { entries: listDeletedProjects(), error: '' }
  } catch (error) {
    return { entries: [], error: error instanceof Error ? error.message : '回收站暂时无法读取。' }
  }
}

export function RecycleBin({
  library,
  onClose,
  onChanged,
}: {
  library: Project[]
  onClose: () => void
  onChanged: (projects: Project[]) => void
}) {
  const [snapshot, setSnapshot] = useState(readSnapshot)
  const [confirmation, setConfirmation] = useState<DeletedProject | null>(null)
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const refresh = useCallback(() => {
    setSnapshot(readSnapshot())
  }, [])

  useEffect(() => {
    // Same-page writes do not dispatch a storage event. A deletion may finish
    // after this dialog has already opened while waiting for the library lock.
    refresh()
    setConfirmation(null)
  }, [library, refresh])

  useEffect(() => {
    const changed = (event: StorageEvent) => {
      if (event.key !== null && event.key !== 'pixel-beads:library:v2') return
      refresh()
      setConfirmation(null)
    }
    addEventListener('storage', changed)
    return () => removeEventListener('storage', changed)
  }, [refresh])

  const change = async (entry: DeletedProject, action: 'restore' | 'purge') => {
    if (pending.current) return
    pending.current = true
    setBusy(true)
    setMessage('')
    try {
      if (action === 'restore') {
        const restored = await restoreDeletedProject(entry.deletionId, entry)
        setMessage(
          restored.id === entry.project.id
            ? `已恢复「${entry.project.name}」。`
            : `「${entry.project.name}」已恢复为独立副本，同编号的现有作品已保留。`,
        )
      } else {
        await purgeDeletedProject(entry.deletionId, entry)
        setMessage(`「${entry.project.name}」已永久删除。`)
      }
    } catch (error) {
      setSnapshot((previous) => ({
        ...previous,
        error: error instanceof Error ? error.message : '操作失败，作品仍保留，请重试。',
      }))
      return
    } finally {
      pending.current = false
      setBusy(false)
    }
    setConfirmation(null)
    refresh()
    try {
      onChanged(listProjects())
    } catch {
      setSnapshot((previous) => ({
        ...previous,
        error: '操作已保存，但暂时无法刷新作品列表。请重新打开「我的作品」，无需再次操作。',
      }))
    }
  }

  const exportEntry = (entry: DeletedProject) => {
    try {
      downloadFile(
        serializeProject(entry.project),
        `${entry.project.name}.json`,
        'application/json',
      )
      setMessage(`已准备「${entry.project.name}」的项目文件，请查看浏览器下载。`)
    } catch (error) {
      setSnapshot((previous) => ({
        ...previous,
        error: error instanceof Error ? error.message : '导出失败，请重试。',
      }))
    }
  }

  return (
    <Modal
      title="回收站"
      subtitle="让移除的作品有一次回来继续的机会。"
      onClose={() => {
        if (!pending.current) onClose()
      }}
    >
      <div className="recycle-bin" aria-busy={busy}>
        <p className="recycle-bin-note">
          最多保留 {MAX_DELETED_PROJECTS}{' '}
          件，不会自动过期。满额后会暂停新的移除，请先恢复或永久删除。全部作品备份也会保留回收作品。
        </p>
        <div className="recycle-bin-summary">
          <strong>
            {snapshot.entries.length} / {MAX_DELETED_PROJECTS} 件
          </strong>
          <button
            className="text-button"
            disabled={busy}
            onClick={() => {
              refresh()
              setConfirmation(null)
            }}
          >
            重新读取
          </button>
        </div>
        {snapshot.entries.length === MAX_DELETED_PROJECTS && (
          <p className="recycle-bin-notice" role="status">
            回收站已满，请先处理现有回收作品。
          </p>
        )}
        {!snapshot.entries.length && !snapshot.error && (
          <p className="recycle-bin-empty">回收站是空的。移除收藏作品后，可以在这里恢复。</p>
        )}
        <ul className="recycle-bin-list" aria-label="回收作品">
          {snapshot.entries.map((entry) => (
            <li key={entry.deletionId}>
              <h3>{entry.project.name}</h3>
              <p>
                {entry.project.width} × {entry.project.height} 格 · 已完成{' '}
                {entry.project.completed.length} 颗
                <br />
                移除于 {new Date(entry.deletedAt).toLocaleString('zh-CN')}
              </p>
              <div className="recycle-bin-actions">
                <button
                  className="button secondary"
                  aria-label={`恢复${entry.project.name}`}
                  disabled={busy}
                  onClick={() => void change(entry, 'restore')}
                >
                  <RotateCcw size={15} />
                  恢复
                </button>
                <button
                  className="button secondary"
                  aria-label={`导出${entry.project.name}`}
                  disabled={busy}
                  onClick={() => exportEntry(entry)}
                >
                  <Download size={15} />
                  导出
                </button>
                <button
                  className="text-button"
                  aria-label={`永久删除${entry.project.name}`}
                  disabled={busy}
                  onClick={() => setConfirmation(entry)}
                >
                  <Trash2 size={15} />
                  永久删除
                </button>
              </div>
              {confirmation?.deletionId === entry.deletionId && (
                <div
                  className="recycle-bin-confirm"
                  role="group"
                  aria-label={`确认永久删除${entry.project.name}`}
                >
                  <p>
                    永久删除「{entry.project.name}
                    」后无法从回收站恢复。需要保留时，请先导出项目文件。
                  </p>
                  <div className="recycle-bin-actions">
                    <button
                      className="button secondary"
                      disabled={busy}
                      onClick={() => setConfirmation(null)}
                    >
                      保留作品
                    </button>
                    <button
                      className="button primary"
                      disabled={busy}
                      onClick={() => void change(confirmation, 'purge')}
                    >
                      确认永久删除
                    </button>
                  </div>
                </div>
              )}
            </li>
          ))}
        </ul>
        {busy && <p role="status">正在保存，请稍候…</p>}
        {snapshot.error && (
          <p className="recycle-bin-notice" role="alert">
            {snapshot.error}
          </p>
        )}
        {message && (
          <p className="recycle-bin-notice" role="status">
            {message}
          </p>
        )}
      </div>
    </Modal>
  )
}
