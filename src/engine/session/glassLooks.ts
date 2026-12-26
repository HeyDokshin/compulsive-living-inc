/** The glass of the interface: the island seen through it, only its colours, or nothing. */
export type GlassChoice = 'clear' | 'frosted' | 'solid'

/** Engine config values per choice of the glass, over those of the quality level (which may have no renderer's glass at all). */
export const GLASS_LOOKS: Record<GlassChoice, Record<string, number | boolean>> = {
  clear: { 'fx.glass.floor': 0.64, 'fx.glass.frost': 3, 'fx.glass.pane.frost': 12, 'fx.glass.pane.tintAmount': 0.3, 'fx.glass.pane.floor': 0.66 },
  frosted: { 'fx.glass.floor': 0.73, 'fx.glass.frost': 6, 'fx.glass.pane.frost': 38, 'fx.glass.pane.tintAmount': 0.5, 'fx.glass.pane.floor': 0.76 },
  solid: {
    'fx.glass.enabled': false,
    'fx.glass.floor': 1,
    'fx.glass.frost': 0,
    'fx.glass.pane.frost': 4,
    'fx.glass.pane.tintAmount': 1,
    'fx.glass.pane.floor': 1,
  },
}
