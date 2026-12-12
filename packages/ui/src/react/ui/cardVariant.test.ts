import { describe, expect, it } from "vitest"
import { cn } from "../../core/cn"
import { cardVariantTone, type CardVariant } from "./cardVariant"

/**
 * The shared card-tint contract. `StatCard`, `ChartCard`,
 * `BreakdownChartCard` and `SettingsCard` all resolve one `variant` through
 * this single map — a tone missing here renders uncoloured there, so the
 * coverage is pinned rather than re-verified per consumer.
 */
const variants: CardVariant[] = [
  "default",
  "success",
  "warning",
  "danger",
  "info",
  "accent",
  "muted",
]

const tonedVariants: CardVariant[] = [
  "success",
  "warning",
  "danger",
  "info",
  "accent",
]

describe("cardVariantTone", () => {
  it("covers every variant with a card wash plus icon-chip and value ink", () => {
    for (const variant of variants) {
      const tone = cardVariantTone[variant]
      expect(typeof tone.card).toBe("string")
      expect(typeof tone.overlay).toBe("string")
      expect(tone.iconBg).toBeTruthy()
      expect(tone.iconText).toBeTruthy()
      expect(typeof tone.value).toBe("string")
    }
  })

  it("keeps the card surface opaque and moves the tint to an overlay", () => {
    for (const variant of tonedVariants) {
      const tone = cardVariantTone[variant]
      expect(tone.card).toBe("bg-card")
      // The overlay is translucent by design; it must never live on `card`.
      expect(tone.overlay).toMatch(/^bg-/)
      expect(tone.overlay).toContain("/")
    }
    expect(cardVariantTone.default).toMatchObject({ card: "", overlay: "" })
    expect(cardVariantTone.muted).toMatchObject({ card: "", overlay: "" })
  })

  it("preserves the historical tint values on the overlay", () => {
    expect(cardVariantTone.success.overlay).toBe("bg-success-bg/50")
    expect(cardVariantTone.warning.overlay).toBe("bg-warning-bg/50")
    expect(cardVariantTone.info.overlay).toBe("bg-info-bg/50")
    expect(cardVariantTone.danger.overlay).toBe("bg-destructive/5")
    expect(cardVariantTone.accent.overlay).toBe("bg-primary/5")
  })

  it("no longer lets a tone class replace the opaque card background", () => {
    // Mirrors the SettingsCard composition: appending `.card` after `bg-card`
    // must leave an opaque surface. (twMerge still treats `bg-card` and
    // `bg-success-bg/50` as one group — which is exactly why the tint is
    // painted on its own layer instead of the card element.)
    expect(cn("bg-card", cardVariantTone.success.card)).toBe("bg-card")

    // The overlay element receives only the tint, so nothing competes with the
    // card's `bg-card` in the first place.
    const overlayClasses = cn(
      "pointer-events-none absolute inset-0 -z-10",
      cardVariantTone.success.overlay
    )
    expect(overlayClasses).toContain("bg-success-bg/50")
    expect(overlayClasses).not.toContain("bg-card")
  })

  it("keeps the StatCard trend-pill colours on the shared tones", () => {
    expect(cardVariantTone.success).toMatchObject({
      iconBg: "bg-success-bg",
      iconText: "text-success",
    })
    expect(cardVariantTone.danger).toMatchObject({
      iconBg: "bg-destructive/10",
      iconText: "text-destructive",
    })
  })
})
