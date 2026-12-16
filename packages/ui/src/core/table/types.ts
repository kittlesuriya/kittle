import type { ReactNode, ComponentType } from "react"
import type {
  CellContext,
  ColumnDef,
  ColumnVisibilityState,
  ColumnPinningState,
  HeaderContext,
  PaginationState,
  ReactTable,
  RowData,
  SortingState,
} from "@tanstack/react-table"
import type { z } from "zod"
import type { GranularPermissions } from "./granularPermissions"
import type {
  QueryBuilderProps,
  QueryBuilderClassNames,
  QueryBuilderPartClassNames,
  QueryBuilderFieldStyles,
} from "../query/types"
import type { EmptyStateClassNames } from "../../react/feedback/EmptyState"
import type { InlineErrorClassNames } from "../../react/feedback/InlineError"
import type { DialogContentClassNames } from "../../react/ui/dialog"
import type { SheetContentClassNames } from "../../react/ui/sheet"
import type { DataTableFeatures } from "./features"

/**
 * Structural mirrors of app-side types. The package must not import app
 * aliases; compatibility is by shape alone.
 */
export interface QueryParams {
  page?: number
  limit?: number
  sortBy?: string
  sortOrder?: "asc" | "desc"
  search?: string
  filters?: string | Record<string, string | number | boolean | undefined>
}

/** Width preset mirroring the app's DocumentationDrawer (WIDTH_CLASSES). */
export type DocDrawerWidth = "sm" | "md" | "lg" | "xl" | "wide" | "full"

// =============================================================================
// Width Token System (shared across DataTable, OperationModal, and external drawers)
// =============================================================================

/**
 * Canonical width size keys for all DataTable sheet/dialog operations.
 * Use `getTableDrawerWidthClass` to resolve these to Tailwind utility strings.
 */
export type WidthSize =
  "sm" | "md" | "lg" | "xl" | "wide" | "full" | "detailSm" | "detailLg"

/**
 * Canonical Tailwind width class map for DataTable sheet/dialog sizing.
 * Exported so external drawers and steppers can share the same design tokens
 * instead of hardcoding their own responsive width classes.
 *
 * @example
 * import { WIDTH_CLASSES } from "kittle-ui"
 * const cls = WIDTH_CLASSES["xl"] // "sm:!max-w-6xl"
 */
export const WIDTH_CLASSES: Record<WidthSize, string> = {
  sm: "sm:!max-w-sm", // ~384px
  md: "sm:!max-w-xl", // ~576px
  lg: "sm:!max-w-4xl", // ~896px
  xl: "sm:!max-w-6xl", // ~1152px
  wide: "sm:!max-w-[92vw] lg:!max-w-[84vw] xl:!max-w-[82vw] 2xl:!max-w-[78vw]",
  full: "!w-screen !max-w-none",
  detailSm: "w-full sm:!max-w-[420px] sm:!w-[420px]", // Small detail drawer 420px
  detailLg: "w-full sm:!max-w-[600px] sm:!w-[600px]", // Large detail drawer 600px
} as const

/**
 * Resolves a `WidthSize` key to its Tailwind width class string.
 * Falls back to `"md"` when no width is specified.
 *
 * @example
 * const cls = getTableDrawerWidthClass("full") // "!w-screen !max-w-none"
 */
export function getTableDrawerWidthClass(width?: WidthSize): string {
  return WIDTH_CLASSES[width ?? "md"]
}

/**
 * Context object passed as the second argument to `BaseOperationConfig.handler`.
 * Gives the handler access to the resolved width token and layout metadata so
 * external drawers/steppers don't need to hardcode their own sizing classes.
 *
 * @example
 * handler: (data, ctx) => {
 *   openDrawer({ widthClass: ctx?.widthClass })
 * }
 */
export interface OperationContext<TData = unknown> {
  /** The operation key (e.g. "add", "edit", "delete"). */
  operationType: string
  /** The raw width size as configured on the operation. */
  width?: WidthSize
  /** Resolved Tailwind class string for the configured width. */
  widthClass: string
  /** The display mode for this operation. */
  displayMode?: DisplayMode
  /** Row data, same as the first argument — included for convenience. */
  rowData?: TData
}

