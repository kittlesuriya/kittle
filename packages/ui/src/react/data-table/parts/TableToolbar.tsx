import {
  RefreshCw,
  Settings,
  ChevronDown,
  Plus,
  FileText,
  FileBarChart2,
  FileSpreadsheet,
  Download,
  Loader2,
} from "lucide-react"
import { Button } from "../../ui/button"
import { Checkbox } from "../../ui/checkbox"
import {
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
} from "../../ui/dropdown-menu"
import { useTranslation } from "react-i18next"
import type { RowData } from "@tanstack/react-table"
import type { TableToolbarProps, ColumnMeta } from "../../../core/table/types"
import type { ReactNode } from "react"
import type { ResponsiveBreakpoint } from "../../../core/table/types"
import { formatHotkey } from "../../../core/menu/hotKeys"
import { hotkeyClasses } from "../../../core/menu/constants"
import { cn } from "../../../core/cn"

interface ExtendedColumnMeta extends ColumnMeta {
  label?: string
}

const TOOLBAR_BUTTON_CLASSES: Record<ResponsiveBreakpoint, string> = {
  always: "h-9 w-auto px-3",
  sm: "size-9 p-0 sm:h-9 sm:w-auto sm:px-3",
  md: "size-9 p-0 md:h-9 md:w-auto md:px-3",
  lg: "size-9 p-0 lg:h-9 lg:w-auto lg:px-3",
  xl: "size-9 p-0 xl:h-9 xl:w-auto xl:px-3",
  never: "size-9 p-0",
}

const TOOLBAR_LABEL_CLASSES: Record<ResponsiveBreakpoint, string> = {
  always: "inline",
  sm: "hidden sm:inline",
  md: "hidden md:inline",
  lg: "hidden lg:inline",
  xl: "hidden xl:inline",
  never: "hidden",
}

function getExportIcon(key: string, customIcon?: ReactNode) {
  if (customIcon) return customIcon
  switch (key) {
    case "pdf":
      return <FileText size={16} />
    case "csv":
      return <FileBarChart2 size={16} />
    case "excel":
      return <FileSpreadsheet size={16} />
    default:
      return <Download size={16} />
  }
}

