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
export const PINNED_HEADER_SURFACE =
  "bg-card before:absolute before:inset-0 before:-z-10 before:pointer-events-none before:content-[''] before:bg-secondary/10 dark:before:bg-muted"
export const PINNED_FOOTER_SURFACE =
  "bg-card before:absolute before:inset-0 before:-z-10 before:pointer-events-none before:content-[''] before:bg-muted/50"
export const PINNED_BODY_SURFACE =
  "bg-card before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:content-[''] before:transition-colors before:duration-150 group-hover:before:bg-accent/50"

const PINNED_EDGE =
  "after:pointer-events-none after:absolute after:inset-0 after:z-10 after:content-['']"

export function pinnedEdgeClass(cell: PinnedCell | undefined): string | undefined {
  if (!cell?.boundary) return undefined
  const shadow = cell.side === "left"
    ? "after:shadow-[inset_-7px_0_8px_-7px_color-mix(in_oklab,var(--color-foreground,currentColor)_24%,transparent)]"
    : "after:shadow-[inset_7px_0_8px_-7px_color-mix(in_oklab,var(--color-foreground,currentColor)_24%,transparent)]"
  return `${PINNED_EDGE} ${shadow}`
}

export function pinnedCellStyle(
  cell: PinnedCell | undefined,
  zIndex: number
): CSSProperties | undefined {
  if (!cell) return undefined
  return {
    position: "sticky",
    // Scroll pins move left with the content until they reach their target.
    // For a right-side scroll pin, the target is expressed as a left inset
    // so CSS can hold it there after the natural column moves farther left.
    [cell.fixed && cell.side === "right" ? "right" : "left"]: cell.offset,
    zIndex,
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
      const maxScroll = viewport.scrollWidth - viewportWidth
      const scrollLeft = viewport.scrollLeft
      const tableLeft =
        table.getBoundingClientRect().left -
        viewport.getBoundingClientRect().left -
        viewport.clientLeft

      const orders = { left: columns, right: [...columns].reverse() }
      const occupied = { left: 0, right: 0 }
      const boundaries: Partial<Record<ColumnPin["side"], PinnedCell>> = {}
      const addPins = (side: ColumnPin["side"], fixed: boolean) => {
        const order = orders[side]
        for (const column of order) {
          const pin = pins.get(column.id)
          if (pin?.side !== side || pin.fixed !== fixed) continue
          const target =
            side === "left"
              ? occupied.left
              : viewportWidth - occupied.right - column.width
          if (!fixed) {
            const naturalLeft = tableLeft + column.start
            if (naturalLeft > target + EDGE_TOLERANCE) continue
            // An opt-in right scroll pin waits until it reaches its slot.
            if (
              side === "right" &&
              (scrollLeft <= 0 ||
                naturalLeft + scrollLeft < target - EDGE_TOLERANCE)
            ) continue
          }
          if (
            viewportWidth > 0 &&
            occupied.left + occupied.right + column.width >
              viewportWidth + EDGE_TOLERANCE
          ) {
            // Keep fixed pins contiguous from the outer edge.
            if (fixed) break
            continue
          }
          const cell = {
            ...pin,
            offset: fixed && side === "right" ? occupied.right : target,
            boundary: false,
          }
          next.set(column.id, cell)
          boundaries[side] = cell
          occupied[side] += column.width
        }
      }
      // Give fixed right pins (including Actions) first claim on narrow tables.
      addPins("right", true)
      addPins("left", true)
      addPins("left", false)
      addPins("right", false)
      if (
        maxScroll > EDGE_TOLERANCE &&
        viewportWidth - occupied.left - occupied.right > EDGE_TOLERANCE
      ) {
        if (boundaries.left) {
          boundaries.left.boundary = scrollLeft > EDGE_TOLERANCE
        }
        if (boundaries.right) {
          boundaries.right.boundary = scrollLeft < maxScroll - EDGE_TOLERANCE
        }
      }

      setCells((previous) => (sameCells(previous, next) ? previous : next))
    }

    const leafCells = () => {
      const headers = Array.from(table.querySelectorAll<HTMLElement>(LEAF_CELLS))
      if (headers.length) return headers
      // All labels may intentionally be blank, leaving no rendered thead.
      // Use the first body row for natural leaf widths without adding markup.
      const firstBodyRow = table.querySelector("tbody tr")
      return firstBodyRow
        ? Array.from(
            firstBodyRow.querySelectorAll<HTMLElement>("td[data-column-id]")
          )
        : []
    }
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
      mutation.disconnect()
      mutation.observe(table, { childList: true })
      if (table.tHead) {
        mutation.observe(table.tHead, { childList: true, subtree: true })
      }
      const body = table.tBodies[0]
      if (body && !table.querySelector(LEAF_CELLS)) {
        mutation.observe(body, { childList: true })
        const row = body.rows[0]
        if (row) mutation.observe(row, { childList: true })
      }
      measure()
    }
    const mutation = new MutationObserver(observe)
    observe()
    viewport.addEventListener("scroll", update, { passive: true })
    return () => {
      viewport.removeEventListener("scroll", update)
      mutation.disconnect()
      resize?.disconnect()
    }
  }, [table, pins])

  return cells
}