// =============================================================================
// Column Configuration Types
// =============================================================================

export interface ColumnMeta {
  thClass?: string
  tdClass?: string
  align?: "left" | "center" | "right"
  width?: string
  maxWidth?: string
  minWidth?: string
  wrap?: boolean
  // Column meta is not generic, so the aggregate fn accepts any row type.
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  aggregate?: "sum" | { fn: AggregateFn<any> }
  [key: string]: unknown
}

export type AggregateFn<TData> = (values: unknown[], rows: TData[]) => ReactNode

export interface ColumnConfig<TData extends RowData> {
  id?: string
  accessorKey?: keyof TData & string
  header?:
    | string
    | ((context: HeaderContext<DataTableFeatures, TData, unknown>) => ReactNode)
  cell?: (context: CellContext<DataTableFeatures, TData, unknown>) => ReactNode
  enableSorting?: boolean
  enableHiding?: boolean
  defaultHidden?: boolean
  /** Explicit column width in px. Omit to keep the column's natural width. */
  size?: number
  /** Explicit minimum column width in px. */
  minSize?: number
  /** Keep this column at the selected edge while horizontally scrolling. */
  pin?: "left" | "right"
  /** Defaults to "fixed" on the right and "scroll" on the left. Scroll pins keep their column order. */
  pinMode?: "scroll" | "fixed"
  headerClassName?: string
  cellClassName?: string
  className?: string
  meta?: ColumnMeta
  aggregate?: "sum" | { fn: AggregateFn<TData> }
}

export interface ColumnGroup<TData extends RowData> {
  id?: string
  header?: string | null
  columns: ColumnConfig<TData>[]
  meta?: ColumnMeta & {
    isAutoGeneratedGroup?: boolean
  }
}

// =============================================================================
// Filter Configuration Types
// =============================================================================

export type FilterState = Record<string, unknown>

export interface DataTableFilterContext {
  /** Current persisted filter state used to build the table request. */
  filters: FilterState
  /** Replace filter state; pagination resets to the first page. */
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>
  /** Convenience reset to the configured initial filter values. */
  clearFilters: () => void
}

export interface FilterConfig {
  schema?: z.ZodObject<z.ZodRawShape>
  initialValues?: FilterState
  /**
   * Optional custom filter UI. When provided, it takes precedence over the
   * schema-based QueryBuilder while using the same persisted filter state and
   * request pipeline.
   */
  component?: ComponentType<DataTableFilterContext>
  queryBuilderUi?: QueryBuilderProps["ui"]
  queryBuilderClassNames?: QueryBuilderClassNames
  queryBuilderPartClassNames?: QueryBuilderPartClassNames
  queryBuilderFieldStyles?: Record<string, QueryBuilderFieldStyles>
}

/** Public customization hooks for the DataTable's structural elements. */
export interface DataTableClassNames {
  root?: string
  card?: string
  cardHeader?: string
  title?: string
  titleBadge?: string
  documentationButton?: string
  filters?: string
  scrollArea?: string
  table?: string
  toolbar?: string
  toolbarButtons?: string
  refreshButton?: string
  addButton?: string
  header?: string
  headerRow?: string
  headerCell?: string
  /** Applied to pinned header/body/footer cells. */
  pinnedCell?: string
  /**
   * Applied to the innermost pinned edge cell when its shadow is visible.
   * Add `after:*` utilities to style the edge overlay, or `after:shadow-none`
   * to remove the default shadow.
   */
  pinnedEdge?: string
  headerReorderHandle?: string
  body?: string
  row?: string
  cell?: string
  footer?: string
  footerCell?: string
  pagination?: string
  paginationContainer?: string
  loading?: string
  error?: string
  empty?: string
  operationModal?: string
  operationAction?: string
  columnMenuButton?: string
  columnMenuContent?: string
  columnMenuItem?: string
  columnMenuLabel?: string
  exportButton?: string
  exportMenuContent?: string
  exportMenuItem?: string
  paginationPageSize?: string
  paginationLabel?: string
  paginationSelect?: string
  paginationNavigation?: string
  paginationButton?: string
  paginationPageIndicator?: string
  paginationSelectorContent?: string
  paginationSelectorItem?: string
  loadingCard?: string
  loadingHeader?: string
  loadingContent?: string
  loadingToolbar?: string
  loadingTable?: string
  loadingTableHeader?: string
  loadingTableBody?: string
  loadingRow?: string
  loadingCell?: string
  loadingFooter?: string
  errorIcon?: string
  errorContent?: string
  errorRetry?: string
  operationTrigger?: string
  operationMenu?: string
  operationModalHeader?: string
  operationModalTitle?: string
  operationModalDescription?: string
  operationModalBody?: string
  operationModalFooter?: string
  operationConfirm?: string
  operationCancel?: string
}

