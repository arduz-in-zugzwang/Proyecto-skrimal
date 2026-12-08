import { useCallback, useLayoutEffect, useRef, useState } from 'react'
import type { CurriculumPrerequisite, CurriculumSemester } from '../../../types/curriculum'
import { CourseCard } from './CourseCard'

interface CurriculumBoardProps {
  semesters: CurriculumSemester[]
  prerequisites: CurriculumPrerequisite[]
}

interface Rect {
  left: number
  top: number
  right: number
  bottom: number
}

interface Point {
  x: number
  y: number
}

interface Route {
  id: number
  path: string
}

interface HeapItem {
  x: number
  y: number
  direction: number
  cost: number
  priority: number
  key: string
}

const GRID_SIZE = 10
const CARD_CLEARANCE = 10
const DIRECTIONS = [
  { x: 1, y: 0 },
  { x: 0, y: 1 },
  { x: -1, y: 0 },
  { x: 0, y: -1 },
]

class MinHeap {
  private items: HeapItem[] = []

  push(item: HeapItem) {
    this.items.push(item)
    let index = this.items.length - 1
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2)
      if (this.items[parent].priority <= item.priority) break
      this.items[index] = this.items[parent]
      index = parent
    }
    this.items[index] = item
  }

  pop(): HeapItem | undefined {
    if (!this.items.length) return undefined
    const first = this.items[0]
    const last = this.items.pop()
    if (this.items.length && last) {
      let index = 0
      while (true) {
        const left = index * 2 + 1
        const right = left + 1
        if (left >= this.items.length) break
        let child = left
        if (right < this.items.length && this.items[right].priority < this.items[left].priority) child = right
        if (this.items[child].priority >= last.priority) break
        this.items[index] = this.items[child]
        index = child
      }
      this.items[index] = last
    }
    return first
  }

  get length() { return this.items.length }
}

function stateKey(x: number, y: number, direction: number) {
  return `${x},${y},${direction}`
}

function cellKey(x: number, y: number) {
  return `${x},${y}`
}

function createBlockedCells(rectangles: Rect[]) {
  const blocked = new Set<string>()
  for (const rectangle of rectangles) {
    const left = rectangle.left - CARD_CLEARANCE
    const right = rectangle.right + CARD_CLEARANCE
    const top = rectangle.top - CARD_CLEARANCE
    const bottom = rectangle.bottom + CARD_CLEARANCE
    const minX = Math.floor(left / GRID_SIZE)
    const maxX = Math.ceil(right / GRID_SIZE)
    const minY = Math.floor(top / GRID_SIZE)
    const maxY = Math.ceil(bottom / GRID_SIZE)
    for (let x = minX; x <= maxX; x += 1) {
      for (let y = minY; y <= maxY; y += 1) {
        const centerX = x * GRID_SIZE + GRID_SIZE / 2
        const centerY = y * GRID_SIZE + GRID_SIZE / 2
        if (centerX >= left && centerX <= right && centerY >= top && centerY <= bottom) {
          blocked.add(cellKey(x, y))
        }
      }
    }
  }
  return blocked
}

