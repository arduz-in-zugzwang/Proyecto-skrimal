
import {
  useCallback,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react'
import type { CourseDetail, CurriculumPrerequisite, CurriculumSemester } from '../../../types/curriculum'
import { getAreaColor } from '../utils/areaColors'
import { CourseCard, type BoardCourse } from './CourseCard'
import { CourseDetailDialog } from './CourseDetailDialog'

export interface CourseDetailContext {
  userId: number
  activeCode: string
  readOnly?: boolean
  renderSimulation?: (detail: CourseDetail) => ReactNode
}

interface CurriculumBoardProps {
  semesters: (Omit<CurriculumSemester, 'materias'> & { materias: BoardCourse[] })[]
  detailContext?: CourseDetailContext
  prerequisites: CurriculumPrerequisite[]
  onSelectCourse?: (courseId: number) => void
  canDragCourse?: (courseId: number) => boolean
  onMoveCourse?: (courseId: number, semester: number) => void
  toolbarStart?: ReactNode
  semesterSummary?: (semester: number) => ReactNode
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
  color: string
}

interface HeapItem {
  x: number
  y: number
  direction: number
  cost: number
  priority: number
  key: string
}

interface BoardSize {
  width: number
  height: number
  viewportWidth: number
}

interface ZoomAnchor {
  previousZoom: number
  x: number
  y: number
  scrollLeft: number
  scrollTop: number
}

interface PanState {
  pointerId: number
  startX: number
  startY: number
  scrollLeft: number
  scrollTop: number
  moved: boolean
}

// La cuadrícula fina permite utilizar los huecos estrechos entre tarjetas.
const GRID_SIZE = 6
const CARD_CLEARANCE = 3.5
const TURN_COST = 3.5
const RESERVED_PATH_COST = 12
const MAX_VISITED_CELLS = 80000
const MIN_ZOOM = 0.55
const MAX_ZOOM = 1.8
const ZOOM_STEP = 0.1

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
        if (right < this.items.length && this.items[right].priority < this.items[left].priority) {
          child = right
        }
        if (this.items[child].priority >= last.priority) break

        this.items[index] = this.items[child]
        index = child
      }
      this.items[index] = last
    }

    return first
  }

  get length() {
    return this.items.length
  }
}

function stateKey(x: number, y: number, direction: number) {
  return `${x},${y},${direction}`
}

function cellKey(x: number, y: number) {
  return `${x},${y}`
}

/** Marca como ocupados los rectángulos de las materias más un margen de seguridad. */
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

/**
 * Busca un recorrido ortogonal de bajo costo. Los obstáculos incluyen un
 * margen alrededor de cada tarjeta, por lo que las líneas pasan por los
 * canales libres y no rozan los cuadrados de las materias.
 */
function findOrthogonalPath(
  start: Point,
  end: Point,
  blocked: Set<string>,
  reserved: Set<string>,
  width: number,
  height: number,
) {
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
  const positions = new Map<string, Point>([[startKey, { x: startX, y: startY }]])

  heap.push({
    x: startX,
    y: startY,
    direction: -1,
    cost: 0,
    priority: Math.abs(endX - startX) + Math.abs(endY - startY),
    key: startKey,
  })

  let finalKey: string | null = null
  let visited = 0

  while (heap.length && visited < MAX_VISITED_CELLS) {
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

      const changedDirection = current.direction !== -1 && current.direction !== direction
      const turnCost = changedDirection ? TURN_COST : 0
      const overlapCost = reserved.has(nextCell) ? RESERVED_PATH_COST : 0

      // Evita preferir los bordes extremos cuando existe un canal interior.
      const edgeCost = nextY <= 2 || nextY >= maxY - 2 ? 2 : 0
      const nextCost = current.cost + 1 + turnCost + overlapCost + edgeCost
      const nextKey = stateKey(nextX, nextY, direction)

      if (nextCost >= (costs.get(nextKey) ?? Number.POSITIVE_INFINITY)) continue

      costs.set(nextKey, nextCost)
      parents.set(nextKey, current.key)
      positions.set(nextKey, { x: nextX, y: nextY })

      const heuristic = Math.abs(endX - nextX) + Math.abs(endY - nextY)
      heap.push({
        x: nextX,
        y: nextY,
        direction,
        cost: nextCost,
        priority: nextCost + heuristic,
        key: nextKey,
      })
    }
  }

  if (!finalKey) return null

  const cells: Point[] = []
  let cursor: string | undefined = finalKey

  while (cursor) {
    const position = positions.get(cursor)
    if (position) {
      cells.push({
        x: position.x * GRID_SIZE + GRID_SIZE / 2,
        y: position.y * GRID_SIZE + GRID_SIZE / 2,
      })
    }
    cursor = parents.get(cursor)
  }

  cells.reverse()

  for (const point of cells) {
    reserved.add(cellKey(
      Math.floor(point.x / GRID_SIZE),
      Math.floor(point.y / GRID_SIZE),
    ))
  }

  return cells
}

