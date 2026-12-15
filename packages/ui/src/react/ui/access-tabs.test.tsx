import { afterEach, describe, expect, it, vi } from "vitest"
import { act, type ReactElement } from "react"
import { createRoot, type Root } from "react-dom/client"
import { AccessTabs, type AccessTab } from "./access-tabs"
import { UiRuntimeProvider } from "../../core/runtime"

;(globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean })
  .IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let host: HTMLDivElement | undefined

function render(element: ReactElement) {
  host = document.createElement("div")
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(element))
  return host
}

function update(element: ReactElement) {
  act(() => root?.render(element))
  return host!
}

afterEach(() => {
  if (root) act(() => root?.unmount())
  host?.remove()
  root = undefined
  host = undefined
  vi.restoreAllMocks()
})

const tab = (
  value: string,
  content: string,
  rest: Partial<AccessTab> = {}
): AccessTab => ({ value, label: value, content, ...rest })

describe("AccessTabs", () => {
  it("renders accessible tabs when no access rules are declared", () => {
    const el = render(<AccessTabs tabs={[tab("one", "One"), tab("two", "Two")]} />)
    expect(el.querySelectorAll('[role="tab"]')).toHaveLength(2)
    expect(el.textContent).toContain("One")
  })

  it("filters by module grant and anyOf, treating module presence as a grant", () => {
    const tabs = [
      tab("missing", "Missing", { moduleKey: "missing" }),
      tab("restricted", "Restricted", { moduleKey: "m", anyOf: ["edit"] }),
      tab("matched", "Matched", { moduleKey: "m", anyOf: ["view", "edit"] }),
      tab("module", "Module", { moduleKey: "empty" }),
    ]
    const el = render(
      <AccessTabs
        tabs={tabs}
        granularPermissions={{ m: ["view"], empty: [] }}
      />
    )
    expect(el.textContent).not.toContain("missing")
    expect(el.textContent).not.toContain("restricted")
    expect(el.textContent).toContain("matched")
    expect(el.textContent).toContain("module")
  })

  it("falls back from a hidden default to the first accessible tab", () => {
    const el = render(
      <AccessTabs
        defaultValue="denied"
        tabs={[
          tab("denied", "Denied", { moduleKey: "x" }),
          tab("allowed", "Allowed", { moduleKey: "y" }),
          tab("third", "Third"),
        ]}
        granularPermissions={{ y: [] }}
      />
    )
    expect(el.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      "allowed"
    )
    expect(el.textContent).toContain("Allowed")
  })

  it("uses controlled fallback and reports it once", () => {
    const onValueChange = vi.fn()
    const props = {
      tabs: [
        tab("denied", "Denied", { moduleKey: "x" }),
        tab("allowed", "Allowed", { moduleKey: "y" }),
        tab("third", "Third"),
      ],
      granularPermissions: { y: [] },
      onValueChange,
    }
    const el = render(<AccessTabs {...props} value="denied" />)
    expect(el.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      "allowed"
    )
    expect(onValueChange).toHaveBeenCalledTimes(1)
    expect(onValueChange).toHaveBeenCalledWith("allowed")
    update(<AccessTabs {...props} value="denied" />)
    expect(onValueChange).toHaveBeenCalledTimes(1)
  })

  it("renders one accessible tab's content directly without a tab bar", () => {
    const el = render(
      <AccessTabs
        tabs={[
          tab("denied", "Denied", { moduleKey: "no" }),
          tab("allowed", "Only panel", { moduleKey: "yes" }),
        ]}
        granularPermissions={{ yes: [] }}
      />
    )
    expect(el.textContent).toContain("Only panel")
    expect(el.querySelector('[role="tablist"]')).toBeNull()
    expect(el.textContent).not.toContain("Denied")
  })

  it("renders empty and no-access states with the documented precedence", () => {
    const empty = render(<AccessTabs tabs={[]} emptyState="Empty" />)
    expect(empty.textContent).toContain("Empty")
    const noAccess = update(
      <AccessTabs
        tabs={[tab("x", "Denied", { moduleKey: "no" })]}
        granularPermissions={{}}
        noAccessState="No access"
        emptyState="Empty fallback"
      />
    )
    expect(noAccess.textContent).toContain("No access")
    expect(noAccess.textContent).not.toContain("Empty fallback")
  })

  it("does not mount denied panels or panels while loading", () => {
    const deniedMount = vi.fn(() => <span>Denied child</span>)
    function Denied() {
      deniedMount()
      return <span>Denied child</span>
    }
    const el = render(
      <AccessTabs
        accessLoading
        loadingState="Loading"
        tabs={[
          { ...tab("a", "", { moduleKey: "no" }), content: <Denied /> },
          tab("b", "Allowed", { moduleKey: "yes" }),
        ]}
        granularPermissions={{ yes: [] }}
      />
    )
    expect(el.textContent).toContain("Loading")
    expect(el.querySelector('[role="tab"]')).toBeNull()
    expect(deniedMount).not.toHaveBeenCalled()
    expect(el.textContent).not.toContain("Allowed")
  })

  it("keeps denied tabs visibly disabled without rendering their panel", () => {
    const el = render(
      <AccessTabs
        accessBehavior="disable"
        tabs={[
          tab("denied", "Secret", {
            moduleKey: "no",
            tooltip: "Restricted",
          }),
          tab("allowed", "Available"),
          tab("third", "Third"),
        ]}
        granularPermissions={{}}
      />
    )
    const denied = el.querySelector('[role="tab"][data-access-denied="true"]')
    expect(denied?.getAttribute("aria-disabled")).toBe("true")
    expect(el.textContent).not.toContain("Secret")
    expect(el.textContent).toContain("Available")
  })

  it("makes explicit disabled tabs non-selectable and skips them for fallback", () => {
    const onValueChange = vi.fn()
    const el = render(
      <AccessTabs
        defaultValue="disabled"
        onValueChange={onValueChange}
        tabs={[
          tab("disabled", "No panel", { disabled: true }),
          tab("active", "Active"),
          tab("other", "Other"),
        ]}
      />
    )
    expect(el.querySelector('[role="tab"][aria-selected="true"]')?.textContent).toBe(
      "active"
    )
    expect(el.textContent).not.toContain("No panel")
    expect(onValueChange).not.toHaveBeenCalledWith("disabled")
  })

  it("supports ability requirements and cannot use them to bypass module denial", () => {
    const can = vi.fn(() => true)
    const el = render(
      <UiRuntimeProvider runtime={{ ability: { can } }}>
        <AccessTabs
          tabs={[
            tab("module-denied", "Denied", {
              moduleKey: "no",
              permission: { action: "read", subject: "shared" },
            }),
            tab("permission", "Allowed", {
              permission: { action: "read", subject: "shared" },
            }),
          ]}
          granularPermissions={{}}
        />
      </UiRuntimeProvider>
    )
    expect(el.textContent).not.toContain("Denied")
    expect(el.textContent).toContain("Allowed")
    expect(can).toHaveBeenCalledWith("read", "shared")
  })

  it("allows canAccess to deny but not grant module access", () => {
    const canAccess = vi.fn(() => true)
    const el = render(
      <AccessTabs
        tabs={[
          tab("denied", "Denied", { moduleKey: "no" }),
          tab("allowed", "Allowed"),
        ]}
        granularPermissions={{}}
        canAccess={canAccess}
      />
    )
    expect(el.textContent).not.toContain("Denied")
    expect(canAccess).toHaveBeenCalledTimes(1)
  })

  it("renders icons, badges and merges class overrides", () => {
    function Icon({ className }: { className?: string }) {
      return <svg className={className} />
    }
    const el = render(
      <AccessTabs
        classNames={{ root: "root-custom", trigger: "trigger-custom", icon: "icon-custom" }}
        tabs={[
          tab("a", "Panel A", {
            icon: Icon,
            badge: "3",
            triggerClassName: "one-off",
          }),
          tab("b", "Panel B", { icon: <i>node icon</i> }),
        ]}
      />
    )
    expect(el.querySelector(".root-custom")).not.toBeNull()
    expect(el.querySelector(".trigger-custom.one-off")).not.toBeNull()
    expect(el.querySelector(".icon-custom")).not.toBeNull()
    expect(el.textContent).toContain("3")
    expect(el.textContent).toContain("node icon")
  })

  it("warns when module grants are missing and fails closed", () => {
    const warning = vi.spyOn(console, "warn").mockImplementation(() => {})
    const el = render(
      <AccessTabs tabs={[tab("private", "Private", { moduleKey: "m" })]} />
    )
    expect(el.textContent).not.toContain("Private")
    expect(warning).toHaveBeenCalled()
  })
})

