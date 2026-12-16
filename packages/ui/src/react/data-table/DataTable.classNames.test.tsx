import { act, type ComponentType } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { z } from "zod"
import { DEFAULT_UI_RUNTIME, UiRuntimeProvider } from "../../core/runtime"
import { buildStorageKey } from "../../core/table/buildStorageKey"
import type {
  ColumnGroup,
  DataTableFilterContext,
  DataTableClassNames,
  OperationsConfig,
} from "../../core/table/types"
import { DataTable } from "./DataTable"

;(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(window, "matchMedia", {
  configurable: true,
  value: () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }),
})

const response = { rows: [{ id: "1", name: "Example" }], rowCount: 1 }
const columns = [{ columns: [{ accessorKey: "name" as const }] }]
const fetchData = { endpoint: "/items", key: "styling-test" }
let root: Root | undefined
let host: HTMLDivElement | undefined

beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    }
  )
})

afterEach(() => {
  act(() => root?.unmount())
  host?.remove()
  root = undefined
  host = undefined
  localStorage.clear()
  vi.unstubAllGlobals()
})

function renderTable(
  classNames?: DataTableClassNames,
  exports?: { csv: { label: string; handler: () => void } },
  operations?: OperationsConfig<{ id: string; name: string }>,
  customColumns?: ColumnGroup<{ id: string; name: string }>[],
  filterComponent?: ComponentType<DataTableFilterContext>,
  columnReorder?: boolean | {
    enabled?: boolean
    handleBreakpoint?: "always" | "sm" | "md" | "lg" | "xl" | "never"
  },
  toolbarLabelBreakpoint?: "always" | "sm" | "md" | "lg" | "xl" | "never",
  pinActions?: boolean
) {
  host ??= document.createElement("div")
  document.body.append(host)
  root ??= createRoot(host)
  act(() => {
    root?.render(
      <UiRuntimeProvider
        runtime={{
          request: {
            ...DEFAULT_UI_RUNTIME.request,
            useQuery: <TData,>() => ({
              data: response as TData,
              error: undefined,
              isLoading: false,
              isFetching: false,
              refetch: () => {},
            }),
          },
        }}
      >
        <DataTable
          title="Items"
          subject="Item"
          tag="styling-test"
          columnsConfig={customColumns ?? columns}
          fetchData={fetchData}
          organizationRequired={false}
          className="outer-table"
          classNames={classNames}
          exports={exports}
          operations={operations}
          columnReorder={columnReorder}
          toolbarLabelBreakpoint={toolbarLabelBreakpoint}
          pinActions={pinActions}
          filterConfig={{
            component: filterComponent,
            schema: z.object({
              name: z.string(),
              status: z.enum(["open", "closed"]),
            }),
            queryBuilderUi: { defaultMode: "simple", allowedModes: ["simple"] },
            queryBuilderClassNames: {
              container: "nested-filter-card",
              filterTrigger: "nested-filter-trigger",
            },
            queryBuilderPartClassNames: {
              valueSelect: {
                trigger: "nested-select-trigger",
                content: "nested-select-popup",
              },
            },
            queryBuilderFieldStyles: {
              name: { classNames: { valueInput: "nested-field-input" } },
            },
          }}
        />
      </UiRuntimeProvider>
    )
  })
  return host
}

