export interface BeadColor {
  id: string
  name: string
  hex: string
}
export interface Palette {
  id: string
  name: string
  description: string
  colors: BeadColor[]
  source?: string
}
export interface Pattern {
  width: number
  height: number
  cells: (string | null)[]
  palette: BeadColor[]
}
export interface Project extends Pattern {
  id: string
  name: string
  paletteId: string
  createdAt: string
  updatedAt: string
  completed: number[]
  beadSize: number
}
export type Tool =
  'pencil' | 'eraser' | 'fill' | 'picker' | 'line' | 'rectangle' | 'hand' | 'select'
export type RenderMode = 'beads' | 'pixels' | 'symbols'
export interface ColorCount {
  color: BeadColor
  count: number
  percentage: number
}
export interface ConvertOptions {
  width: number
  height: number
  maxColors: number
  brightness: number
  contrast: number
  saturation: number
  dithering: boolean
  removeBackground: boolean
  backgroundTolerance: number
}
export interface Template {
  id: string
  name: string
  category: string
  description: string
  pattern: Pattern
  background: string
}
