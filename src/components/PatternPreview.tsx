import type { Pattern } from '../types'

export function PatternPreview({
  pattern,
  label,
  className = '',
}: {
  pattern: Pattern
  label: string
  className?: string
}) {
  const colors = new Map(pattern.palette.map((c) => [c.id, c.hex]))
  return (
    <svg
      className={`pattern-preview ${className}`}
      viewBox={`-2 -2 ${pattern.width + 4} ${pattern.height + 4}`}
      role="img"
      aria-label={label}
      shapeRendering="crispEdges"
    >
      {pattern.cells.map(
        (id, index) =>
          id && (
            <rect
              key={index}
              x={index % pattern.width}
              y={Math.floor(index / pattern.width)}
              width="1"
              height="1"
              fill={colors.get(id) || '#999'}
            />
          ),
      )}
    </svg>
  )
}