/** Elimina puntos repetidos y puntos intermedios de una misma línea recta. */
function simplifyPoints(points: Point[]) {
  const unique = points.filter((point, index) => index === 0 ||
    point.x !== points[index - 1].x || point.y !== points[index - 1].y)

  return unique.filter((point, index) => {
    if (index === 0 || index === unique.length - 1) return true

    const previous = unique[index - 1]
    const next = unique[index + 1]

    return !(
      (previous.x === point.x && point.x === next.x) ||
      (previous.y === point.y && point.y === next.y)
    )
  })
}

/** Genera un SVG limpio con segmentos rectos y esquinas redondeadas por stroke-linejoin. */
function toSvgPath(points: Point[]) {
  return simplifyPoints(points).map((point, index) =>
    `${index === 0 ? 'M' : 'L'} ${point.x.toFixed(1)} ${point.y.toFixed(1)}`,
  ).join(' ')
}

function createRoutes(
  prerequisites: CurriculumPrerequisite[],
  cardRects: Map<number, Rect>,
  courseColors: Map<number, string>,
  semesterIndexByCourse: Map<number, number>,
  width: number,
  height: number,
): Route[] {
  const blocked = createBlockedCells([...cardRects.values()])
  const reserved = new Set<string>()
  const routes: Route[] = []
  const outgoing = new Map<number, CurriculumPrerequisite[]>()
  const incoming = new Map<number, CurriculumPrerequisite[]>()
  const directGroups = new Map<string, CurriculumPrerequisite[]>()
  const directLane = new Map<number, { index: number; count: number }>()

  const centerY = (rect: Rect) => (rect.top + rect.bottom) / 2

  // Agrupa conexiones por materia de origen y destino para distribuir
  // las entradas y salidas a lo largo del borde de cada tarjeta.
  for (const prerequisite of prerequisites) {
    const sourceId = prerequisite.materia_predecesora_id
    const targetId = prerequisite.materia_dependiente_id

    const outgoingItems = outgoing.get(sourceId) ?? []
    outgoingItems.push(prerequisite)
    outgoing.set(sourceId, outgoingItems)

    const incomingItems = incoming.get(targetId) ?? []
    incomingItems.push(prerequisite)
    incoming.set(targetId, incomingItems)

    const sourceSemester = semesterIndexByCourse.get(sourceId)
    const targetSemester = semesterIndexByCourse.get(targetId)
    if (sourceSemester !== undefined && targetSemester === sourceSemester + 1) {
      const key = `${sourceSemester}:${targetSemester}`
      const group = directGroups.get(key) ?? []
      group.push(prerequisite)
      directGroups.set(key, group)
    }
  }

  // Ordena las conexiones de cada tarjeta por la posición vertical de
  // la tarjeta opuesta. Así las líneas entran y salen de forma ordenada.
  const sortByOtherCard = (
    items: CurriculumPrerequisite[],
    otherId: (item: CurriculumPrerequisite) => number,
  ) => items.sort((a, b) => {
    const rectA = cardRects.get(otherId(a))
    const rectB = cardRects.get(otherId(b))
    if (!rectA || !rectB) return a.id - b.id
    return centerY(rectA) - centerY(rectB) || a.id - b.id
  })

  outgoing.forEach(items => sortByOtherCard(items, item => item.materia_dependiente_id))
  incoming.forEach(items => sortByOtherCard(items, item => item.materia_predecesora_id))

  // Para materias de semestres consecutivos, cada flecha recibe un carril
  // propio dentro del espacio entre las dos columnas.
  directGroups.forEach(items => {
    items.sort((a, b) => {
      const sourceA = cardRects.get(a.materia_predecesora_id)
      const sourceB = cardRects.get(b.materia_predecesora_id)
      const targetA = cardRects.get(a.materia_dependiente_id)
      const targetB = cardRects.get(b.materia_dependiente_id)
      if (!sourceA || !sourceB || !targetA || !targetB) return a.id - b.id
      return centerY(sourceA) - centerY(sourceB) || centerY(targetA) - centerY(targetB) || a.id - b.id
    })
    items.forEach((item, index) => directLane.set(item.id, { index, count: items.length }))
  })

  const portY = (rect: Rect, index: number, count: number) => {
    if (count <= 1) return centerY(rect)
    const usableHeight = Math.max(12, rect.bottom - rect.top - 20)
    const spacing = Math.min(8, usableHeight / (count - 1))
    return centerY(rect) + (index - (count - 1) / 2) * spacing
  }

  // Calcula primero las conexiones largas para que A* reserve los canales
  // disponibles antes de dibujar conexiones más cortas.
  const ordered = [...prerequisites].sort((a, b) => {
    const sourceA = cardRects.get(a.materia_predecesora_id)
    const targetA = cardRects.get(a.materia_dependiente_id)
    const sourceB = cardRects.get(b.materia_predecesora_id)
    const targetB = cardRects.get(b.materia_dependiente_id)
    if (!sourceA || !targetA || !sourceB || !targetB) return a.id - b.id
    const distanceA = targetA.left - sourceA.right
    const distanceB = targetB.left - sourceB.right
    return distanceB - distanceA || a.id - b.id
  })

  for (const prerequisite of ordered) {
    const sourceId = prerequisite.materia_predecesora_id
    const targetId = prerequisite.materia_dependiente_id
    const source = cardRects.get(sourceId)
    const target = cardRects.get(targetId)
    if (!source || !target || sourceId === targetId) continue

    const sourceItems = outgoing.get(sourceId) ?? []
    const targetItems = incoming.get(targetId) ?? []
    const sourceIndex = sourceItems.findIndex(item => item.id === prerequisite.id)
    const targetIndex = targetItems.findIndex(item => item.id === prerequisite.id)
    const sourceY = portY(source, Math.max(0, sourceIndex), sourceItems.length)
    const targetY = portY(target, Math.max(0, targetIndex), targetItems.length)

    // El extremo de llegada queda ligeramente antes del borde de la tarjeta:
    // la punta de la flecha señala la materia sin tocar ni cubrir el cuadrado.
    const start = { x: source.right, y: sourceY }
    const end = { x: target.left - 2, y: targetY }
    const lane = directLane.get(prerequisite.id)
    let points: Point[] | null = null

    if (lane) {
      const gapLeft = source.right + 5
      const gapRight = target.left - 7
      const gapWidth = gapRight - gapLeft
      const laneSpacing = gapWidth / (lane.count + 1)

      // Solo se usa el recorrido directo si hay espacio suficiente para
      // separar las líneas. Si el hueco es demasiado estrecho, A* resuelve.
      if (laneSpacing >= 4) {
        const laneX = gapLeft + (lane.index + 1) * laneSpacing
        points = [
          start,
          { x: laneX, y: sourceY },
          { x: laneX, y: targetY },
          end,
        ]
      }
    }

    // Para conexiones que saltan uno o más semestres, o cuando el hueco
    // entre columnas es estrecho, se busca una ruta ortogonal libre con A*.
    if (!points) {
      const routeStart = { x: source.right + 5, y: sourceY }
      const routeEnd = { x: target.left - 7, y: targetY }
      const path = findOrthogonalPath(
        routeStart,
        routeEnd,
        blocked,
        reserved,
        width,
        height,
      )

      if (path?.length) {
        const first = path[0]
        const last = path[path.length - 1]

        // Une los bordes de las tarjetas con la cuadrícula mediante tramos
        // horizontales y verticales. Así nunca aparecen diagonales accidentales.
        points = [
          start,
          { x: first.x, y: sourceY },
          ...path,
          { x: last.x, y: targetY },
          end,
        ]
      } else {
        // Último recurso: dos canales verticales y uno horizontal inferior.
        // Todos los puntos comparten X o Y con el siguiente.
        const bottomLane = Math.max(8, height - 14 - (routes.length % 6) * 7)
        points = [
          start,
          routeStart,
          { x: routeStart.x, y: bottomLane },
          { x: routeEnd.x, y: bottomLane },
          routeEnd,
          end,
        ]
      }
    }

    routes.push({
      id: prerequisite.id,
      path: toSvgPath(points),
      // El color de la flecha siempre es el de la materia prerrequisito.
      color: courseColors.get(sourceId) ?? '#697681',
    })
  }

  return routes
}