function findOrthogonalPath(start: Point, end: Point, blocked: Set<string>, reserved: Set<string>, width: number, height: number) {
  const startX = Math.ceil((start.x - GRID_SIZE / 2) / GRID_SIZE)
  const startY = Math.round((start.y - GRID_SIZE / 2) / GRID_SIZE)
  const endX = Math.floor((end.x - GRID_SIZE / 2) / GRID_SIZE)
  const endY = Math.round((end.y - GRID_SIZE / 2) / GRID_SIZE)
  const startCell = cellKey(startX, startY)
  const endCell = cellKey(endX, endY)

  const maxX = Math.ceil(width / GRID_SIZE)
  const maxY = Math.ceil(height / GRID_SIZE)
  const heap = new MinHeap()
  const startKey = stateKey(startX, startY, -1)
  const costs = new Map<string, number>([[startKey, 0]])
  const parents = new Map<string, string>()
  const positions = new Map<string, { x: number; y: number }>([[startKey, { x: startX, y: startY }]])
  heap.push({
    x: startX, y: startY, direction: -1, cost: 0,
    priority: Math.abs(endX - startX) + Math.abs(endY - startY), key: startKey,
  })

  let finalKey: string | null = null
  let visited = 0
  while (heap.length && visited < 50000) {
    const current = heap.pop()
    if (!current) break
    if (current.cost !== costs.get(current.key)) continue
    visited += 1
    if (current.x === endX && current.y === endY) {
      finalKey = current.key
      break
    }

    for (let direction = 0; direction < DIRECTIONS.length; direction += 1) {
      const nextX = current.x + DIRECTIONS[direction].x
      const nextY = current.y + DIRECTIONS[direction].y
      if (nextX < 0 || nextY < 0 || nextX > maxX || nextY > maxY) continue
      const nextCell = cellKey(nextX, nextY)
      if (blocked.has(nextCell) && nextCell !== startCell && nextCell !== endCell) continue

      const turnCost = current.direction !== -1 && current.direction !== direction ? 2.5 : 0
      const overlapCost = reserved.has(nextCell) ? 5 : 0
      const nextCost = current.cost + 1 + turnCost + overlapCost
      const nextKey = stateKey(nextX, nextY, direction)
      if (nextCost >= (costs.get(nextKey) ?? Number.POSITIVE_INFINITY)) continue

      costs.set(nextKey, nextCost)
      parents.set(nextKey, current.key)
      positions.set(nextKey, { x: nextX, y: nextY })
      const heuristic = Math.abs(endX - nextX) + Math.abs(endY - nextY)
      heap.push({
        x: nextX, y: nextY, direction, cost: nextCost,
        priority: nextCost + heuristic, key: nextKey,
      })
    }
  }

  if (!finalKey) return null
  const cells: Point[] = []
  let cursor: string | undefined = finalKey
  while (cursor) {
    const position = positions.get(cursor)
    if (position) cells.push({
      x: position.x * GRID_SIZE + GRID_SIZE / 2,
      y: position.y * GRID_SIZE + GRID_SIZE / 2,
    })
    cursor = parents.get(cursor)
  }
  cells.reverse()
  for (const point of cells) reserved.add(cellKey(Math.floor(point.x / GRID_SIZE), Math.floor(point.y / GRID_SIZE)))
  return cells
}

function simplifyPoints(points: Point[]) {
  const unique = points.filter((point, index) => index === 0 ||
    point.x !== points[index - 1].x || point.y !== points[index - 1].y)
  return unique.filter((point, index) => {
    if (index === 0 || index === unique.length - 1) return true
    const previous = unique[index - 1]
    const next = unique[index + 1]
    return !((previous.x === point.x && point.x === next.x) ||
      (previous.y === point.y && point.y === next.y))
  })
}

function toSvgPath(points: Point[]) {
  return simplifyPoints(points).map((point, index) =>
    `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`,
  ).join(' ')
}

function createRoutes(
  prerequisites: CurriculumPrerequisite[],
  cardRects: Map<number, Rect>,
  width: number,
  height: number,
): Route[] {
  const rectangles = [...cardRects.values()]
  const blocked = createBlockedCells(rectangles)
  const reserved = new Set<string>()
  const routes: Route[] = []
  const outgoingCounts = new Map<number, number>()
  const incomingCounts = new Map<number, number>()
  const outgoingIndexes = new Map<number, number>()
  const incomingIndexes = new Map<number, number>()

  for (const prerequisite of prerequisites) {
    outgoingCounts.set(prerequisite.materia_predecesora_id,
      (outgoingCounts.get(prerequisite.materia_predecesora_id) ?? 0) + 1)
    incomingCounts.set(prerequisite.materia_dependiente_id,
      (incomingCounts.get(prerequisite.materia_dependiente_id) ?? 0) + 1)
  }

  const portOffset = (index: number, count: number, cardHeight: number) => {
    const spacing = Math.min(8, (cardHeight - 18) / Math.max(1, count - 1))
    return (index - (count - 1) / 2) * spacing
  }

  for (const prerequisite of prerequisites) {
    const predecessor = cardRects.get(prerequisite.materia_predecesora_id)
    const dependent = cardRects.get(prerequisite.materia_dependiente_id)
    if (!predecessor || !dependent || predecessor.left >= dependent.left) continue

    const sourceIndex = outgoingIndexes.get(prerequisite.materia_predecesora_id) ?? 0
    const targetIndex = incomingIndexes.get(prerequisite.materia_dependiente_id) ?? 0
    outgoingIndexes.set(prerequisite.materia_predecesora_id, sourceIndex + 1)
    incomingIndexes.set(prerequisite.materia_dependiente_id, targetIndex + 1)
    const sourceY = (predecessor.top + predecessor.bottom) / 2 + portOffset(
      sourceIndex, outgoingCounts.get(prerequisite.materia_predecesora_id) ?? 1,
      predecessor.bottom - predecessor.top,
    )
    const targetY = (dependent.top + dependent.bottom) / 2 + portOffset(
      targetIndex, incomingCounts.get(prerequisite.materia_dependiente_id) ?? 1,
      dependent.bottom - dependent.top,
    )
    // Los puertos quedan separados de ambos cuadraditos; la punta de flecha
    // termina antes del borde de la materia dependiente.
    const start = { x: predecessor.right + 7, y: sourceY }
    const end = { x: dependent.left - 13, y: targetY }
    const gridStartX = Math.ceil((start.x - GRID_SIZE / 2) / GRID_SIZE) * GRID_SIZE + GRID_SIZE / 2
    const gridEndX = Math.floor((end.x - GRID_SIZE / 2) / GRID_SIZE) * GRID_SIZE + GRID_SIZE / 2
    const gridStartY = Math.round((sourceY - GRID_SIZE / 2) / GRID_SIZE) * GRID_SIZE + GRID_SIZE / 2
    const gridEndY = Math.round((targetY - GRID_SIZE / 2) / GRID_SIZE) * GRID_SIZE + GRID_SIZE / 2
    const gridStart = { x: gridStartX, y: gridStartY }
    const gridEnd = { x: gridEndX, y: gridEndY }
    const path = findOrthogonalPath(start, end, blocked, reserved, width, height)

    if (path?.length) {
      const points = [
        start,
        { x: gridStart.x, y: sourceY },
        gridStart,
        ...path,
        { x: gridEnd.x, y: targetY },
        end,
      ]
      routes.push({ id: prerequisite.id, path: toSvgPath(points) })
    } else {
      // Respaldo por el carril superior: permanece fuera del área de tarjetas.
      const topLane = 7 + (routes.length % 4) * 3
      routes.push({ id: prerequisite.id, path: toSvgPath([
        start,
        { x: gridStart.x, y: sourceY },
        { x: gridStart.x, y: topLane },
        { x: gridEnd.x, y: topLane },
        { x: gridEnd.x, y: targetY },
        end,
      ]) })
    }
  }
  return routes
}

