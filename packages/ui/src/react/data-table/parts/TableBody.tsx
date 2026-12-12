"use no memo"

import { flexRender, type RowData } from "@tanstack/react-table"
import type { TableBodyProps, ColumnMeta } from "../../../core/table/types"
import { cn } from "../../../core/cn"

/**
 * TableBody component for rendering table rows
 */
export function TableBody<TData extends RowData>({
  table,
  classNames,
}: TableBodyProps<TData>): React.ReactElement {
  const rows = table.getRowModel().rows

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
            "table-row-virtualized hover:bg-accent/50 transition-colors duration-150",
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
          const widthStyle: React.CSSProperties | undefined =
              meta?.width || meta?.maxWidth || meta?.minWidth
                ? {
                    ...(meta.width && { width: meta.width }),
                    ...(meta.maxWidth && { maxWidth: meta.maxWidth }),
                    ...(meta.minWidth && { minWidth: meta.minWidth }),
                  }
                : undefined
            const isPinned = cell.column.getIsPinned()
            const pinningStyle: React.CSSProperties = isPinned
              ? {
                  position: "sticky",
                  left:
                    isPinned === "start"
                      ? `${cell.column.getStart("start")}px`
                      : undefined,
                  right:
                    isPinned === "end"
                      ? `${cell.column.getAfter("end")}px`
                      : undefined,
                  width: `${cell.column.getSize()}px`,
                  zIndex: 1,
                  background: "var(--color-background)",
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
                style={{ ...widthStyle, ...pinningStyle }}
                className={cn(
                  `px-3 py-1 ${isWrap ? "whitespace-normal" : "whitespace-nowrap"} text-sm text-foreground ${tdClass}`,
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
