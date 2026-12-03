import { useCallback, useState } from 'react'

export function appendHistory<T>(items: T[], index: number, value: T, limit = 60) {
  const next = [...items.slice(0, index + 1), value].slice(-limit)
  return { items: next, index: next.length - 1 }
}

export function useHistory<T>(initial: () => T) {
  const [state, setState] = useState(() => ({ items: [initial()], index: 0 }))
  const update = useCallback((value: T | ((previous: T) => T)) => {
    setState((previous) => {
      const current = previous.items[previous.index]
      const next = typeof value === 'function' ? (value as (p: T) => T)(current) : value
      return next === current ? previous : appendHistory(previous.items, previous.index, next)
    })
  }, [])
  const reset = useCallback((value: T) => setState({ items: [value], index: 0 }), [])
  const undo = useCallback(() => setState((p) => ({ ...p, index: Math.max(0, p.index - 1) })), [])
  const redo = useCallback(
    () => setState((p) => ({ ...p, index: Math.min(p.items.length - 1, p.index + 1) })),
    [],
  )
  return {
    value: state.items[state.index],
    update,
    reset,
    undo,
    redo,
    canUndo: state.index > 0,
    canRedo: state.index < state.items.length - 1,
  }
}
