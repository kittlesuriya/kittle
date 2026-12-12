// @vitest-environment jsdom
import { act, type ReactElement } from "react"
import { afterEach, describe, expect, it, vi } from "vitest"
import { createRoot, type Root } from "react-dom/client"
import { MarqueeText } from "./marquee-text"

;(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

let root: Root | undefined
let host: HTMLDivElement | undefined

function render(element: ReactElement) {
  host = document.createElement("div")
  document.body.append(host)
  root = createRoot(host)
  act(() => root?.render(element))
  return host
}

afterEach(() => {
  if (root) act(() => root?.unmount())
  host?.remove()
  root = undefined
  host = undefined
  vi.unstubAllGlobals()
})

describe("MarqueeText", () => {
  it("animates only when measured text overflows its available width", () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      }
    )
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(100)
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockImplementation(
      () => 140
    )
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({
        matches: false,
        addEventListener() {},
        removeEventListener() {},
      }),
    })

    const el = render(<MarqueeText label="A long custom action label" />)

    expect(el.querySelector("[data-overflow]")).not.toBeNull()
    expect(el.querySelector(".marquee-track")).not.toBeNull()
    expect(el.querySelector('[aria-hidden="true"]')?.textContent).toBe(
      "A long custom action label"
    )
  })

  it("keeps labels static when they fit", () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      }
    )
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(200)
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(40)
    Object.defineProperty(window, "matchMedia", {
      configurable: true,
      value: () => ({
        matches: false,
        addEventListener() {},
        removeEventListener() {},
      }),
    })

    const el = render(<MarqueeText label="Short" />)

    expect(el.querySelector("[data-overflow]")).toBeNull()
    expect(el.querySelector(".marquee-track")).toBeNull()
    expect(el.textContent).toBe("Short")
  })
})