export interface DataTablePartClassNames {
  emptyState?: EmptyStateClassNames
  errorMessage?: InlineErrorClassNames
  operationDialog?: DialogContentClassNames
  operationSheet?: SheetContentClassNames
}

// =============================================================================
// Table State Types
// =============================================================================

export interface TableState {
  pagination: PaginationState
  sorting: SortingState
  columnVisibility: ColumnVisibilityState
  columnOrder: string[]
  columnPinning: ColumnPinningState
  filters: FilterState
}

export interface TableStateSetters {
  setPagination: React.Dispatch<React.SetStateAction<PaginationState>>
  setSorting: React.Dispatch<React.SetStateAction<SortingState>>
  setColumnVisibility: React.Dispatch<
    React.SetStateAction<ColumnVisibilityState>
  >
  setColumnOrder: React.Dispatch<React.SetStateAction<string[]>>
  setColumnPinning: React.Dispatch<React.SetStateAction<ColumnPinningState>>
  setFilters: React.Dispatch<React.SetStateAction<FilterState>>
  setTableState: React.Dispatch<React.SetStateAction<TableState>>
}

// =============================================================================
// Operation Configuration Types (Unified Protocol)
// =============================================================================

export type OperationType =
  "add" | "edit" | "view" | "delete" | "complete" | "dismiss" | "cancel"

export type DisplayMode = "dialog" | "sheet"

/**
 * Props passed to operation components
 */
export interface OperationComponentProps<TData> {
  data?: TData
  onSuccess: () => void
  onCancel: () => void
}

/**
 * Base configuration for any operation
 * IMPORTANT: Only ONE of component, api, or handler should be provided
 */
export interface BaseOperationConfig<TData = unknown> {
  /** Option 1: Custom React component for full UI control */
  component?: ComponentType<OperationComponentProps<TData>>

  /** Option 2: API endpoint configuration for server calls */
  api?: {
    endpoint: string | ((data: TData) => string)
    method?: "POST" | "PUT" | "DELETE" | "PATCH" // GET removed as it is not a mutation
    key: string | readonly unknown[]
    /** Tags to invalidate after successful mutation */
    revalidateTags?: string[]
    /** Extra headers - static or derived from the row (e.g. If-Match for OCC) */
    headers?: HeadersInit | ((data: TData) => HeadersInit)
    /**
     * Request body override. Defaults to the row data, except DELETE which
     * sends no body (Kittle and REST delete endpoints reject bodyful
     * DELETEs; the old factory ignored them). Provide explicitly for
     * bodyful deletes (e.g. confirmation handshakes).
     */
    body?: unknown
  }

  /** Option 3: Custom function handler for client-side logic */
  handler?: (
    data?: TData,
    /**
     * Operation context passed by DataTable. Provides the resolved `widthClass`
     * and layout metadata so external drawers can consume design tokens without
     * hardcoding their own Tailwind width strings.
     *
     * Optional — existing handlers that only accept `(data?)` continue to work
     * unchanged (additive, fully backward-compatible).
     */
    context?: OperationContext<TData>
  ) => void | Promise<void>