describe("DataTable styling integration", () => {
  it("forwards table part overrides and embedded QueryBuilder styles", () => {
    const container = renderTable({
      card: "custom-card shadow-none",
      toolbar: "custom-toolbar",
      header: "custom-header",
      headerCell: "custom-header-cell",
      body: "custom-body",
      row: "custom-row",
      cell: "custom-cell py-4",
      pagination: "custom-pagination",
    })
    const filterToggle = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Filters")
    )
    expect(filterToggle).toBeDefined()
    act(() => filterToggle?.click())
    for (const slot of [
      "outer-table",
      "custom-card",
      "custom-toolbar",
      "custom-header",
      "custom-header-cell",
      "custom-body",
      "custom-row",
      "custom-cell",
      "custom-pagination",
      "nested-filter-card",
      "nested-filter-trigger",
      "nested-select-trigger",
      "nested-field-input",
    ]) {
      expect(container.querySelector(`.${slot}`), slot).not.toBeNull()
    }
    const cell = container.querySelector("td")
    expect(cell?.classList.contains("py-4")).toBe(true)
    expect(cell?.classList.contains("py-1")).toBe(false)
  })

  it("updates overrides when the caller rerenders", () => {
    const container = renderTable({ cell: "before" })
    expect(container.querySelector("td.before")).not.toBeNull()
    renderTable({ cell: "after" })
    expect(container.querySelector("td.before")).toBeNull()
    expect(container.querySelector("td.after")).not.toBeNull()
  })

  it("applies menu, export, pagination, and row-operation slots to real controls", () => {
    const onExport = vi.fn()
    const container = renderTable(
      {
        columnMenuButton: "columns-trigger-slot",
        columnMenuContent: "columns-popup-slot",
        columnMenuItem: "columns-item-slot",
        columnMenuLabel: "columns-label-slot",
        exportButton: "export-trigger-slot",
        exportMenuContent: "export-popup-slot",
        exportMenuItem: "export-item-slot",
        paginationPageSize: "page-size-slot",
        paginationLabel: "pagination-label-slot",
        paginationSelect: "pagination-select-slot",
        paginationNavigation: "pagination-nav-slot",
        paginationButton: "pagination-button-slot",
        paginationPageIndicator: "pagination-indicator-slot",
        operationTrigger: "operation-trigger-slot",
        operationMenu: "operation-menu-slot",
      },
      { csv: { label: "CSV", handler: onExport } }
    )
    for (const slot of [
      "columns-trigger-slot",
      "export-trigger-slot",
      "page-size-slot",
      "pagination-label-slot",
      "pagination-select-slot",
      "pagination-nav-slot",
      "pagination-button-slot",
      "pagination-indicator-slot",
    ]) {
      expect(container.querySelector(`.${slot}`), slot).not.toBeNull()
    }
    const columnButton = container.querySelector(
      ".columns-trigger-slot"
    ) as HTMLButtonElement
    act(() => columnButton.click())
    expect(document.body.querySelector(".columns-popup-slot")).not.toBeNull()
    expect(document.body.querySelector(".columns-item-slot")).not.toBeNull()
    expect(document.body.querySelector(".columns-label-slot")).not.toBeNull()
    act(() =>
      (
        container.querySelector(".export-trigger-slot") as HTMLButtonElement
      ).click()
    )
    expect(document.body.querySelector(".export-popup-slot")).not.toBeNull()
    expect(document.body.querySelector(".export-item-slot")).not.toBeNull()
    act(() => {
      document.querySelector<HTMLElement>(".export-item-slot")?.click()
    })
    expect(onExport).toHaveBeenCalledOnce()
    expect(
      container.querySelector<HTMLButtonElement>(".pagination-button-slot")
        ?.disabled
    ).toBe(true)
  })

  it("forwards row-action slots, updates them and preserves operation callbacks", async () => {
    const handler = vi.fn()
    const operations = { view: { handler } }
    const container = renderTable(
      { operationTrigger: "before-trigger" },
      undefined,
      operations
    )
    expect(container.querySelector(".before-trigger")).not.toBeNull()
    renderTable(
      {
        operationTrigger: "after-trigger",
        operationMenu: "actions-menu",
        operationAction: "action-item",
      },
      undefined,
      operations
    )
    expect(container.querySelector(".before-trigger")).toBeNull()
    await act(async () => {
      container.querySelector<HTMLButtonElement>(".after-trigger")?.click()
    })
    expect(document.querySelector(".actions-menu")).not.toBeNull()
    await act(async () => {
      document.querySelector<HTMLElement>(".action-item")?.click()
    })
    expect(handler).toHaveBeenCalledWith(response.rows[0])
  })

  it("shows an icon and marquee label for custom row operations", async () => {
    const handler = vi.fn()
    const longActionLabel = "Archive this important record for this account"
    const container = renderTable(undefined, undefined, {
      archiveRecord: { label: longActionLabel, handler },
    })

    await act(async () => {
      container.querySelector<HTMLButtonElement>(
        'button[aria-label="Row actions"]'
      )?.click()
    })

    const action = document.querySelector('[role="menuitem"]')
    expect(action?.textContent).toContain(longActionLabel)
    expect(action?.querySelector("svg")).not.toBeNull()
    expect(action?.querySelector(".marquee-track")).toBeNull()
  })

  it("preserves column metadata selection while applying explicit slot overrides last", () => {
    const container = renderTable(
      { cell: "bg-green-500", headerCell: "bg-green-500" },
      undefined,
      undefined,
      [
        {
          columns: [
            {
              accessorKey: "name",
              headerClassName: "chosen-header bg-red-500",
              cellClassName: "chosen-cell bg-red-500",
              className: "discarded-column bg-blue-500",
              meta: { thClass: "discarded-header", tdClass: "discarded-cell" },
            },
          ],
        },
      ]
    )
    const header = container.querySelector("th")
    const cell = container.querySelector("td")
    expect(header?.classList.contains("chosen-header")).toBe(true)
    expect(cell?.classList.contains("chosen-cell")).toBe(true)
    for (const element of [header, cell]) {
      expect(element?.classList.contains("bg-green-500")).toBe(true)
      expect(element?.classList.contains("bg-red-500")).toBe(false)
    }
    expect(
      container.querySelector(
        ".discarded-column, .discarded-header, .discarded-cell"
      )
    ).toBeNull()
  })
})

