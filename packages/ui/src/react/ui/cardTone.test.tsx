// @vitest-environment jsdom
import { act, type ReactElement } from "react"
import { afterEach, describe, expect, it } from "vitest"
import { createRoot, type Root } from "react-dom/client"
import { Card, CardContent } from "./card"
import { StatCard } from "./StatCard"
import { cardVariantTone, type CardVariant } from "./cardVariant"

;(
  globalThis as typeof globalThis & { IS_REACT_ACT_ENVIRONMENT: boolean }
).IS_REACT_ACT_ENVIRONMENT = true

const tonedVariants: CardVariant[] = [
  "success",
  "warning",
  "danger",
  "info",
  "accent",
]
const untintedVariants: CardVariant[] = ["default", "muted"]
const variants = [...untintedVariants, ...tonedVariants]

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
})

describe("Card tone overlay", () => {
  it.each(tonedVariants)(
    "renders the %s tint above an opaque card and below content",
    (variant) => {
      const el = render(
        <Card tone={variant}>
          <CardContent>Body</CardContent>
        </Card>
      )
      const card = el.querySelector<HTMLElement>('[data-slot="card"]')!
      const overlay = card.querySelector<HTMLElement>(
        '[data-slot="card-tone-overlay"]'
      )
      const content = card.querySelector<HTMLElement>(
        '[data-slot="card-content"]'
      )

      // Opaque base retained; the tint never lands on the card itself, so it
      // cannot win twMerge's bg-* group against `bg-card`.
      expect(card.classList.contains("bg-card")).toBe(true)
      expect(card.classList.contains(cardVariantTone[variant].overlay)).toBe(
        false
      )
      expect(card.classList.contains("relative")).toBe(true)
      expect(card.classList.contains("isolate")).toBe(true)

      // The tint lives on a decorative, non-interactive layer.
      expect(overlay).not.toBeNull()
      expect(overlay!.classList.contains(cardVariantTone[variant].overlay)).toBe(
        true
      )
      expect(overlay!.getAttribute("aria-hidden")).toBe("true")
      for (const cls of ["pointer-events-none", "absolute", "inset-0", "-z-10"])
        expect(overlay!.classList.contains(cls), cls).toBe(true)

      // Paint order: overlay first (behind), content stays a sibling.
      expect(card.firstElementChild).toBe(overlay)
      expect(content?.parentElement).toBe(card)
      expect(overlay!.contains(content)).toBe(false)
    }
  )

  it.each(untintedVariants)("renders no overlay for %s", (variant) => {
    const el = render(
      <Card tone={variant}>
        <CardContent>Body</CardContent>
      </Card>
    )
    const card = el.querySelector<HTMLElement>('[data-slot="card"]')!
    expect(card.querySelector('[data-slot="card-tone-overlay"]')).toBeNull()
    expect(card.classList.contains("bg-card")).toBe(true)
  })

  it("leaves an untinted Card unchanged", () => {
    const el = render(
      <Card>
        <CardContent>Body</CardContent>
      </Card>
    )
    const card = el.querySelector<HTMLElement>('[data-slot="card"]')!
    expect(card.querySelector('[data-slot="card-tone-overlay"]')).toBeNull()
    expect(card.classList.contains("relative")).toBe(false)
    expect(card.classList.contains("isolate")).toBe(false)
  })
})

describe("StatCard tones", () => {
  it.each(variants)(
    "keeps an opaque surface and composites the %s tone internally",
    (variant) => {
      const el = render(
        <StatCard label="Revenue" value={42} variant={variant} />
      )
      const card = el.querySelector<HTMLElement>('[data-slot="card"]')!
      const overlay = card.querySelector<HTMLElement>(
        '[data-slot="card-tone-overlay"]'
      )

      expect(card.classList.contains("bg-card")).toBe(true)
      // The old bug: a translucent tone class replacing bg-card.
      expect(card.className).not.toMatch(/\bbg-(success|warning|info)-bg\b/)
      expect(card.classList.contains("hover:bg-accent/5")).toBe(false)

      if (untintedVariants.includes(variant)) {
        expect(overlay).toBeNull()
      } else {
        expect(overlay).not.toBeNull()
        expect(
          overlay!.classList.contains(cardVariantTone[variant].overlay)
        ).toBe(true)
      }
    }
  )
})
