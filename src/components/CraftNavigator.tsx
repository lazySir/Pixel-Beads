import { useMemo, useState } from 'react'
import { Check, ChevronLeft, ChevronRight, LocateFixed } from 'lucide-react'
import type { Project } from '../types'
import { craftBoards, nextCraftCell, pendingCraftRow } from '../core/crafting'
import './CraftNavigator.css'

export interface CraftNavigatorProps {
  project: Project
  focusColor: string | null
  onLocate: (index: number) => void
  onMark: (indices: number[]) => void
}

export function CraftNavigator(props: CraftNavigatorProps) {
  return (
    <CraftNavigationSession
      key={`${props.project.id}:${props.project.width}:${props.project.height}`}
      {...props}
    />
  )
}

function CraftNavigationSession({ project, focusColor, onLocate, onMark }: CraftNavigatorProps) {
  const [boardIndex, setBoardIndex] = useState(0)
  const [localRow, setLocalRow] = useState(0)
  const [position, setPosition] = useState<{ index: number | null; color: string | null }>({
    index: null,
    color: focusColor,
  })
  const boards = useMemo(() => craftBoards(project, focusColor), [project, focusColor])
  const board = boards[boardIndex]
  const cursor = position.color === focusColor ? position.index : null
  const pendingRow = pendingCraftRow(project, boardIndex, localRow, focusColor)
  const remaining = board ? board.total - board.completed : 0

  const locate = (index: number) => {
    setPosition({ index, color: focusColor })
    setLocalRow(Math.floor(index / project.width) - board.y)
    onLocate(index)
  }
  const navigate = (direction: 1 | -1) => {
    const target = nextCraftCell(project, boardIndex, cursor, direction, focusColor)
    if (target !== null) locate(target)
  }
  const selectBoard = (index: number) => {
    const nextBoard = boards[index]
    const target = nextCraftCell(project, index, null, 1, focusColor)
    setBoardIndex(index)
    setPosition({ index: target, color: focusColor })
    setLocalRow(target === null ? 0 : Math.floor(target / project.width) - nextBoard.y)
    if (target !== null) onLocate(target)
  }
  const selectRow = (row: number) => {
    setLocalRow(row)
    const target = pendingCraftRow(project, boardIndex, row, focusColor)[0] ?? null
    setPosition({ index: target, color: focusColor })
    if (target !== null) onLocate(target)
  }

  if (!board) return null
  const progress = `本板${focusColor ? ` ${focusColor}` : ''}：${board.completed} / ${board.total} 颗已完成`
  const message =
    board.total === 0
      ? focusColor
        ? `这一底板没有 ${focusColor}，可切换底板或查看全部颜色。`
        : '这一底板是空白的，可切换到其他底板。'
      : remaining === 0
        ? focusColor
          ? `这一底板的 ${focusColor} 已全部完成。`
          : '这一底板已全部完成。'
        : cursor !== null
          ? `已定位全图第 ${Math.floor(cursor / project.width) + 1} 行，第 ${(cursor % project.width) + 1} 列。`
          : '在当前底板内寻找未完成的豆子。'

  return (
    <section className="craft-navigator" aria-label="跟拼导航">
      <div className="craft-nav-heading">
        <LocateFixed size={15} aria-hidden="true" />
        <h3>一步步拼好</h3>
        <span>29 × 29 格底板</span>
      </div>
      <label className="craft-nav-field">
        <span>当前底板</span>
        <select
          aria-label="当前底板"
          value={boardIndex}
          onChange={(event) => selectBoard(+event.target.value)}
        >
          {boards.map((item) => (
            <option key={item.index} value={item.index}>
              {`${item.index + 1} 板 · ${item.row + 1} 行 ${item.column + 1} 列 · ${item.completed}/${item.total}`}
            </option>
          ))}
        </select>
      </label>
      <p className="craft-nav-count">{progress}</p>
      <div className="craft-nav-buttons">
        <button
          type="button"
          aria-label="上一颗未完成"
          disabled={!remaining}
          onClick={() => navigate(-1)}
        >
          <ChevronLeft size={15} aria-hidden="true" />
          上一颗
        </button>
        <button
          type="button"
          aria-label="下一颗未完成"
          disabled={!remaining}
          onClick={() => navigate(1)}
        >
          下一颗
          <ChevronRight size={15} aria-hidden="true" />
        </button>
      </div>
      <label className="craft-nav-field craft-nav-row">
        <span>当前行</span>
        <select
          aria-label="当前板内行"
          value={localRow}
          onChange={(event) => selectRow(+event.target.value)}
        >
          {Array.from({ length: board.height }, (_, row) => (
            <option key={row} value={row}>
              {`板内 ${row + 1} 行 · 全图 ${board.y + row + 1} 行`}
            </option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="craft-nav-mark"
        disabled={!pendingRow.length}
        onClick={() => {
          if (pendingRow.length) onMark(pendingRow)
        }}
      >
        <Check size={15} aria-hidden="true" />
        {pendingRow.length ? `标记本行 ${pendingRow.length} 颗完成` : '本行没有待完成的豆子'}
      </button>
      <p className="craft-nav-status" role="status">
        {message}
      </p>
      <p className="craft-nav-hint">
        {focusColor ? `仅标记当前底板中的 ${focusColor}。` : '仅标记当前底板的这一行。'}
        左右按钮会循环寻找。
      </p>
    </section>
  )
}
