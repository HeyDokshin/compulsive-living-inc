/**
 * The whole map of the place the player is in: a drawn sheet and its legend. Nothing on it is pressed; it is
 * looked at and closed.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class MinimapFullPage extends WindowPage {
  /** The drawn map. A canvas has no role or label: found by its tag, the only canvas in the window (FullMap → MapCanvas). */
  readonly mapCanvas: Locator

  constructor(page: Page) {
    super(page, 'minimap:full', 'Карта')
    this.mapCanvas = this.dialog.locator('canvas')
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, 'the map should have its close button').toBeVisible()
    await expect(this.mapCanvas, 'the map should be drawn').toBeVisible()
  }
}
