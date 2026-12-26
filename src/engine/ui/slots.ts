/**
 * Places on screen where plugins can put UI. 'hud.top' is the middle of the top edge; 'hud.dock' the
 * tool bar at the bottom (glass buttons and pills side by side: `ui.DockButton`); 'hud.time' the row
 * under the map (the clock between the camera's turn buttons); 'hud.bottom' stands above the tool bar
 * (not clickable).
 */
export type UiSlot =
  'screen' | 'hud.top' | 'hud.topLeft' | 'hud.topRight' | 'hud.bottomLeft' | 'hud.bottom' | 'hud.dock' | 'hud.time' | 'hud.bottomRight' | 'hud.center' | 'menu'
/** Slots of the HUD ('menu' is drawn by the Esc menu). 'screen' covers the whole screen under the rest (overlays, bars). */
export const UI_SLOTS: UiSlot[] = [
  'screen',
  'hud.top',
  'hud.topLeft',
  'hud.topRight',
  'hud.bottomLeft',
  'hud.time',
  'hud.bottom',
  'hud.dock',
  'hud.bottomRight',
  'hud.center',
]
