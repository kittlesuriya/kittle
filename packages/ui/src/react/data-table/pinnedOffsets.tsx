import {
  createContext,
  useContext,
  useLayoutEffect,
  useState,
  type RefObject,
} from "react"

/**
 * Sticky offsets for pinned columns, measured from the rendered header cells.
 *
 * TanStack can compute offsets from `column.getSize()`, but that forces the
 * default 150px size onto columns whose real width is natural. Measuring the
 * actual `<th>` widths keeps pinning from changing any column's committed
 * width and keeps multi-column offsets gap-free.
 */
export interface PinnedOffsets {
  /** Column id -> distance from the left edge of the scroll container. */
  start: Record<string, number>
  /** Column id -> distance from the right edge of the scroll container. */
  end: Record<string, number>
}

const EMPTY_OFFSETS: PinnedOffsets = { start: {}, end: {} }

export const PinnedOffsetsContext = createContext<PinnedOffsets>(EMPTY_OFFSETS)

/** Read the measured pinned offsets for the surrounding table. */
export function usePinnedOffsets(): PinnedOffsets {
  return useContext(PinnedOffsetsContext)
}

/**
 * Surface each pinned layer must paint so it matches the cells it sits beside.
 * Classes (not inline colours) so `dark:` variants keep working.
 */
export const PINNED_HEADER_SURFACE = "bg-secondary/10 dark:bg-muted"
export const PINNED_FOOTER_SURFACE = "bg-muted/50"

/**
 * Pinned body cells stay opaque (`bg-card`) and reproduce the row's
 * `hover:bg-accent/50` with an internal overlay, so the hover still crosses the
 * pinned cell without ever exposing scrolled content underneath.
 */
export const PINNED_BODY_SURFACE =
  "relative isolate bg-card before:pointer-events-none before:absolute before:inset-0 before:-z-10 before:content-[''] group-hover:before:bg-accent/50"

const HEADER_CELL_SELECTOR = "thead th[data-column-id]"

function sameOffsets(a: PinnedOffsets, b: PinnedOffsets): boolean {
  const keys = (record: Record<string, number>) => Object.keys(record)
  if (keys(a.start).length !== keys(b.start).length) return false
  if (keys(a.end).length !== keys(b.end).length) return false
  for (const [side, record] of [
    ["start", b.start],
    ["end", b.end],
  ] as const) {
    for (const [id, value] of Object.entries(record)) {
      if (a[side][id] !== value) return false
    }
  }
  return true
}

/**
 * Track sticky offsets from the real rendered widths of the pinned header
 * cells. Re-measures on resize and whenever the pinned set changes.
 */
export function usePinnedColumnOffsets(
  tableRef: RefObject<HTMLTableElement | null>,
  startIds: readonly string[],
  endIds: readonly string[]
): PinnedOffsets {
  const [offsets, setOffsets] = useState<PinnedOffsets>(EMPTY_OFFSETS)
  const startKey = startIds.join("|")
  const endKey = endIds.join("|")

  useLayoutEffect(() => {
    const root = tableRef.current
    if (!root) return

    const measure = () => {
      const widths = new Map<string, number>()
      root.querySelectorAll<HTMLElement>(HEADER_CELL_SELECTOR).forEach((cell) => {
        const id = cell.dataset.columnId
        if (id) widths.set(id, cell.getBoundingClientRect().width)
      })

      const next: PinnedOffsets = { start: {}, end: {} }
      let offset = 0
      for (const id of startIds) {
        const width = widths.get(id)
        if (width === undefined) continue
        next.start[id] = offset
        offset += width
      }

      offset = 0
      for (const id of [...endIds].reverse()) {
        const width = widths.get(id)
        if (width === undefined) continue
        next.end[id] = offset
        offset += width
      }

      setOffsets((prev) => (sameOffsets(prev, next) ? prev : next))
    }

    measure()

    // jsdom (tests) and older environments may not provide ResizeObserver.
    if (typeof ResizeObserver === "undefined") return
    const observer = new ResizeObserver(measure)
    observer.observe(root)
    root
      .querySelectorAll<HTMLElement>(HEADER_CELL_SELECTOR)
      .forEach((cell) => observer.observe(cell))
    return () => observer.disconnect()
  }, [tableRef, startKey, endKey])

  return offsets
}