  /** Optional: Confirmation settings */
  confirmation?: {
    title?: string
    message?: string
    confirmText?: string
    cancelText?: string
    /** Override the operation-specific footer icon. Pass null for text only. */
    confirmIcon?: ReactNode
    /** Override the X footer icon. Pass null for text only. */
    cancelIcon?: ReactNode
  }

  /** Display mode for component-based operations */
  displayMode?: DisplayMode

  /** Width size for sheet/dialog layouts. */
  width?: WidthSize

  /** Label for buttons (e.g. "Add User") */
  label?: string

  /**
   * Custom title for the modal (overrides auto-generated title). The function
   * form receives the row, so a sheet can name the record it is acting on —
   * "Align Subject Areas — CBSE 2026-27" instead of a bare action name.
   */
  modalTitle?: string | ((data: TData) => string)

  /** Custom description for the modal (overrides auto-generated description). */
  modalDescription?: string | ((data: TData) => string)

  icon?: ReactNode

  /** Custom color class for the dropdown menu item (overrides default color mapping) */
  colorClass?: string

  /** Optional RBAC/granular permission operation key override */
  permissionKey?: string

  /** Optional moduleKey override for RBAC/granular permission resolution */
  permissionModuleKey?: string

  /** Optional CASL action override for RBAC resolution */
  permissionAction?: string

  /** Optional CASL subject override for RBAC resolution */
  permissionSubject?: string

  /** Conditional display for row-level actions */
  isVisible?: (data: TData) => boolean

  /** Override modal requirement (default: true for component, false for handler) */
  requiresModal?: boolean
}

/**
 * Validated operation config - ensures only one execution method
 */
export type ValidatedOperationConfig<TData> =
  | {
      component: ComponentType<OperationComponentProps<TData>>
      api?: never
      handler?: never
    }
  | {
      api: NonNullable<BaseOperationConfig<TData>["api"]>
      component?: never
      handler?: never
    }
  | {
      handler: NonNullable<BaseOperationConfig<TData>["handler"]>
      component?: never
      api?: never
    }

/**
 * Complete operations registry
 */
export interface OperationsConfig<TData> {
  add?: BaseOperationConfig<TData>
  edit?: BaseOperationConfig<TData>
  view?: BaseOperationConfig<TData>
  delete?: BaseOperationConfig<TData>
  complete?: BaseOperationConfig<TData>
  dismiss?: BaseOperationConfig<TData>
  cancel?: BaseOperationConfig<TData>
  [key: string]: BaseOperationConfig<TData> | undefined
}

// =============================================================================
// API & Data Types
// =============================================================================

export interface PaginatedResponse<TData> {
  rows: TData[]
  rowCount?: number
  total?: number
  totalRows?: number
  totalCount?: number
  pageCount?: number
}

/**
 * Row type with id field requirement
 */
export interface RowWithId {
  id: string | number
  [key: string]: unknown
}

// =============================================================================
// Sub-component Props
// =============================================================================

/** Which side of the target column a dragged column should land on. */
export type ColumnDropPosition = "before" | "after"

/** Shared responsive breakpoint vocabulary for table controls. */
export type ResponsiveBreakpoint =
  | "always"
  | "sm"
  | "md"
  | "lg"
  | "xl"
  | "never"

/** Breakpoint at which the column-reorder grip is shown. */
export type ColumnReorderHandleBreakpoint = ResponsiveBreakpoint

export interface ColumnReorderOptions {
  /** Defaults to true. When false the grip and drag handling are disabled. */
  enabled?: boolean
  /**
   * Defaults to "sm" (visible from 640px). Use "lg" for desktop-only grips or
   * "never" to hide them while leaving column visibility controls intact.
   */
  handleBreakpoint?: ColumnReorderHandleBreakpoint
}

