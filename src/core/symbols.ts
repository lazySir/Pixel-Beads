import type { BeadColor } from '../types'

/** A chart label is a palette position, never a manufacturer color code. */
export function colorSymbol(palette: BeadColor[], id: string): string {
  const index = palette.findIndex((color) => color.id === id)
  return index < 0 ? '' : String(index + 1)
}
