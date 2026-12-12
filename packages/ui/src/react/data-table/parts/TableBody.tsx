"use no memo"

import { flexRender, type RowData } from "@tanstack/react-table"
import type { TableBodyProps, ColumnMeta } from "../../../core/table/types"
import { cn } from "../../../core/cn"
import { PINNED_BODY_SURFACE, usePinnedOffsets } from "../pinnedOffsets"

/**
 * TableBody component for rendering table rows
 */
export function TableBody<TData extends RowData>({
  table,
  classNames,
}: TableBodyProps<TData>): React.ReactElement {
  const rows = table.getRowModel().rows
  const pinnedOffsets = usePinnedOffsets()

  if (!rows.length) {
    return (
      <tbody className={cn(classNames?.body)}>
        <tr>
          <td
            colSpan={table.getAllLeafColumns().length || 1}
            className={cn(
              "py-10 text-center text-muted-foreground",
              classNames?.cell
            )}
          >
            No data available
          </td>
        </tr>
      </tbody>
    )
  }

  return (
    <tbody className={cn("divide-y divide-border", classNames?.body)}>
      {rows.map((row) => (
        <tr
          key={row.id}
          className={cn(
            "table-row-virtualized group hover:bg-accent/50 transition-colors duration-150",
            classNames?.row
          )}
        >
          {row.getVisibleCells().map((cell) => {
            const meta = cell.column.columnDef.meta as ColumnMeta | undefined
            const align =
              meta?.align === "right"
                ? "text-right"
                : meta?.align === "center"
                  ? "text-center"
                  : "text-left"
            const tdClass = meta?.tdClass ?? align
          const explicitSize =
            typeof meta?.size === "number" ? meta.size : undefined
          const explicitMinSize =
            typeof meta?.minSize === "number" ? meta.minSize : undefined
          const widthStyle: React.CSSProperties | undefined =
            meta?.width ||
            meta?.maxWidth ||
            meta?.minWidth ||
            explicitSize ||
            explicitMinSize
              ? {
                  ...(meta?.width && { width: meta.width }),
                  ...(meta?.maxWidth && { maxWidth: meta.maxWidth }),
                  ...(meta?.minWidth && { minWidth: meta.minWidth }),
                  ...(explicitSize && { width: `${explicitSize}px` }),
                  ...(explicitMinSize && { minWidth: `${explicitMinSize}px` }),
                }
              : undefined
            const isPinned = cell.column.getIsPinned()
            const offsets = pinnedOffsets
            const pinningStyle: React.CSSProperties = isPinned
              ? {
                  position: "sticky",
                  // Measured offsets: a single pinned column sits at 0 and the
                  // cell keeps its natural width.
                  left:
                    isPinned === "start"
                      ? (offsets.start[cell.column.id] ?? 0)
                      : undefined,
                  right:
                    isPinned === "end"
                      ? (offsets.end[cell.column.id] ?? 0)
                      : undefined,
                  zIndex: 1,
                  boxShadow:
                    (isPinned === "start" &&
                      cell.column.getIsLastColumn("start")) ||
                    (isPinned === "end" &&
                      cell.column.getIsFirstColumn("end"))
                      ? "0 0 8px -4px rgb(0 0 0 / 0.35)"
                      : undefined,
                }
              : {}
            const isWrap = Boolean(
              meta?.wrap || meta?.tdClass?.includes("whitespace-")
            )
            return (
              <td
                key={cell.id}
                data-column-id={cell.column.id}
                style={{ ...widthStyle, ...pinningStyle }}
                className={cn(
                  `px-3 py-1 ${isWrap ? "whitespace-normal" : "whitespace-nowrap"} text-sm text-foreground ${tdClass}`,
                  isPinned && PINNED_BODY_SURFACE,
                  classNames?.cell
                )}
              >
                {flexRender(cell.column.columnDef.cell, cell.getContext())}
              </td>
            )
          })}
        </tr>
      ))}
    </tbody>
  )
}
