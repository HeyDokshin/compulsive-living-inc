/** How much the whole interface is enlarged (the theme's --ui-zoom). */
export const uiZoom = (): number => Number(getComputedStyle(document.documentElement).getPropertyValue('--ui-zoom')) || 1