describe("DataTable responsive defaults", () => {
  it("collapses the add-button label below sm while keeping its accessible name", () => {
    const container = renderTable(undefined, undefined, {
      add: { label: "Add Coupon", handler: () => {} },
    })
    const addButton = container.querySelector<HTMLButtonElement>(
      'button[aria-label="Add Coupon"]'
    )
    expect(addButton).not.toBeNull()
    const label = Array.from(addButton!.querySelectorAll("span")).find(
      (span) => span.textContent === "Add Coupon"
    )
    expect(label?.classList.contains("hidden")).toBe(true)
    expect(label?.classList.contains("sm:inline")).toBe(true)
  })

  it("hides first/last pagination and the drag handle below sm", () => {
    const container = renderTable()
    const firstPage = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Go to first page")
    )
    const lastPage = Array.from(container.querySelectorAll("button")).find(
      (button) => button.textContent?.includes("Go to last page")
    )
    for (const button of [firstPage, lastPage]) {
      expect(button).toBeDefined()
      expect(button?.classList.contains("hidden")).toBe(true)
      expect(button?.classList.contains("sm:inline-flex")).toBe(true)
    }
    const handle = container.querySelector<HTMLButtonElement>(
      'button[aria-label^="Reorder"]'
    )
    expect(handle?.classList.contains("hidden")).toBe(true)
    expect(handle?.classList.contains("sm:inline-flex")).toBe(true)
  })

  it("keeps header labels on one line and scrolls the table horizontally", () => {
    const container = renderTable()
    expect(
      container.querySelector("th")?.classList.contains("whitespace-nowrap")
    ).toBe(true)
    expect(container.querySelector(".overscroll-x-contain")).not.toBeNull()
  })

  it("keeps pinned columns at their natural width and surface", () => {
    const container = renderTable(undefined, undefined, undefined, [
      {
        columns: [
          { accessorKey: "name", pin: "left", pinMode: "fixed" },
          { id: "status", header: "Status", pin: "right", pinMode: "fixed" },
        ],
      },
    ])

    const nameHeader = container.querySelector<HTMLTableCellElement>(
      'th[data-column-id="name"]'
    )!
    const nameCell = container.querySelector<HTMLTableCellElement>(
      'td[data-column-id="name"]'
    )!

    // Sticky, but no width forced from TanStack's default size.
    expect(nameHeader.style.position).toBe("sticky")
    expect(nameHeader.style.width).toBe("")
    expect(nameCell.style.position).toBe("sticky")
    expect(nameCell.style.width).toBe("")

    // Surfaces come from classes, not inline colours.
    expect(nameHeader.style.background).toBe("")
    expect(nameCell.style.background).toBe("")
    expect(nameHeader.classList.contains("bg-card")).toBe(true)
    expect(nameHeader.classList.contains("before:bg-secondary/10")).toBe(true)
    expect(nameHeader.classList.contains("dark:before:bg-muted")).toBe(true)
    expect(nameCell.classList.contains("bg-card")).toBe(true)

    // Row hover still reaches the pinned cell without exposing content.
    const row = nameCell.closest("tr")!
    expect(row.classList.contains("group")).toBe(true)
    expect(nameCell.className).toContain("group-hover:before:bg-accent/50")
    for (const transitionClass of ["transition-colors", "duration-150"]) {
      expect(row.classList.contains(transitionClass)).toBe(true)
      expect(nameCell.classList.contains(`before:${transitionClass}`)).toBe(true)
    }

    const termHeader = container.querySelector<HTMLTableCellElement>(
      'th[data-column-id="status"]'
    )!
    expect(termHeader.style.position).toBe("sticky")
    expect(termHeader.style.right).toBe("0px")
  })

  it("measures multi-column start offsets without gaps or overlap", () => {
    const rectSpy = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement): DOMRect {
        const id = this.dataset.columnId
        const width = id === "name" ? 120 : id === "status" ? 80 : 0
        return {
          width,
          height: 0,
          top: 0,
          left: 0,
          right: width,
          bottom: 0,
          x: 0,
          y: 0,
          toJSON: () => ({}),
        }
      })
    try {
      const container = renderTable(undefined, undefined, undefined, [
        {
          columns: [
            { accessorKey: "name", pin: "left", pinMode: "fixed" },
            { id: "status", header: "Status", pin: "left", pinMode: "fixed" },
          ],
        },
      ])
      const first = container.querySelector<HTMLTableCellElement>(
        'th[data-column-id="name"]'
      )!
      const second = container.querySelector<HTMLTableCellElement>(
        'th[data-column-id="status"]'
      )!
      const secondBody = container.querySelector<HTMLTableCellElement>(
        'td[data-column-id="status"]'
      )!

      expect(first.style.left).toBe("0px")
      expect(second.style.left).toBe("120px")
      expect(secondBody.style.left).toBe("120px")
      // Measured offsets never fabricate a width.
      expect(second.style.width).toBe("")
    } finally {
      rectSpy.mockRestore()
    }
  })

  it("keeps scroll-pinned columns in configured order while fixed pins group at the edge", () => {
    const configuredColumns: ColumnGroup<{ id: string; name: string }>["columns"] = [
      { accessorKey: "name", header: "Name" },
      { id: "two", header: "Two" },
      { id: "three", header: "Three" },
      { id: "four", header: "Four" },
      { id: "five", header: "Five" },
      { id: "six", header: "Six" },
      { id: "seven", header: "Seven", pin: "left" },
    ]
    const container = renderTable(undefined, undefined, undefined, [
      { columns: configuredColumns },
    ])
    const headerOrder = () =>
      Array.from(container.querySelectorAll<HTMLTableCellElement>("thead th"))
        .map((header) => header.dataset.columnId)
        .filter((id) => id && id !== "select" && id !== "actions")

    expect(headerOrder()).toEqual([
      "name",
      "two",
      "three",
      "four",
      "five",
      "six",
      "seven",
    ])

    renderTable(undefined, undefined, undefined, [
      {
        columns: configuredColumns.map((column) =>
          column.id === "seven" ? { ...column, pinMode: "fixed" } : column
        ),
      },
    ])
    expect(headerOrder()).toEqual([
      "seven",
      "name",
      "two",
      "three",
      "four",
      "five",
      "six",
    ])
  })

  it("pins right columns and actions together before horizontal scrolling", () => {
    const clientWidth = vi
      .spyOn(Element.prototype, "clientWidth", "get")
      .mockReturnValue(400)
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        return DOMRect.fromRect({
          width: this.dataset.columnId === "actions" ? 50 : 100,
        })
      })

    try {
      const container = renderTable(
        undefined,
        undefined,
        { view: { handler: vi.fn() } },
        [{
          columns: [
            { id: "status", header: "Status", pin: "right" },
            { accessorKey: "name" },
            { id: "amount", header: "Amount", pin: "right" },
          ],
        }]
      )
      const table = container.querySelector("table")!
      expect(table.parentElement?.scrollLeft).toBe(0)
      for (const cells of [
        table.tHead!.rows[0]!.cells,
        table.tBodies[0]!.rows[0]!.cells,
      ]) {
        const orderedCells = Array.from(cells)
        expect(orderedCells.map((cell) => cell.dataset.columnId)).toEqual([
          "name",
          "status",
          "amount",
          "actions",
        ])
        const pinnedCells = orderedCells.slice(1)
        expect(pinnedCells.map((cell) => cell.style.position)).toEqual([
          "sticky",
          "sticky",
          "sticky",
        ])
        expect(pinnedCells.map((cell) => cell.style.right)).toEqual([
          "150px",
          "50px",
          "0px",
        ])
      }
    } finally {
      rect.mockRestore()
      clientWidth.mockRestore()
    }
  })

  it("uses the configured pin mode ahead of stale saved fixed pins", () => {
    localStorage.setItem(
      buildStorageKey("Items", "styling-test"),
      JSON.stringify({ columnPinning: { start: [], end: ["status"] } })
    )
    const container = renderTable(undefined, undefined, undefined, [
      {
        columns: [
          { id: "status", header: "Status", pin: "right", pinMode: "scroll" },
          { accessorKey: "name" },
        ],
      },
    ])
    const headers = Array.from(
      container.querySelectorAll<HTMLTableCellElement>("thead th")
    )
    expect(headers.map((header) => header.dataset.columnId)).toEqual([
      "status",
      "name",
    ])
    expect(headers[0]?.style.position).toBe("")
  })

  it("keeps Actions reachable when both fixed pin stacks are too wide", () => {
    const clientWidth = vi
      .spyOn(Element.prototype, "clientWidth", "get")
      .mockReturnValue(180)
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        return DOMRect.fromRect({
          width: this.dataset.columnId === "actions" ? 50 : 100,
        })
      })

    try {
      const container = renderTable(
        undefined,
        undefined,
        { view: { handler: vi.fn() } },
        [{
          columns: [
            { accessorKey: "name", pin: "left", pinMode: "fixed" },
            { id: "status", header: "Status", pin: "right" },
          ],
        }]
      )
      const body = container.querySelector("tbody")!
      const name = body.querySelector<HTMLTableCellElement>(
        '[data-column-id="name"]'
      )!
      const status = body.querySelector<HTMLTableCellElement>(
        '[data-column-id="status"]'
      )!
      const actions = body.querySelector<HTMLTableCellElement>(
        '[data-column-id="actions"]'
      )!
      expect(actions.style.right).toBe("0px")
      expect(status.style.right).toBe("50px")
      expect(name.style.position).toBe("")
    } finally {
      rect.mockRestore()
      clientWidth.mockRestore()
    }
  })

  it("pins body columns when every header label is blank", () => {
    const container = renderTable(undefined, undefined, undefined, [{
      columns: [
        { accessorKey: "name", header: "" },
        { id: "status", header: "", pin: "right" },
      ],
    }])
    expect(container.querySelector("thead th")).toBeNull()
    const cell = container.querySelector<HTMLTableCellElement>(
      'tbody td[data-column-id="status"]'
    )!
    expect(cell.style.position).toBe("sticky")
    expect(cell.style.right).toBe("0px")
  })

  it("sticks and releases a scroll pin on either edge without reordering", () => {
    const clientWidth = vi
      .spyOn(Element.prototype, "clientWidth", "get")
      .mockReturnValue(300)
    const scrollWidth = vi
      .spyOn(Element.prototype, "scrollWidth", "get")
      .mockReturnValue(550)
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        if (this.tagName === "TABLE") {
          return DOMRect.fromRect({ x: -(this.parentElement?.scrollLeft ?? 0) })
        }
        const width = this.dataset.columnId === "actions" ? 50 : 100
        return DOMRect.fromRect({ width })
      })

    try {
      const container = renderTable(
        { pinnedEdge: "custom-pin-edge" },
        undefined,
        { view: { handler: vi.fn() } },
        [{
          columns: [
            { accessorKey: "name" },
            { id: "left", header: "Left", pin: "left" },
            { id: "middle", header: "Middle" },
            { id: "right", header: "Right", pin: "right", pinMode: "scroll" },
            { id: "last", header: "Last" },
          ],
        }]
      )
      const viewport = container.querySelector("table")!.parentElement!
      const left = container.querySelector<HTMLTableCellElement>(
        'tbody td[data-column-id="left"]'
      )!
      const right = container.querySelector<HTMLTableCellElement>(
        'tbody td[data-column-id="right"]'
      )!
      const actions = container.querySelector<HTMLTableCellElement>(
        'tbody td[data-column-id="actions"]'
      )!
      const scrollTo = (scrollLeft: number) => {
        act(() => {
          viewport.scrollLeft = scrollLeft
          viewport.dispatchEvent(new Event("scroll"))
        })
      }

      expect(left.style.position).toBe("")
      expect(right.style.position).toBe("")
      expect(actions.classList.contains("custom-pin-edge")).toBe(true)
      scrollTo(110)
      expect(left.style.left).toBe("0px")
      expect(left.classList.contains("custom-pin-edge")).toBe(true)
      expect(right.style.position).toBe("")
      scrollTo(155)
      expect(right.style.left).toBe("150px")
      expect(right.classList.contains("custom-pin-edge")).toBe(true)
      expect(actions.classList.contains("custom-pin-edge")).toBe(false)
      scrollTo(0)
      expect(left.style.position).toBe("")
      expect(right.style.position).toBe("")
      expect(actions.classList.contains("custom-pin-edge")).toBe(true)
    } finally {
      rect.mockRestore()
      scrollWidth.mockRestore()
      clientWidth.mockRestore()
    }
  })

  it("applies customizable pin edge classes only where the table is scrolled under a pin", () => {
    let viewportWidth = 650
    const clientWidth = vi
      .spyOn(Element.prototype, "clientWidth", "get")
      .mockImplementation(() => viewportWidth)
    const scrollWidth = vi
      .spyOn(Element.prototype, "scrollWidth", "get")
      .mockReturnValue(650)
    const rect = vi
      .spyOn(HTMLElement.prototype, "getBoundingClientRect")
      .mockImplementation(function (this: HTMLElement) {
        if (this.tagName === "TABLE") {
          return DOMRect.fromRect({
            x: -(this.parentElement?.scrollLeft ?? 0),
            width: 650,
          })
        }
        return DOMRect.fromRect({
          width: this.dataset.columnId === "actions" ? 50 : 100,
        })
      })

    try {
      const container = renderTable(
        {
          pinnedCell: "custom-pin-cell",
          pinnedEdge: "custom-pin-edge after:shadow-none",
        },
        undefined,
        { view: { handler: vi.fn() } },
        [
          {
            columns: [
              { accessorKey: "name", pin: "left", pinMode: "fixed" },
              { id: "one", header: "One" },
              { id: "two", header: "Two" },
              { id: "three", header: "Three" },
              { id: "status", header: "Status", pin: "right" },
              { id: "amount", header: "Amount", pin: "right", aggregate: "sum" },
            ],
          },
        ]
      )
      const table = container.querySelector("table")!
      const viewport = table.parentElement!
      const scrollTo = (left: number) => {
        act(() => {
          viewport.scrollLeft = left
          viewport.dispatchEvent(new Event("scroll"))
        })
      }
      const expectEdges = (ids: string[]) => {
        for (const selector of ["thead", "tbody", "tfoot"]) {
          const cells = Array.from(
            table.querySelectorAll(`${selector} .custom-pin-edge`)
          )
          expect(cells.map((cell) => cell.getAttribute("data-column-id"))).toEqual(
            ids
          )
          for (const cell of cells) {
            expect(cell.classList.contains("after:shadow-none")).toBe(true)
            expect(
              Array.from(cell.classList).some((name) =>
                name.startsWith("after:shadow-[")
              )
            ).toBe(false)
          }
        }
      }

      expectEdges([])
      const pinnedCells = table.tBodies[0]!.querySelectorAll(".custom-pin-cell")
      expect(
        Array.from(pinnedCells, (cell) => cell.getAttribute("data-column-id"))
      ).toEqual(["name", "status", "amount", "actions"])
      viewportWidth = 400
      scrollTo(0)
      expectEdges(["status"])
      scrollTo(125)
      expectEdges(["name", "status"])
      scrollTo(250)
      expectEdges(["name"])
    } finally {
      rect.mockRestore()
      scrollWidth.mockRestore()
      clientWidth.mockRestore()
    }
  })

  it("paints the footer surface on pinned aggregate cells", () => {
    const container = renderTable(undefined, undefined, undefined, [
      {
        columns: [
          { accessorKey: "name", pin: "left", pinMode: "fixed", aggregate: "sum" },
          { id: "status", header: "Status" },
        ],
      },
    ])
    const footerCell = container.querySelector<HTMLTableCellElement>(
      'tfoot td[data-column-id="name"]'
    )!

    expect(footerCell.style.position).toBe("sticky")
    expect(footerCell.classList.contains("bg-card")).toBe(true)
    expect(footerCell.classList.contains("before:bg-muted/50")).toBe(true)
    expect(footerCell.style.background).toBe("")
  })

  it("pins the generated actions column by default and allows opting out", () => {
    const operations = { view: { handler: vi.fn() } }
    let container = renderTable(undefined, undefined, operations)
    let actionsHeader = container.querySelector<HTMLTableCellElement>(
      'th[data-column-id="actions"]'
    )!
    expect(actionsHeader.style.position).toBe("sticky")
    expect(actionsHeader.style.right).toBe("0px")
    expect(actionsHeader.style.width).toBe("50px")
    expect(actionsHeader.classList.contains("bg-card")).toBe(true)

    container = renderTable(
      undefined,
      undefined,
      operations,
      columns,
      undefined,
      undefined,
      "sm",
      false
    )
    actionsHeader = container.querySelector<HTMLTableCellElement>(
      'th[data-column-id="actions"]'
    )!
    expect(actionsHeader.style.position).not.toBe("sticky")
  })
})

