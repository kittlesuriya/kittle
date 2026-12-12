import {
  createContext,
  useLayoutEffect,
  useState,
  type CSSProperties,
} from "react"

export interface ColumnPin {
  side: "left" | "right"
  fixed: boolean
}

interface PinnedCell extends ColumnPin {
  offset: number
  boundary: boolean
}

type PinnedCells = ReadonlyMap<string, PinnedCell>
const EMPTY_CELLS: PinnedCells = new Map()

export const PinnedOffsetsContext = createContext<PinnedCells>(EMPTY_CELLS)

// Paint the same section tint over an opaque base. The inset layer is below
// content and cannot show the cells sliding underneath.
// Paint the divider above that tint so it stays visible on dark headers too.
const PINNED_EDGE =
  "after:pointer-events-none after:absolute after:inset-0 after:z-10 after:content-[''] after:[box-shadow:var(--kittle-pinned-edge-shadow,none)]"

export const PINNED_HEADER_SURFACE =
  `bg-card before:absolute before:inset-0 before:-z-10 before:pointer-events-none before:content-[''] before:bg-secondary/10 dark:before:bg-muted ${PINNED_EDGE}`
export const PINNED_FOOTER_SURFACE =
  `bg-card before:absolute before:inset-0 before:-z-10 before:pointer-events-none before:content-[''] before:bg-muted/50 ${PINNED_EDGE}`
export const PINNED_BODY_SURFACE =
  `bg-card before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:content-[''] before:transition-colors before:duration-150 group-hover:before:bg-accent/50 ${PINNED_EDGE}`

type PinnedCellStyle = CSSProperties & {
  "--kittle-pinned-edge-shadow"?: string
}

export function pinnedCellStyle(
  cell: PinnedCell | undefined,
  zIndex: number
): PinnedCellStyle | undefined {
  if (!cell) return undefined
  const direction = cell.side === "left" ? "-" : ""
  const ink = "var(--color-foreground, currentColor)"
  return {
    position: "sticky",
    // Scroll pins move left with the content until they reach their target.
    // For a right-side scroll pin, the target is expressed as a left inset
    // so CSS can hold it there after the natural column moves farther left.
    [cell.fixed && cell.side === "right" ? "right" : "left"]: cell.offset,
    zIndex,
    "--kittle-pinned-edge-shadow": cell.boundary
      ? `inset ${direction}1px 0 color-mix(in oklab, ${ink} 24%, transparent), inset ${direction}7px 0 8px -7px color-mix(in oklab, ${ink} 32%, transparent)`
      : undefined,
  }
}

export function pinnedHeader(
  cells: PinnedCells,
  ids: readonly string[]
): PinnedCell | undefined {
  const firstId = ids[0]
  const first = firstId === undefined ? undefined : cells.get(firstId)
  if (!first) return undefined
  // A heading that spans both pinned and scrolling columns must scroll.
  if (
    ids.some((id) => {
      const cell = cells.get(id)
      return !cell || cell.side !== first.side || cell.fixed !== first.fixed
    })
  ) {
    return undefined
  }

  const anchor =
    first.fixed && first.side === "right"
      ? cells.get(ids[ids.length - 1]!)!
      : first
  return { ...anchor, boundary: ids.some((id) => cells.get(id)?.boundary) }
}

function sameCells(previous: PinnedCells, next: PinnedCells): boolean {
  if (previous.size !== next.size) return false
  for (const [id, cell] of next) {
    const old = previous.get(id)
    if (
      old?.side !== cell.side ||
      old.fixed !== cell.fixed ||
      old.offset !== cell.offset ||
      old.boundary !== cell.boundary
    ) return false
  }
  return true
}

const LEAF_CELLS = "thead th[data-pinning-leaf]"
const EDGE_TOLERANCE = 0.5

export function usePinnedColumnOffsets(
  table: HTMLTableElement | null,
  pins: ReadonlyMap<string, ColumnPin>
): PinnedCells {
  const [cells, setCells] = useState<PinnedCells>(EMPTY_CELLS)

  useLayoutEffect(() => {
    const viewport = table?.parentElement
    if (!table || !viewport || !pins.size) {
      setCells(EMPTY_CELLS)
      return
    }

    let columns: Array<{ id: string; start: number; width: number }> = []

    const update = () => {
      const next = new Map<string, PinnedCell>()
      const viewportWidth = viewport.clientWidth
      const tableLeft =
        table.getBoundingClientRect().left -
        viewport.getBoundingClientRect().left -
        viewport.clientLeft

      for (const side of ["left", "right"] as const) {
        const order = side === "left" ? columns : [...columns].reverse()
        let occupied = 0
        let boundary: PinnedCell | undefined
        for (const column of order) {
          const pin = pins.get(column.id)
          if (pin?.side !== side) continue
          const target =
            side === "left" ? occupied : viewportWidth - occupied - column.width
          const naturalLeft = tableLeft + column.start
          if (!pin.fixed) {
            if (naturalLeft > target + EDGE_TOLERANCE) continue
            // Right-side columns outside the initial viewport must first
            // arrive naturally. Columns already in view never jump on load.
            if (
              side === "right" &&
              (viewport.scrollLeft <= 0 ||
                naturalLeft + viewport.scrollLeft < target - EDGE_TOLERANCE)
            ) continue
          }
          boundary = {
            ...pin,
            offset: pin.fixed && side === "right" ? occupied : target,
            boundary: false,
          }
          next.set(column.id, boundary)
          occupied += column.width
        }
        if (boundary) boundary.boundary = true
      }

      setCells((previous) => (sameCells(previous, next) ? previous : next))
    }

    const leafCells = () =>
      Array.from(table.querySelectorAll<HTMLElement>(LEAF_CELLS))
    const measure = () => {
      // Read rendered widths in DOM order. Unlike a sticky cell's bounding
      // position, its width tracks natural table layout as the user scrolls.
      let start = 0
      columns = leafCells().map((cell) => {
        const column = {
          id: cell.dataset.columnId!,
          start,
          width: cell.getBoundingClientRect().width,
        }
        start += column.width
        return column
      })
      update()
    }

    const resize =
      typeof ResizeObserver === "undefined"
        ? undefined
        : new ResizeObserver(measure)
    const observe = () => {
      resize?.disconnect()
      resize?.observe(viewport)
      for (const cell of leafCells()) resize?.observe(cell)
      measure()
    }
    observe()
    // Header elements can be replaced when visibility/order/grouping changes.
    const mutation = new MutationObserver(observe)
    if (table.tHead) {
      mutation.observe(table.tHead, { childList: true, subtree: true })
    }
    viewport.addEventListener("scroll", update, { passive: true })
    return () => {
      viewport.removeEventListener("scroll", update)
      mutation.disconnect()
      resize?.disconnect()
    }
  }, [table, pins])

  return cells
}