export interface TableHeaderProps<TData extends RowData> {
  table: ReactTable<DataTableFeatures, TData>
  classNames?: Pick<
    DataTableClassNames,
    | "header"
    | "headerRow"
    | "headerCell"
    | "headerReorderHandle"
    | "pinnedCell"
    | "pinnedEdge"
  >
  /** When false, the reorder grip is not rendered. Defaults to true. */
  allowColumnReorder?: boolean
  /** Visibility/styling classes for the reorder grip. */
  reorderHandleClassName?: string
  onColumnReorder?: (
    sourceId: string,
    targetId: string,
    position?: ColumnDropPosition
  ) => void
}

export interface TableBodyProps<TData extends RowData> {
  table: ReactTable<DataTableFeatures, TData>
  classNames?: Pick<
    DataTableClassNames,
    "body" | "row" | "cell" | "pinnedCell" | "pinnedEdge"
  >
}

export interface TablePaginationProps<TData extends RowData> {
  table: ReactTable<DataTableFeatures, TData>
  showPagination?: boolean
  translationNamespace?: string
  classNames?: Pick<
    DataTableClassNames,
    | "pagination"
    | "paginationPageSize"
    | "paginationLabel"
    | "paginationSelect"
    | "paginationNavigation"
    | "paginationButton"
    | "paginationPageIndicator"
    | "paginationSelectorContent"
    | "paginationSelectorItem"
  >
}

export interface TableToolbarProps<TData extends RowData> {
  table: ReactTable<DataTableFeatures, TData>
  onRefresh?: () => void
  onAdd?: () => void
  addButtonText?: string
  showColumnMenu?: boolean
  visibilityState?: ColumnVisibilityState
  nonHideableColumns?: Set<string>
  exports?: ExportsConfig<TData>
  onExport?: (exportType: string) => Promise<void>
  isExporting?: string | null
  translationNamespace?: string
  /** Breakpoint at which toolbar button labels appear. Defaults to "sm". */
  labelBreakpoint?: ResponsiveBreakpoint
  classNames?: Pick<
    DataTableClassNames,
    | "toolbar"
    | "toolbarButtons"
    | "refreshButton"
    | "addButton"
    | "columnMenuButton"
    | "columnMenuContent"
    | "columnMenuItem"
    | "columnMenuLabel"
    | "exportButton"
    | "exportMenuContent"
    | "exportMenuItem"
  >
}

export interface TableEmptyStateProps {
  colSpan: number
  message?: string
  hasFilters?: boolean
  onAddClick?: () => void
  addButtonLabel?: string
  translationNamespace?: string
  className?: string
  classNames?: EmptyStateClassNames
}

export interface TableErrorStateProps {
  onRetry?: () => void
  message?: string
  className?: string
  classNames?: InlineErrorClassNames
  iconClassName?: string
  contentClassName?: string
  retryClassName?: string
}

// =============================================================================
// Export Configuration Types
// =============================================================================

/**
 * Export handler function signature
 */
export type ExportHandlerFunc<TData extends RowData> = (
  tag: string,
  rows: TData[],
  visibleColumns: ColumnDef<DataTableFeatures, TData>[]
) => void | Promise<void>

/**
 * Export configuration for table-level bulk exports
 */
export interface ExportConfig<TData extends RowData = Record<string, unknown>> {
  /** Export handler function */
  handler: ExportHandlerFunc<TData>

  /** Button label (default: format name) */
  label?: string

  /** Icon to display */
  icon?: ReactNode

  /** Tooltip text */
  tooltip?: string
}

/**
 * Exports configuration - separate from operations
 */
export interface ExportsConfig<TData extends RowData> {
  pdf?: ExportConfig<TData>
  csv?: ExportConfig<TData>
  excel?: ExportConfig<TData>
  json?: ExportConfig<TData>
  xml?: ExportConfig<TData>
  // Allow custom export formats
  [key: string]: ExportConfig<TData> | undefined
}

// =============================================================================
// Main DataTable Props
// =============================================================================

