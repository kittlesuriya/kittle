// @vitest-environment jsdom
import * as React from "react"
import { act } from "react"
import { createRoot, type Root } from "react-dom/client"
import { afterEach, describe, expect, it } from "vitest"
import { z } from "zod"
import { SchemaForm } from "./SchemaForm"

const mounted: Array<{ root: Root; container: HTMLElement }> = []
;(
  globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }
).IS_REACT_ACT_ENVIRONMENT = true
Object.defineProperty(window, "matchMedia", {
  writable: true,
  value: () => ({
    matches: false,
    addEventListener() {},
    removeEventListener() {},
  }),
})

const schema = z.object({ name: z.string() })

function render(element: React.ReactElement) {
  const container = document.createElement("div")
  document.body.append(container)
  const root = createRoot(container)
  mounted.push({ root, container })
  act(() => root.render(element))
  return container
}

function actionButtons(container: HTMLElement) {
  return Array.from(
    container.querySelectorAll<HTMLButtonElement>(
      ".form-actions button[data-slot='button']"
    )
  )
}

/** Cancel, Reset, Submit — the built-in order. */
function threeButtons(container: HTMLElement) {
  const buttons = actionButtons(container)
  expect(buttons).toHaveLength(3)
  return buttons as [HTMLButtonElement, HTMLButtonElement, HTMLButtonElement]
}

function iconOf(button: HTMLButtonElement) {
  return button.querySelector('span[aria-hidden="true"]')
}

afterEach(() => {
  for (const { root, container } of mounted.splice(0)) {
    act(() => root.unmount())
    container.remove()
  }
})

describe("SchemaForm action icons", () => {
  it("renders default icons in the Cancel, Reset, Submit order", () => {
    const container = render(
      <SchemaForm
        schema={schema}
        onCancel={() => {}}
        onReset={() => {}}
        classNames={{ actions: "form-actions" }}
      />
    )
    const [cancel, reset, submit] = threeButtons(container)

    expect(cancel.querySelector(".lucide-x")).not.toBeNull()
    expect(reset.querySelector(".lucide-rotate-ccw")).not.toBeNull()
    expect(submit.querySelector(".lucide-check")).not.toBeNull()
    for (const button of [cancel, reset, submit])
      expect(iconOf(button)?.getAttribute("aria-hidden")).toBe("true")

    // Label text and the ALT+ENTER hint stay intact.
    expect(cancel.textContent).toContain("Cancel")
    expect(reset.textContent).toContain("Reset")
    expect(submit.textContent).toContain("Submit")
    expect(submit.querySelector("kbd")).not.toBeNull()
  })

  it("accepts custom icons and suppresses individual defaults with null", () => {
    const container = render(
      <SchemaForm
        schema={schema}
        onCancel={() => {}}
        onReset={() => {}}
        cancelIcon={null}
        resetIcon={<svg data-icon="reset" />}
        submitIcon={<svg data-icon="submit" />}
        classNames={{ actions: "form-actions" }}
      />
    )
    const [cancel, reset, submit] = threeButtons(container)

    expect(iconOf(cancel)).toBeNull()
    expect(cancel.textContent).toContain("Cancel")
    expect(reset.querySelector('[data-icon="reset"]')).not.toBeNull()
    expect(submit.querySelector('[data-icon="submit"]')).not.toBeNull()
    // Custom submit icons do not swallow the label or the hotkey hint.
    expect(submit.textContent).toContain("Submit")
    expect(submit.querySelector("kbd")).not.toBeNull()
  })

  it("only renders the submit icon when no Cancel/Reset handlers exist", () => {
    const container = render(
      <SchemaForm schema={schema} classNames={{ actions: "form-actions" }} />
    )
    const buttons = actionButtons(container)

    expect(buttons).toHaveLength(1)
    expect(buttons[0]!.querySelector(".lucide-check")).not.toBeNull()
  })

  it("lets renderActions bypass the built-in buttons entirely", () => {
    const container = render(
      <SchemaForm
        schema={schema}
        onCancel={() => {}}
        onReset={() => {}}
        classNames={{ actions: "form-actions" }}
        renderActions={() => <div data-custom-actions="" />}
      />
    )

    expect(container.querySelector("[data-custom-actions]")).not.toBeNull()
    expect(actionButtons(container)).toHaveLength(0)
  })

  it("keeps the submit icon visible while submitting", async () => {
    let release: (() => void) | undefined
    const pending = new Promise<void>((resolve) => {
      release = resolve
    })
    const container = render(
      <SchemaForm
        schema={schema}
        defaultValues={{ name: "Ada" }}
        onSubmit={() => pending}
        classNames={{ actions: "form-actions" }}
      />
    )
    const submitBefore = actionButtons(container)[0]!
    expect(submitBefore.textContent).toContain("Submit")

    const form = container.querySelector("form")!
    await act(async () => {
      form.requestSubmit()
      await Promise.resolve()
    })

    const submit = actionButtons(container)[0]!
    expect(submit.querySelector(".lucide-check")).not.toBeNull()
    // Submitting swaps the label (and drops the hint) but keeps the icon.
    expect(submit.textContent).toBe("Submitting…")
    expect(submit.querySelector("kbd")).toBeNull()

    await act(async () => {
      release?.()
      await pending
    })
  })
})