export function CurriculumBoard({
  semesters, prerequisites, detailContext, onSelectCourse, canDragCourse, onMoveCourse, toolbarStart, semesterSummary,
}: CurriculumBoardProps) {
  const viewportRef = useRef<HTMLDivElement>(null)
  const boardRef = useRef<HTMLDivElement>(null)
  const cardElements = useRef(new Map<number, HTMLButtonElement>())
  const zoomRef = useRef(1)
  const zoomAnchorRef = useRef<ZoomAnchor | null>(null)
  const panRef = useRef<PanState | null>(null)
  const draggedCourseRef = useRef<number | null>(null)
  const suppressClickRef = useRef(false)
  const markerPrefix = useId().replace(/:/g, '')

  const [routes, setRoutes] = useState<Route[]>([])
  const [selection, setSelection] = useState<{ id: number; showDetail: boolean } | null>(null)
  const detailCourse = !selection?.showDetail ? undefined :
    semesters.flatMap(semester => semester.materias).find(course => course.id === selection.id)
  const [zoom, setZoom] = useState(1)
  const [isPanning, setIsPanning] = useState(false)
  const [dropSemester, setDropSemester] = useState<number | null>(null)
  const [boardSize, setBoardSize] = useState<BoardSize>({ width: 0, height: 0, viewportWidth: 0 })

  const courseColors = useMemo(() => {
    const colors = new Map<number, string>()
    semesters.forEach(semester => {
      semester.materias.forEach(course => {
        colors.set(course.id, getAreaColor(course.area.nombre))
      })
    })
    return colors
  }, [semesters])

  const semesterIndexByCourse = useMemo(() => {
    const indexes = new Map<number, number>()
    semesters.forEach(semester => {
      semester.materias.forEach(course => indexes.set(course.id, semester.numero))
    })
    return indexes
  }, [semesters])

  const registerElement = useCallback((courseId: number, element: HTMLButtonElement | null) => {
    if (element) cardElements.current.set(courseId, element)
    else cardElements.current.delete(courseId)
  }, [])

  const changeZoom = useCallback((requestedZoom: number, clientX?: number, clientY?: number) => {
    const viewport = viewportRef.current
    if (!viewport) return

    const previousZoom = zoomRef.current
    const nextZoom = Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, requestedZoom))
    if (Math.abs(nextZoom - previousZoom) < 0.001) return

    const viewportRect = viewport.getBoundingClientRect()
    const anchorX = clientX === undefined ? viewport.clientWidth / 2 : clientX - viewportRect.left
    const anchorY = clientY === undefined ? viewport.clientHeight / 2 : clientY - viewportRect.top

    zoomAnchorRef.current = {
      previousZoom,
      x: anchorX,
      y: anchorY,
      scrollLeft: viewport.scrollLeft,
      scrollTop: viewport.scrollTop,
    }

    zoomRef.current = nextZoom
    setZoom(nextZoom)
  }, [])

  // Mantiene el punto bajo el cursor en el mismo lugar al acercar o alejar.
  useLayoutEffect(() => {
    const viewport = viewportRef.current
    const anchor = zoomAnchorRef.current
    if (!viewport || !anchor) return

    const ratio = zoom / anchor.previousZoom
    viewport.scrollLeft = Math.max(0, (anchor.scrollLeft + anchor.x) * ratio - anchor.x)
    viewport.scrollTop = Math.max(0, (anchor.scrollTop + anchor.y) * ratio - anchor.y)
    zoomAnchorRef.current = null
  }, [zoom])

  useLayoutEffect(() => {
    const viewport = viewportRef.current
    if (!viewport) return

    function handleWheel(event: WheelEvent) {
      // Shift + rueda queda disponible para el desplazamiento horizontal nativo.
      if (event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return
      event.preventDefault()
      const factor = Math.exp(-event.deltaY * 0.0015)
      changeZoom(zoomRef.current * factor, event.clientX, event.clientY)
    }

    viewport.addEventListener('wheel', handleWheel, { passive: false })
    return () => viewport.removeEventListener('wheel', handleWheel)
  }, [changeZoom])

  const handlePointerDown = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    if (event.button !== 0 || !event.isPrimary) return

    const viewport = viewportRef.current
    if (!viewport) return

    // Un nuevo gesto siempre habilita los clics normales.
    suppressClickRef.current = false
    if (onMoveCourse && event.target instanceof Element && event.target.closest('[data-course-card]')) return

    // No capturamos el puntero todavía: si el usuario solo hace clic en una
    // materia, el botón recibe su clic normalmente.
    panRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: viewport.scrollLeft,
      scrollTop: viewport.scrollTop,
      moved: false,
    }
  }, [onMoveCourse])

  const handlePointerMove = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const pan = panRef.current
    const viewport = viewportRef.current
    if (!pan || !viewport || pan.pointerId !== event.pointerId) return

    const deltaX = event.clientX - pan.startX
    const deltaY = event.clientY - pan.startY

    if (!pan.moved && Math.abs(deltaX) + Math.abs(deltaY) < 5) return

    if (!pan.moved) {
      pan.moved = true
      setIsPanning(true)

      // Capturamos solo después de detectar movimiento real. Esto conserva
      // el clic de las materias cuando el usuario no está arrastrando.
      viewport.setPointerCapture(event.pointerId)
      window.getSelection()?.removeAllRanges()
    }

    event.preventDefault()
    window.getSelection()?.removeAllRanges()
    viewport.scrollLeft = pan.scrollLeft - deltaX
    viewport.scrollTop = pan.scrollTop - deltaY
  }, [])

  const finishPan = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const viewport = viewportRef.current
    const pan = panRef.current

    if (pan?.moved) {
      // Si el navegador sintetiza un click al terminar el arrastre, lo
      // bloqueamos para que no se abra accidentalmente una materia.
      suppressClickRef.current = true
    }

    if (viewport?.hasPointerCapture(event.pointerId)) {
      viewport.releasePointerCapture(event.pointerId)
    }

    panRef.current = null
    setIsPanning(false)
  }, [])

  const handleClickCapture = useCallback((event: ReactMouseEvent<HTMLDivElement>) => {
    if (!suppressClickRef.current || event.detail === 0) return

    suppressClickRef.current = false
    event.preventDefault()
    event.stopPropagation()
  }, [])

  useLayoutEffect(() => {
    const board = boardRef.current
    const viewport = viewportRef.current
    if (!board || !viewport) return

    let frame = 0

    const measure = () => {
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => {
        const scale = zoomRef.current || 1
        const boardRect = board.getBoundingClientRect()
        const rects = new Map<number, Rect>()

        cardElements.current.forEach((element, id) => {
          const rect = element.getBoundingClientRect()
          rects.set(id, {
            left: (rect.left - boardRect.left) / scale,
            top: (rect.top - boardRect.top) / scale,
            right: (rect.right - boardRect.left) / scale,
            bottom: (rect.bottom - boardRect.top) / scale,
          })
        })

        const width = Math.max(board.offsetWidth, board.scrollWidth)
        const height = Math.max(board.offsetHeight, board.scrollHeight)
        setBoardSize(previous => (
          Math.abs(previous.width - width) < 1 &&
          Math.abs(previous.height - height) < 1 &&
          Math.abs(previous.viewportWidth - viewport.clientWidth) < 1
            ? previous
            : { width, height, viewportWidth: viewport.clientWidth }
        ))

        setRoutes(createRoutes(
          prerequisites,
          rects,
          courseColors,
          semesterIndexByCourse,
          width,
          height,
        ))
      })
    }

    const observer = new ResizeObserver(measure)
    observer.observe(board)
    observer.observe(viewport)
    cardElements.current.forEach(element => observer.observe(element))
    window.addEventListener('resize', measure)
    measure()

    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
      window.removeEventListener('resize', measure)
    }
  }, [semesters, prerequisites, courseColors, semesterIndexByCourse, zoom])

  const totalCourses = semesters.reduce((total, semester) => total + semester.materias.length, 0)
  const stageWidth = boardSize.width
    ? Math.max(boardSize.width * zoom, boardSize.viewportWidth)
    : '100%'
  const stageHeight = boardSize.height
    ? Math.max(boardSize.height * zoom, 224)
    : '14rem'

  function finishCourseDrag() {
    draggedCourseRef.current = null
    setDropSemester(null)
  }

  const gestureHint = onMoveCourse
    ? 'Arrastra una materia para cambiarla de semestre o el fondo para desplazar la malla.'
    : 'Arrastra para desplazar la malla.'

  return <>
    <div className="curriculum-zoom-toolbar" role="group" aria-label="Controles de la malla">
      {toolbarStart}
      <span className="curriculum-zoom-label">Zoom</span>
      <button
        type="button"
        className="curriculum-zoom-button"
        aria-label="Alejar la malla"
        title="Alejar"
        disabled={zoom <= MIN_ZOOM + 0.001}
        onClick={() => changeZoom(zoomRef.current - ZOOM_STEP)}
      >−</button>
      <output className="curriculum-zoom-value" aria-live="polite">{Math.round(zoom * 100)}%</output>
      <button
        type="button"
        className="curriculum-zoom-button"
        aria-label="Acercar la malla"
        title="Acercar"
        disabled={zoom >= MAX_ZOOM - 0.001}
        onClick={() => changeZoom(zoomRef.current + ZOOM_STEP)}
      >+</button>
      <button
        type="button"
        className="curriculum-zoom-reset"
        onClick={() => changeZoom(1)}
        disabled={Math.abs(zoom - 1) < 0.001}
      >100%</button>
      <span className="curriculum-zoom-hint" aria-live="polite">Usa la rueda para hacer zoom. {gestureHint}</span>
    </div>

    <div
      ref={viewportRef}
      className={`curriculum-board-viewport${isPanning ? ' is-panning' : ''}`}
      role="region"
      tabIndex={0}
      aria-label="Malla curricular"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={finishPan}
      onPointerCancel={finishPan}
      onClickCapture={handleClickCapture}
      onDragStart={event => { if (draggedCourseRef.current === null) event.preventDefault() }}
    >
      {totalCourses === 0 ? <p className="curriculum-empty">Esta malla todavía no tiene materias cargadas.</p> :
        <div
          className="curriculum-board-stage"
          style={{ width: stageWidth, height: stageHeight }}
        >
          <div
            className="curriculum-board"
            ref={boardRef}
            style={{ transform: `scale(${zoom})` }}
          >
            <svg
              className="curriculum-prerequisite-layer"
              width="100%"
              height="100%"
              aria-hidden="true"
              shapeRendering="geometricPrecision"
            >
              <defs>
                {routes.map(route => <marker
                  key={route.id}
                  id={`${markerPrefix}-arrowhead-${route.id}`}
                  markerWidth="12"
                  markerHeight="12"
                  refX="10.5"
                  refY="6"
                  orient="auto"
                  markerUnits="userSpaceOnUse"
                  viewBox="0 0 12 12"
                >
                  <path d="M 0 1 L 11 6 L 0 11 z" fill={route.color}/>
                </marker>)}
              </defs>
              {routes.map(route => <g key={route.id} className="curriculum-prerequisite-route">
                <path
                  d={route.path}
                  className="curriculum-prerequisite-halo"
                  fill="none"
                />
                <path
                  d={route.path}
                  className="curriculum-prerequisite-path"
                  fill="none"
                  stroke={route.color}
                  markerEnd={`url(#${markerPrefix}-arrowhead-${route.id})`}
                />
              </g>)}
            </svg>

            <div className="semester-columns">
              {semesters.map(semester => <section
                className={`semester-column${dropSemester === semester.numero ? ' is-drop-target' : ''}`}
                key={semester.id}
                onDragOver={event => {
                  const courseId = draggedCourseRef.current
                  if (!onMoveCourse || courseId === null || semesterIndexByCourse.get(courseId) === semester.numero) return
                  event.preventDefault()
                  event.dataTransfer.dropEffect = 'move'
                  setDropSemester(semester.numero)
                }}
                onDragLeave={event => {
                  if (event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget)) return
                  setDropSemester(previous => previous === semester.numero ? null : previous)
                }}
                onDrop={event => {
                  const courseId = draggedCourseRef.current
                  if (!onMoveCourse || courseId === null) return
                  event.preventDefault()
                  finishCourseDrag()
                  onMoveCourse(courseId, semester.numero)
                }}
              >
                <h3 className="semester-heading">{semester.etiqueta ?? `Semestre ${semester.numero}`}</h3>
                {semesterSummary && <p className="simulation-semester-credits">{semesterSummary(semester.numero)}</p>}
                <div className="semester-courses">
                  {semester.materias.map(course => <CourseCard
                    key={course.id}
                    course={course}
                    selected={selection?.id === course.id}
                    onSelect={courseId => {
                      setSelection({ id: courseId, showDetail: Boolean(detailContext) })
                      onSelectCourse?.(courseId)
                    }}
                    registerElement={registerElement}
                    onDragStart={onMoveCourse && canDragCourse?.(course.id) ? event => {
                      draggedCourseRef.current = course.id
                      event.dataTransfer.effectAllowed = 'move'
                      event.dataTransfer.setData('text/plain', course.codigo)
                    } : undefined}
                    onDragEnd={canDragCourse ? finishCourseDrag : undefined}
                  />)}
                </div>
              </section>)}
            </div>
          </div>
        </div>}
    </div>
    {detailContext && detailCourse && <CourseDetailDialog
      key={detailCourse.id}
      course={detailCourse}
      userId={detailContext.userId}
      activeCode={detailContext.activeCode}
      readOnly={detailContext.readOnly}
      renderSimulation={detailContext.renderSimulation}
      onClose={() => {
        setSelection(null)
        cardElements.current.get(detailCourse.id)?.focus({ preventScroll: true })
      }}
    />}
  </>
}
