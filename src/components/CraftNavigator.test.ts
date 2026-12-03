import { describe, expect, it } from 'vitest'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import type { Project } from '../types'
import { CraftNavigator } from './CraftNavigator'

function render(cells: Project['cells'], completed: number[], focusColor: string | null = null) {
  const project: Project = {
    id: 'navigation-test',
    name: '测试图纸',
    width: cells.length,
    height: 1,
    cells,
    palette: [{ id: 'A', name: '红', hex: '#FF0000' }],
    paletteId: 'test',
    beadSize: 5,
    completed,
    createdAt: '2026-12-03T00:00:00.000Z',
    updatedAt: '2026-12-03T00:00:00.000Z',
  }
  return renderToStaticMarkup(
    createElement(CraftNavigator, { project, focusColor, onLocate: () => {}, onMark: () => {} }),
  )
}

describe('craft navigation availability', () => {
  it('disables navigation and marking when no occupied cell exists', () => {
    const html = render([null, null], [])
    expect(html).toContain('这一底板是空白的')
    expect(html.match(/<button\b[^>]*disabled=""/g)).toHaveLength(3)
  })

  it('disables commands for a finished focused color even when another color remains', () => {
    const html = render(['A', 'B'], [0], 'A')
    expect(html).toContain('这一底板的 A 已全部完成')
    expect(html.match(/<button\b[^>]*disabled=""/g)).toHaveLength(3)
  })

  it('offers all commands for a row containing an unfinished matching bead', () => {
    const html = render(['A', null, 'A'], [0], 'A')
    expect(html).toContain('本板 A：1 / 2 颗已完成')
    expect(html.match(/<button\b[^>]*disabled=""/g)).toBeNull()
  })

  it('explains that the selected color is absent without treating blank cells as work', () => {
    const html = render(['B', null], [], 'A')
    expect(html).toContain('这一底板没有 A')
    expect(html.match(/<button\b[^>]*disabled=""/g)).toHaveLength(3)
  })
})