export function TableToolbar<TData extends RowData>({
  table,
  onRefresh,
  onAdd,
  addButtonText = "Add Item",
  showColumnMenu = true,
  visibilityState,
  nonHideableColumns,
  exports,
  onExport,
  isExporting,
  translationNamespace,
  labelBreakpoint = "sm",
  classNames,
}: TableToolbarProps<TData>): React.ReactElement {
  const { t } = useTranslation()
  const hasExports = exports && Object.keys(exports).length > 0
  const buttonClass = TOOLBAR_BUTTON_CLASSES[labelBreakpoint]
  const labelClass = TOOLBAR_LABEL_CLASSES[labelBreakpoint]

  return (
    <div
      data-slot="table-toolbar"
      className={cn(
        "flex min-w-0 max-w-full flex-wrap items-center justify-between gap-x-2 gap-y-2 w-full sm:w-auto",
        classNames?.toolbar
      )}
    >
      {/* Utilities Group (Columns, Export, Refresh) */}
      <div
        data-slot="table-toolbar-actions"
        className={cn(
          "flex min-w-0 shrink-0 flex-wrap items-center gap-1.5",
          classNames?.toolbarButtons
        )}
      >
        {showColumnMenu && (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={t("common.columns", { defaultValue: "Columns" })}
              render={
                <Button
                  variant="outline"
                  className={cn(
                    buttonClass,
                    "gap-1.5 cursor-pointer",
                    classNames?.columnMenuButton
                  )}
                  title={t("common.columns", { defaultValue: "Columns" })}
                />
              }
            >
              <Settings size={15} />
              <span className={labelClass}>
                {t("common.columns", { defaultValue: "Columns" })}
              </span>
              <ChevronDown size={14} className={cn(labelClass, "opacity-70")} />
            </DropdownMenuTrigger>

            <DropdownMenuContent
              align="start"
              aria-label={t("common.columns", { defaultValue: "Columns" })}
              className={cn(
                "w-56 p-2 max-h-64 overflow-y-auto",
                classNames?.columnMenuContent
              )}
            >
              {table
                .getAllLeafColumns()
                .filter((col) => !nonHideableColumns?.has(col.id))
                .map((col) => {
                  const isVisible = visibilityState
                    ? (visibilityState[col.id] ?? true)
                    : col.getIsVisible()

                  const checkboxId = `column-${col.id}`
                  const meta = col.columnDef.meta as
                    ExtendedColumnMeta | undefined
                  const headerValue = col.columnDef.header
                  const label =
                    meta?.label ??
                    (translationNamespace && typeof col.id === "string"
                      ? t(`${translationNamespace}.columns.${col.id}`, {
                          defaultValue:
                            typeof headerValue === "string"
                              ? headerValue
                              : col.id,
                        })
                      : typeof headerValue === "string"
                        ? headerValue
                        : col.id)

                  return (
                    <div
                      key={`${col.id}-${String(isVisible)}`}
                      className={cn("px-2 py-1.5", classNames?.columnMenuItem)}
                    >
                      <label
                        htmlFor={checkboxId}
                        className={cn(
                          "flex items-center space-x-2 text-sm cursor-pointer capitalize",
                          classNames?.columnMenuLabel
                        )}
                      >
                        <Checkbox
                          id={checkboxId}
                          checked={isVisible}
                          onCheckedChange={(checked) => {
                            col.toggleVisibility(Boolean(checked))
                          }}
                        />
                        <span>{label}</span>
                      </label>
                    </div>
                  )
                })}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        {hasExports && (
          <DropdownMenu>
            <DropdownMenuTrigger
              aria-label={t("common.export", { defaultValue: "Export" })}
              disabled={Boolean(isExporting)}
              render={
                <Button
                  variant="outline"
                  className={cn(
                    buttonClass,
                    "gap-1.5 cursor-pointer",
                    classNames?.exportButton
                  )}
                  title={t("common.export", { defaultValue: "Export" })}
                />
              }
            >
              {isExporting ? (
                <Loader2 size={15} className="animate-spin" />
              ) : (
                <Download size={15} />
              )}
              <span className={labelClass}>
                {t("common.export", { defaultValue: "Export" })}
              </span>
              <ChevronDown size={14} className={cn(labelClass, "opacity-70")} />
            </DropdownMenuTrigger>

            <DropdownMenuContent
              align="start"
              aria-label={t("common.export", { defaultValue: "Export" })}
              className={cn("w-48", classNames?.exportMenuContent)}
            >
              {Object.entries(exports).map(([key, config]) => {
                if (!config) return null
                const Icon = getExportIcon(key, config.icon)
                const label = config.label ?? key.toUpperCase()
                return (
                  <DropdownMenuItem
                    key={key}
                    onClick={() => onExport?.(key)}
                    disabled={Boolean(isExporting)}
                    className={cn("cursor-pointer", classNames?.exportMenuItem)}
                  >
                    {Icon}
                    <span className="ml-2">{label}</span>
                  </DropdownMenuItem>
                )
              })}
            </DropdownMenuContent>
          </DropdownMenu>
        )}

        <Button
          type="button"
          variant="outline"
          onClick={onRefresh}
          className={cn(
            buttonClass,
            "gap-1.5 cursor-pointer",
            classNames?.refreshButton
          )}
          title={t("common.refresh", { defaultValue: "Refresh" })}
          aria-label={t("common.refresh", { defaultValue: "Refresh" })}
        >
          <RefreshCw size={15} />
          <span className={labelClass}>
            {t("common.refresh", { defaultValue: "Refresh" })}
          </span>
        </Button>
      </div>

      {/* Primary Action (+ Add Item) */}
      {onAdd && (
        <Button
          type="button"
          onClick={onAdd}
          className={cn(
            buttonClass,
            "shrink-0 gap-1.5 cursor-pointer",
            classNames?.addButton
          )}
          title={`${addButtonText} (${formatHotkey("alt+n")})`}
          aria-label={addButtonText}
        >
          <Plus size={16} />
          <span className={cn(labelClass, "whitespace-nowrap")}>
            {typeof addButtonText === "string"
              ? addButtonText.replace(/^\+\s*/, "")
              : addButtonText}
          </span>
          <kbd
            className={cn(hotkeyClasses, labelClass)}
            aria-hidden="true"
          >
            {formatHotkey("alt+n")}
          </kbd>
        </Button>
      )}
    </div>
  )
}