export interface DataTableProps<TData extends RowWithId> {
  className?: string
  classNames?: DataTableClassNames
  partClassNames?: DataTablePartClassNames
  tag: string
  title: string
  subject?: string
  moduleKey?: string
  /** Optional separate module key for fetching documentation, defaults to moduleKey */
  docModuleKey?: string
  /** Width preset for the documentation drawer. Defaults to "md" (~576 px). */
  docDrawerWidth?: DocDrawerWidth
  translationNamespace?: string

  /** Data fetching configuration */
  fetchData: {
    endpoint: string
    method?: "GET" | "POST"
    key: string | readonly unknown[]
    params?: QueryParams
  }

  columnsConfig: ColumnGroup<TData>[]

  /**
   * Optional callback with the rows currently loaded into the table (the
   * active page). Lets a page run ONE batched read for per-row derived data —
   * alignment badge counts and the like — instead of a query per row. Called
   * only when the row set actually changes.
   */
  onRowsLoaded?: (rows: TData[]) => void

  /** Unified operations configuration (Row-level) */
  operations?: OperationsConfig<TData>

  /** Table-level bulk exports (PDF, CSV, Excel, etc.) */
  exports?: ExportsConfig<TData>

  organizationId?: string
  organizationRequired?: boolean
  scope?: "tenant" | "platform"
  filterConfig?: FilterConfig
  initialSorting?: SortingState

  /** Legacy or optional overrides */
  showPagination?: boolean
  /**
   * When false, TanStack performs client-side pagination over the full dataset it
   * receives from the server (used when the API returns every filtered row). Defaults
   * to true, where the server is responsible for page/row slicing.
   */
  manualPagination?: boolean
  dontShowColumnSelect?: boolean
  /**
   * Column drag-reordering controls.
   *
   * - `true` (default): grips visible from `sm`, reordering enabled.
   * - `false`: hides the grips and disables drag handling.
   * - object: choose `enabled` and the `handleBreakpoint` at which grips show.
   */
  columnReorder?: boolean | ColumnReorderOptions
  /** Keep the generated row-actions column fixed at the right. Defaults to true. */
  pinActions?: boolean
  /**
   * Breakpoint at which toolbar button labels appear. Defaults to "sm"
   * (labels visible from 640px). Use "lg" to collapse Columns/Refresh/Add to
   * icon-only controls until desktop.
   */
  toolbarLabelBreakpoint?: ResponsiveBreakpoint
  actionHeader?: string

  /**
   * Validation mode for operations
   * - 'strict': Throw errors if multiple execution methods provided (recommended)
   * - 'priority': Use priority order (component > api > handler) with warnings
   * @default 'strict'
   */
  validationMode?: "strict" | "priority"

  /**
   * Optional granular operation permissions. When present for a module they take
   * precedence over the CASL ability checks.
   * Format: { [moduleKey]: ["view", "edit", "customOperation"] }
   *
   * Example:
   * {
   *   "tenant.users": ["view", "edit", "delete"]
   * }
   *
   * Resolution order (see `useOperationPermissions.ts`):
   *   - `granularPermissions` undefined   -> CASL
   *   - no entry for this module key      -> CASL
   *   - entry present, operation listed    -> shown
   *   - entry present, operation NOT listed -> hidden
   *   - entry present but an empty array   -> ALL operations hidden
   *
   * The empty-array case is the trap: `[]` is truthy, so it counts as "this
   * module has granular permissions" and nothing survives the filter. Use an
   * absent key to mean "no override, fall back to CASL".
   *
   * NOTE: this previously referenced `docs/GRANULAR_PERMISSIONS.md`, which does
   * not exist. A full write-up of the session/ABAC model is still outstanding;
   * until then see `docs/architecture.md` and the `edtech-crud-navigation` skill.
   */
  granularPermissions?: GranularPermissions

  /** Optional custom content rendered above the table card (e.g. KPI summary) */
  topContent?: (context: {
    rows: TData[]
    rowCount: number
    table: ReactTable<DataTableFeatures, TData>
  }) => ReactNode
}

export type ModalType = string | null
