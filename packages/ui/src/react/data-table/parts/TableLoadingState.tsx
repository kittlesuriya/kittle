import { Skeleton } from "../../ui/skeleton"
import { cn } from "../../../core/cn"
import { useTranslation } from "react-i18next"
import type { DataTableClassNames } from "../../../core/table/types"

interface TableLoadingStateProps {
  title: string
  columnCount: number
  rowCount?: number
  showFilters?: boolean
  className?: string
  classNames?: Pick<
    DataTableClassNames,
    | "loadingCard"
    | "loadingHeader"
    | "loadingContent"
    | "loadingToolbar"
    | "loadingTable"
    | "loadingTableHeader"
    | "loadingTableBody"
    | "loadingRow"
    | "loadingCell"
    | "loadingFooter"
  >
}

export function TableLoadingState({
  title,
  columnCount,
  rowCount = 7,
  className,
  classNames,
}: TableLoadingStateProps) {
  const { t } = useTranslation()
  const safeColumnCount = Math.max(columnCount, 6)

  return (
    <div
      aria-busy="true"
      aria-label={t("common.loading", { defaultValue: "Loading" })}
      role="status"
      className={cn("flex flex-col w-full h-full space-y-4", className)}
    >
      <span className="sr-only">
        {t("common.loading", { defaultValue: "Loading" })} {title}
      </span>
      {/* Main Table Card */}
      <div
        className={cn(
          "rounded-2xl border bg-card shadow-sm overflow-hidden border-border/40",
          classNames?.loadingCard
        )}
      >
        {/* Header Section */}
        <div
          className={cn(
            "flex flex-col gap-4 px-4 py-3 sm:px-6 sm:py-4 md:flex-row md:items-center md:justify-between",
            classNames?.loadingHeader
          )}
        >
          <div className="flex flex-wrap items-center gap-3">
            {/* Title Skeleton with a hint of the orange color in opacity */}
            <Skeleton className="h-7 w-40 rounded-lg bg-primary/10 sm:w-48" />
            <Skeleton className="h-5 w-12 rounded-full bg-muted/60 sm:w-14" />
          </div>

          <div
            className={cn(
              "flex flex-wrap items-center gap-2 sm:gap-3",
              classNames?.loadingToolbar
            )}
          >
            <Skeleton className="h-9 w-20 rounded-lg border sm:w-24" />
            <Skeleton className="h-9 w-16 rounded-lg border sm:w-20" />
            <Skeleton className="h-9 w-20 rounded-lg bg-primary/20 sm:w-28" />
          </div>
        </div>

        {/* Table structure */}
        <div className={cn("overflow-x-auto", classNames?.loadingContent)}>
          <table
            className={cn("w-full border-collapse", classNames?.loadingTable)}
          >
            <thead className={classNames?.loadingTableHeader}>
              <tr className="bg-muted/5">
                {Array.from({ length: safeColumnCount }).map((_, i) => (
                  <th
                    key={i}
                    className="px-3 py-3 text-left border-b border-border/30 sm:px-6"
                  >
                    <Skeleton
                      className={cn("h-3", i === 0 ? "w-16" : "w-20")}
                    />
                  </th>
                ))}
              </tr>
            </thead>
            <tbody
              className={cn(
                "divide-y divide-border/30",
                classNames?.loadingTableBody
              )}
            >
              {Array.from({ length: rowCount }).map((_, rowIndex) => (
                <tr
                  key={rowIndex}
                  className={cn(
                    "hover:bg-muted/5 transition-colors",
                    classNames?.loadingRow
                  )}
                >
                  {Array.from({ length: safeColumnCount }).map(
                    (__, colIndex) => (
                      <td
                        key={colIndex}
                        className={cn(
                          "px-3 py-3 align-middle sm:px-6",
                          classNames?.loadingCell
                        )}
                      >
                        <div className="flex items-center gap-3">
                          {colIndex === safeColumnCount - 2 ? (
                            /* Status Pill */
                            <Skeleton className="h-5 w-14 rounded-full bg-primary/10" />
                          ) : colIndex === safeColumnCount - 1 ? (
                            /* Action Dots */
                            <Skeleton className="h-4 w-1 rounded-full ml-auto opacity-30" />
                          ) : (
                            /* Normal Text */
                            <Skeleton
                              className={cn(
                                "h-3.5 rounded-sm",
                                colIndex === 0
                                  ? "w-24"
                                  : colIndex === 1
                                    ? "w-40"
                                    : "w-20"
                              )}
                            />
                          )}
                        </div>
                      </td>
                    )
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Footer Section */}
        <div
          className={cn(
            "flex flex-col items-center gap-3 px-4 py-3 border-t bg-card sm:flex-row sm:justify-between sm:px-6 sm:py-4",
            classNames?.loadingFooter
          )}
        >
          <div className="flex flex-wrap items-center gap-3">
            <Skeleton className="h-4 w-24 sm:w-28" />
            <Skeleton className="h-9 w-16 rounded-lg border" />
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 sm:gap-4">
            <div className="flex gap-1">
              <Skeleton className="h-8 w-8 rounded-md border" />
              <Skeleton className="h-8 w-8 rounded-md border" />
            </div>
            <Skeleton className="h-9 w-20 rounded-md border sm:w-24" />
            <div className="flex gap-1">
              <Skeleton className="h-8 w-8 rounded-md border" />
              <Skeleton className="h-8 w-8 rounded-md border" />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