export function CurriculumBoard({ semesters, prerequisites }: CurriculumBoardProps) {
  const boardRef = useRef<HTMLDivElement>(null)
  const cardElements = useRef(new Map<number, HTMLButtonElement>())
  const [routes, setRoutes] = useState<Route[]>([])
  const [selectedCourseId, setSelectedCourseId] = useState<number | null>(null)

  const registerElement = useCallback((courseId: number, element: HTMLButtonElement | null) => {
    if (element) cardElements.current.set(courseId, element)
    else cardElements.current.delete(courseId)
  }, [])

  useLayoutEffect(() => {
    const board = boardRef.current
    if (!board) return
    let frame = 0

    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const boardRect = board.getBoundingClientRect()
        const rects = new Map<number, Rect>()
        cardElements.current.forEach((element, id) => {
          const rect = element.getBoundingClientRect()
          rects.set(id, {
            left: rect.left - boardRect.left,
            top: rect.top - boardRect.top,
            right: rect.right - boardRect.left,
            bottom: rect.bottom - boardRect.top,
          })
        })
        setRoutes(createRoutes(prerequisites, rects, board.scrollWidth, board.scrollHeight))
      })
    }

    const observer = new ResizeObserver(measure)
    observer.observe(board)
    cardElements.current.forEach(element => observer.observe(element))
    window.addEventListener('resize', measure)
    measure()

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [semesters, prerequisites])

  const totalCourses = semesters.reduce((total, semester) => total + semester.materias.length, 0)

  return <div className="curriculum-board-viewport" role="region" tabIndex={0} aria-label="Malla curricular desplazable horizontalmente">
    {totalCourses === 0 ? <p className="curriculum-empty">Esta malla todavía no tiene materias cargadas.</p> :
      <div className="curriculum-board" ref={boardRef}>
        <svg
          className="curriculum-prerequisite-layer"
          width="100%"
          height="100%"
          aria-hidden="true"
        >
          <defs>
            <marker id="curriculum-arrowhead" markerWidth="8" markerHeight="8" refX="6" refY="3" orient="auto" markerUnits="strokeWidth">
              <path d="M0,0 L0,6 L7,3 z" fill="#697681" />
            </marker>
          </defs>
          {routes.map(route => <path
            key={route.id}
            d={route.path}
            fill="none"
            stroke="#697681"
            strokeWidth="1.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            markerEnd="url(#curriculum-arrowhead)"
          />)}
        </svg>
        <div className="semester-columns">
          {semesters.map(semester => <section className="semester-column" key={semester.id}>
            <h3 className="semester-heading">Semestre {semester.numero}</h3>
            <div className="semester-courses">
              {semester.materias.map(course => <CourseCard
                key={course.id}
                course={course}
                selected={selectedCourseId === course.id}
                onSelect={setSelectedCourseId}
                registerElement={registerElement}
              />)}
            </div>
          </section>)}
        </div>
      </div>}
  </div>
}
