import type { Pattern, Template } from '../types'
import { PALETTES } from './palettes'

type Point = [number, number]
type Painter = ReturnType<typeof painter>
const color = (index: number) => `PB${String(index).padStart(3, '0')}`

// Every shape below was composed for this project. No external pattern assets.
// The tiny rasterizer keeps the authored geometry legible and creates local data.
function painter(size = 32) {
  const cells: (string | null)[] = Array(size * size).fill(null)
  const pixel = (x: number, y: number, ink: number) => {
    if (x >= 0 && x < size && y >= 0 && y < size) cells[y * size + x] = color(ink)
  }
  const rect = (x: number, y: number, w: number, h: number, ink: number) => {
    for (let j = y; j < y + h; j++) for (let i = x; i < x + w; i++) pixel(i, j, ink)
  }
  const ellipse = (cx: number, cy: number, rx: number, ry: number, ink: number) => {
    for (let y = Math.floor(cy - ry); y <= Math.ceil(cy + ry); y++) {
      for (let x = Math.floor(cx - rx); x <= Math.ceil(cx + rx); x++) {
        if (((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2 <= 1) pixel(x, y, ink)
      }
    }
  }
  const polygon = (points: Point[], ink: number) => {
    for (let y = 0; y < size; y++)
      for (let x = 0; x < size; x++) {
        let inside = false
        for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
          const [xi, yi] = points[i],
            [xj, yj] = points[j]
          if (
            yi > y + 0.5 !== yj > y + 0.5 &&
            x + 0.5 < ((xj - xi) * (y + 0.5 - yi)) / (yj - yi) + xi
          )
            inside = !inside
        }
        if (inside) pixel(x, y, ink)
      }
  }
  return { cells, pixel, rect, ellipse, polygon }
}

function pattern(draw: (p: Painter) => void): Pattern {
  const p = painter()
  draw(p)
  const used = new Set(p.cells.filter(Boolean))
  return {
    width: 32,
    height: 32,
    cells: p.cells,
    palette: PALETTES[0].colors.filter((item) => used.has(item.id)),
  }
}

const fox = pattern(({ rect, ellipse, polygon }) => {
  // Curled tail, body and paws.
  polygon(
    [
      [19, 27],
      [22, 22],
      [26, 19],
      [28, 16],
      [30, 17],
      [30, 23],
      [27, 27],
      [23, 29],
    ],
    1,
  )
  polygon(
    [
      [21, 27],
      [24, 23],
      [27, 21],
      [29, 18],
      [29, 23],
      [26, 26],
      [23, 28],
    ],
    7,
  )
  polygon(
    [
      [26, 21],
      [28, 17],
      [29, 18],
      [29, 23],
      [27, 24],
    ],
    3,
  )
  ellipse(15, 23, 8, 7, 1)
  ellipse(15, 23, 7, 6, 7)
  ellipse(15, 23, 4, 5, 3)
  ellipse(15, 22, 3, 3, 2)
  rect(9, 28, 5, 2, 1)
  rect(17, 28, 5, 2, 1)
  rect(10, 27, 3, 2, 10)
  rect(18, 27, 3, 2, 10)
  // Tall ears and an angular fox face.
  polygon(
    [
      [6, 14],
      [6, 3],
      [9, 3],
      [15, 10],
    ],
    1,
  )
  polygon(
    [
      [17, 10],
      [23, 3],
      [26, 3],
      [26, 14],
    ],
    1,
  )
  polygon(
    [
      [7, 12],
      [7, 5],
      [9, 5],
      [13, 10],
    ],
    7,
  )
  polygon(
    [
      [19, 10],
      [23, 5],
      [25, 5],
      [25, 12],
    ],
    7,
  )
  polygon(
    [
      [8, 11],
      [8, 7],
      [11, 10],
    ],
    13,
  )
  polygon(
    [
      [21, 10],
      [24, 7],
      [24, 11],
    ],
    13,
  )
  polygon(
    [
      [9, 8],
      [23, 8],
      [26, 11],
      [28, 15],
      [25, 19],
      [21, 22],
      [11, 22],
      [7, 19],
      [4, 15],
      [7, 11],
    ],
    1,
  )
  polygon(
    [
      [9, 9],
      [23, 9],
      [25, 12],
      [27, 15],
      [24, 18],
      [20, 21],
      [12, 21],
      [8, 18],
      [5, 15],
      [8, 12],
    ],
    7,
  )
  polygon(
    [
      [11, 10],
      [21, 10],
      [23, 12],
      [19, 12],
      [16, 15],
      [13, 12],
      [9, 12],
    ],
    8,
  )
  polygon(
    [
      [6, 15],
      [9, 15],
      [13, 17],
      [16, 19],
      [16, 21],
      [12, 21],
      [8, 18],
    ],
    3,
  )
  polygon(
    [
      [26, 15],
      [23, 15],
      [19, 17],
      [16, 19],
      [16, 21],
      [20, 21],
      [24, 18],
    ],
    3,
  )
  rect(9, 14, 2, 3, 1)
  rect(21, 14, 2, 3, 1)
  rect(9, 14, 1, 1, 2)
  rect(21, 14, 1, 1, 2)
  rect(7, 17, 3, 1, 13)
  rect(22, 17, 3, 1, 13)
  rect(14, 18, 4, 1, 1)
  rect(15, 19, 2, 1, 1)
})

const bunny = pattern(({ rect, ellipse, polygon }) => {
  ellipse(16, 24, 8, 6, 10)
  ellipse(16, 24, 7, 5, 2)
  ellipse(11, 9, 4, 8, 10)
  ellipse(21, 9, 4, 8, 10)
  ellipse(11, 9, 3, 7, 2)
  ellipse(21, 9, 3, 7, 2)
  ellipse(11, 8, 1, 4, 13)
  ellipse(21, 8, 1, 4, 13)
  ellipse(16, 18, 11, 9, 10)
  ellipse(16, 18, 10, 8, 2)
  ellipse(10, 21, 2, 1, 13)
  ellipse(22, 21, 2, 1, 13)
  rect(11, 17, 2, 3, 1)
  rect(20, 17, 2, 3, 1)
  rect(15, 20, 3, 1, 15)
  rect(16, 21, 1, 2, 10)
  polygon(
    [
      [10, 27],
      [16, 25],
      [22, 27],
      [16, 30],
    ],
    29,
  )
  rect(15, 26, 3, 3, 30)
})

const cat = pattern(({ rect, ellipse, polygon }) => {
  ellipse(24, 24, 5, 5, 1)
  ellipse(24, 24, 4, 4, 12)
  rect(23, 20, 5, 4, 45)
  ellipse(15, 23, 8, 7, 1)
  ellipse(15, 23, 7, 6, 12)
  ellipse(15, 24, 4, 4, 3)
  polygon(
    [
      [5, 15],
      [5, 4],
      [8, 4],
      [13, 9],
      [19, 9],
      [24, 4],
      [27, 4],
      [27, 15],
    ],
    1,
  )
  polygon(
    [
      [6, 14],
      [6, 6],
      [8, 6],
      [12, 10],
      [20, 10],
      [24, 6],
      [26, 6],
      [26, 14],
    ],
    12,
  )
  polygon(
    [
      [7, 11],
      [7, 7],
      [11, 11],
    ],
    13,
  )
  polygon(
    [
      [21, 11],
      [25, 7],
      [25, 11],
    ],
    13,
  )
  ellipse(16, 16, 12, 8, 1)
  ellipse(16, 16, 11, 7, 12)
  ellipse(16, 19, 7, 4, 3)
  rect(14, 9, 2, 4, 10)
  rect(18, 10, 2, 3, 10)
  rect(9, 15, 2, 3, 1)
  rect(21, 15, 2, 3, 1)
  rect(15, 18, 3, 1, 15)
  rect(16, 19, 1, 2, 1)
  rect(6, 19, 3, 1, 10)
  rect(23, 19, 3, 1, 10)
  rect(10, 28, 4, 2, 1)
  rect(17, 28, 4, 2, 1)
})

const mushroom = pattern(({ rect, ellipse, polygon }) => {
  ellipse(16, 28, 11, 2, 30)
  polygon(
    [
      [11, 16],
      [21, 16],
      [22, 27],
      [19, 29],
      [12, 29],
      [10, 27],
    ],
    1,
  )
  polygon(
    [
      [12, 17],
      [20, 17],
      [21, 26],
      [18, 28],
      [13, 28],
      [11, 26],
    ],
    3,
  )
  rect(12, 18, 2, 8, 45)
  ellipse(16, 13, 13, 10, 1)
  ellipse(16, 13, 12, 9, 17)
  rect(4, 16, 25, 4, 1)
  rect(5, 16, 23, 3, 18)
  ellipse(11, 9, 3, 2, 2)
  ellipse(21, 11, 3, 3, 3)
  ellipse(8, 14, 2, 2, 3)
  rect(15, 5, 3, 2, 19)
  rect(14, 23, 1, 2, 1)
  rect(19, 23, 1, 2, 1)
  rect(16, 26, 2, 1, 13)
})

const flower = pattern(({ rect, ellipse, polygon }) => {
  rect(15, 15, 3, 14, 27)
  rect(16, 16, 1, 12, 26)
  polygon(
    [
      [15, 25],
      [9, 24],
      [6, 20],
      [10, 20],
      [15, 23],
    ],
    27,
  )
  polygon(
    [
      [17, 23],
      [19, 19],
      [25, 18],
      [24, 22],
      [18, 25],
    ],
    27,
  )
  polygon(
    [
      [18, 23],
      [21, 20],
      [24, 20],
      [22, 22],
    ],
    25,
  )
  for (const [x, y] of [
    [16, 6],
    [9, 10],
    [9, 17],
    [16, 20],
    [23, 17],
    [23, 10],
  ]) {
    ellipse(x, y, 5, 5, 15)
    ellipse(x, y, 4, 4, 13)
    ellipse(x - 1, y - 1, 2, 2, 16)
  }
  ellipse(16, 13, 6, 6, 23)
  ellipse(16, 13, 5, 5, 21)
  ellipse(15, 12, 3, 3, 22)
  rect(13, 12, 1, 2, 10)
  rect(18, 12, 1, 2, 10)
  rect(15, 15, 2, 1, 10)
})

const coffee = pattern(({ rect, ellipse, polygon }) => {
  rect(10, 3, 2, 3, 45)
  rect(11, 6, 2, 2, 45)
  rect(17, 2, 2, 3, 45)
  rect(16, 5, 2, 3, 45)
  ellipse(25, 17, 5, 6, 1)
  ellipse(25, 17, 3, 4, 33)
  polygon(
    [
      [5, 11],
      [24, 11],
      [23, 25],
      [20, 28],
      [9, 28],
      [6, 25],
    ],
    1,
  )
  polygon(
    [
      [6, 12],
      [23, 12],
      [22, 24],
      [19, 27],
      [10, 27],
      [7, 24],
    ],
    33,
  )
  rect(7, 15, 2, 9, 38)
  ellipse(14, 11, 10, 3, 1)
  ellipse(14, 11, 8, 2, 10)
  ellipse(14, 11, 5, 1, 47)
  polygon(
    [
      [10, 18],
      [12, 16],
      [15, 18],
      [18, 16],
      [20, 18],
      [19, 21],
      [15, 24],
      [11, 21],
    ],
    2,
  )
  rect(6, 29, 20, 1, 45)
})

const planet = pattern(({ pixel, ellipse, polygon }) => {
  ellipse(16, 16, 10, 10, 42)
  ellipse(16, 16, 9, 9, 39)
  polygon(
    [
      [10, 9],
      [15, 8],
      [23, 15],
      [24, 18],
      [20, 18],
    ],
    43,
  )
  polygon(
    [
      [8, 16],
      [12, 16],
      [20, 23],
      [16, 25],
      [11, 22],
    ],
    40,
  )
  polygon(
    [
      [4, 17],
      [3, 21],
      [6, 24],
      [14, 23],
      [24, 17],
      [29, 11],
      [29, 8],
      [25, 7],
      [24, 9],
      [27, 10],
      [24, 14],
      [14, 20],
      [7, 22],
      [5, 21],
      [6, 18],
    ],
    23,
  )
  polygon(
    [
      [4, 20],
      [6, 23],
      [14, 22],
      [24, 16],
      [28, 11],
      [28, 9],
      [27, 10],
      [23, 15],
      [14, 21],
      [6, 22],
    ],
    22,
  )
  ;[
    [5, 6],
    [4, 7],
    [5, 8],
    [6, 7],
    [26, 25],
    [25, 26],
    [26, 27],
    [27, 26],
    [17, 3],
    [28, 19],
  ].forEach(([x, y]) => pixel(x, y, 21))
})

const heart = pattern(({ rect, polygon }) => {
  polygon(
    [
      [3, 10],
      [7, 5],
      [12, 5],
      [16, 9],
      [20, 5],
      [25, 5],
      [29, 10],
      [29, 16],
      [16, 29],
      [3, 16],
    ],
    18,
  )
  polygon(
    [
      [4, 10],
      [8, 6],
      [12, 6],
      [16, 10],
      [20, 6],
      [24, 6],
      [28, 10],
      [28, 15],
      [16, 27],
      [4, 15],
    ],
    14,
  )
  polygon(
    [
      [5, 10],
      [8, 7],
      [12, 7],
      [16, 11],
      [20, 7],
      [24, 7],
      [26, 9],
      [22, 9],
      [18, 13],
      [12, 11],
    ],
    13,
  )
  polygon(
    [
      [22, 18],
      [27, 13],
      [27, 16],
      [16, 27],
      [12, 23],
      [16, 25],
    ],
    15,
  )
  rect(7, 10, 3, 2, 2)
  rect(6, 12, 2, 3, 2)
  rect(14, 16, 1, 2, 18)
  rect(21, 16, 1, 2, 18)
  rect(16, 20, 4, 1, 18)
})

const strawberry = pattern(({ rect, ellipse, polygon }) => {
  polygon(
    [
      [5, 10],
      [9, 7],
      [23, 7],
      [27, 11],
      [26, 19],
      [21, 26],
      [17, 30],
      [14, 30],
      [9, 25],
      [5, 17],
    ],
    18,
  )
  polygon(
    [
      [6, 11],
      [10, 8],
      [22, 8],
      [26, 12],
      [25, 19],
      [20, 26],
      [16, 29],
      [10, 24],
      [6, 17],
    ],
    17,
  )
  ellipse(11, 14, 3, 5, 19)
  polygon(
    [
      [15, 8],
      [11, 4],
      [12, 9],
      [5, 7],
      [9, 12],
      [15, 11],
      [18, 14],
      [20, 10],
      [27, 9],
      [22, 6],
      [18, 8],
      [18, 3],
      [16, 3],
    ],
    28,
  )
  polygon(
    [
      [15, 9],
      [11, 8],
      [12, 10],
      [16, 10],
      [18, 12],
      [19, 9],
      [23, 8],
      [18, 9],
    ],
    26,
  )
  for (const [x, y] of [
    [9, 14],
    [15, 14],
    [22, 14],
    [11, 19],
    [18, 19],
    [22, 20],
    [14, 24],
    [18, 25],
  ])
    rect(x, y, 1, 2, 22)
})

const penguin = pattern(({ rect, ellipse, polygon }) => {
  polygon(
    [
      [7, 17],
      [3, 24],
      [7, 24],
      [10, 20],
    ],
    37,
  )
  polygon(
    [
      [24, 17],
      [28, 24],
      [24, 24],
      [21, 20],
    ],
    37,
  )
  ellipse(16, 18, 10, 12, 6)
  ellipse(16, 18, 9, 11, 37)
  ellipse(16, 21, 7, 8, 2)
  ellipse(12, 14, 4, 5, 2)
  ellipse(20, 14, 4, 5, 2)
  rect(11, 14, 2, 3, 6)
  rect(20, 14, 2, 3, 6)
  rect(9, 18, 3, 1, 13)
  rect(21, 18, 3, 1, 13)
  polygon(
    [
      [13, 18],
      [19, 18],
      [16, 21],
    ],
    8,
  )
  rect(7, 28, 7, 2, 24)
  rect(18, 28, 7, 2, 24)
  rect(8, 22, 16, 3, 31)
  rect(21, 24, 3, 4, 31)
  rect(8, 22, 16, 1, 29)
})

export const TEMPLATES: Template[] = [
  {
    id: 'fox',
    name: '森林小狐狸',
    category: '可爱动物',
    description: '暖橙色的小伙伴，把秋日的温柔拼进日常。',
    background: '#f8ecdc',
    pattern: fox,
  },
  {
    id: 'bunny',
    name: '奶油小兔',
    category: '可爱动物',
    description: '长耳朵、草莓脸颊，还有一枚薄荷绿蝴蝶结。',
    background: '#f5e7ec',
    pattern: bunny,
  },
  {
    id: 'cat',
    name: '奶茶猫咪',
    category: '可爱动物',
    description: '安安静静坐好，等一杯暖暖的午后奶茶。',
    background: '#f1e9dc',
    pattern: cat,
  },
  {
    id: 'mushroom',
    name: '蘑菇小屋',
    category: '自然灵感',
    description: '红帽子藏着森林里的小小童话。',
    background: '#eaf0e3',
    pattern: mushroom,
  },
  {
    id: 'flower',
    name: '一朵好心情',
    category: '自然灵感',
    description: '把软粉花瓣和明亮花心，送给今天的自己。',
    background: '#f6ebd5',
    pattern: flower,
  },
  {
    id: 'coffee',
    name: '午后拿铁',
    category: '美味日常',
    description: '一杯冒着热气的咖啡，让手作时间慢下来。',
    background: '#e8f0ed',
    pattern: coffee,
  },
  {
    id: 'planet',
    name: '糖果星球',
    category: '奇妙宇宙',
    description: '带着金色星环，去一颗薰衣草色的星球。',
    background: '#eee9f5',
    pattern: planet,
  },
  {
    id: 'heart',
    name: '给你一颗心',
    category: '心意礼物',
    description: '一颗会微笑的桃粉爱心，小小心意刚刚好。',
    background: '#fae7e7',
    pattern: heart,
  },
  {
    id: 'strawberry',
    name: '草莓季节',
    category: '美味日常',
    description: '阳光、绿叶和一颗熟透的草莓。',
    background: '#f5ecdf',
    pattern: strawberry,
  },
  {
    id: 'penguin',
    name: '围巾小企鹅',
    category: '可爱动物',
    description: '围上薄荷绿围巾，摇摇摆摆走进冬天。',
    background: '#e5eef4',
    pattern: penguin,
  },
]

export const TEMPLATE_ATTRIBUTION =
  'Pixel Beads 原创像素图案，使用本项目 Studio 色板；未使用第三方角色、照片或图纸。'