describe("DataTable custom filter integration", () => {
  it("renders custom filters instead of QueryBuilder and connects them to table state", () => {
    function CustomFilters({
      filters,
      setFilters,
      clearFilters,
    }: DataTableFilterContext) {
      return (
        <div>
          <output data-testid="custom-filter-value">
            {typeof filters.status === "string" ? filters.status : ""}
          </output>
          <button
            type="button"
            onClick={() => setFilters({ status: "active" })}
          >
            Apply custom filter
          </button>
          <button type="button" onClick={clearFilters}>
            Clear custom filter
          </button>
        </div>
      )
    }

    const container = renderTable(
      undefined,
      undefined,
      undefined,
      undefined,
      CustomFilters
    )
    expect(
      container.querySelector('[data-testid="custom-filter-value"]')
        ?.textContent
    ).toBe("")
    expect(container.querySelector(".nested-filter-card")).toBeNull()

    act(() => {
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent?.includes("Apply custom filter"))
        ?.click()
    })
    expect(
      container.querySelector('[data-testid="custom-filter-value"]')
        ?.textContent
    ).toBe("active")
    expect(localStorage.getItem("table-state-items-styling-test")).toContain(
      '"status":"active"'
    )

    act(() => {
      Array.from(container.querySelectorAll("button"))
        .find((button) => button.textContent?.includes("Clear custom filter"))
        ?.click()
    })
    expect(
      container.querySelector('[data-testid="custom-filter-value"]')
        ?.textContent
    ).toBe("")
  })

  it.each([
    ["always", "inline-flex"],
    ["sm", "hidden sm:inline-flex"],
    ["md", "hidden md:inline-flex"],
    ["lg", "hidden lg:inline-flex"],
    ["xl", "hidden xl:inline-flex"],
    ["never", "hidden"],
  ] as const)("shows the reorder grip at the %s breakpoint", (handleBreakpoint, expected) => {
    const container = renderTable(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      { handleBreakpoint }
    )
    const handle = container.querySelector('button[aria-label^="Reorder "]')
    expect(handle).not.toBeNull()
    expect(handle?.className).toContain(expected)
  })

  it("removes the reorder grip when column reordering is disabled", () => {
    const container = renderTable(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      false
    )
    expect(
      container.querySelector('button[aria-label^="Reorder "]')
    ).toBeNull()
  })

  it("merges headerReorderHandle styling with the breakpoint class", () => {
    const container = renderTable(
      { headerReorderHandle: "custom-reorder-handle" },
      undefined,
      undefined,
      undefined,
      undefined,
      { handleBreakpoint: "lg" }
    )
    const handle = container.querySelector('button[aria-label^="Reorder "]')
    expect(handle?.className).toContain("hidden lg:inline-flex")
    expect(handle?.className).toContain("custom-reorder-handle")
  })

  it.each([
    ["always", "inline", "w-auto"],
    ["sm", "hidden sm:inline", "sm:w-auto"],
    ["md", "hidden md:inline", "md:w-auto"],
    ["lg", "hidden lg:inline", "lg:w-auto"],
    ["xl", "hidden xl:inline", "xl:w-auto"],
    ["never", "hidden", "size-9"],
  ] as const)("toggles toolbar labels at the %s breakpoint", (toolbarLabelBreakpoint, labelClass, buttonClass) => {
    const container = renderTable(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      undefined,
      toolbarLabelBreakpoint
    )
    const refresh = container.querySelector('button[aria-label="Refresh"]')
    const label = Array.from(refresh?.querySelectorAll("span") ?? []).find(
      (span) => span.textContent === "Refresh"
    )
    expect(refresh?.className).toContain(buttonClass)
    expect(label?.className).toContain(labelClass)
  })

  it("keeps Add in a separate action slot with a wrapping gap", () => {
    const container = renderTable(
      undefined,
      undefined,
      { add: { label: "Add", handler: () => {} } }
    )
    const toolbar = container.querySelector('[data-slot="table-toolbar"]')
    const group = container.querySelector('[data-slot="table-toolbar-actions"]')
    const add = container.querySelector('button[aria-label="Add"]')
    expect(toolbar?.className).toContain("flex-wrap")
    expect(toolbar?.className).toContain("gap-y-2")
    expect(group?.className).toContain("shrink-0")
    expect(group?.querySelector('button[aria-label="Refresh"]')).not.toBeNull()
    expect(add).not.toBeNull()
    expect(group?.contains(add)).toBe(false)
  })
})
