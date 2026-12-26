/**
 * The whole map of the place the player is in: a drawn sheet and its named places. A place is shown closer,
 * kept among the favourites; and one who is lost is brought home.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class MinimapFullPage extends WindowPage {
  /** The drawn map. A canvas has no role or label: found by its tag, the only canvas in the window (FullMap → MapCanvas). */
  readonly mapCanvas: Locator

  readonly closerButton: Locator
  readonly favouriteButton: Locator
  readonly rescueButton: Locator
  readonly homeButton: Locator

  constructor(page: Page) {
    super(page, 'minimap:full', 'Карта')
    this.mapCanvas = this.dialog.locator('canvas')
    this.closerButton = this.action('Показать')
    this.favouriteButton = this.action('В избранное')
    this.rescueButton = this.action('Служба спасения')
    this.homeButton = this.action('Домой!')
  }

  async addFavourite(place: string): Promise<void> {
    await this.thing(place).hover()
    await this.favouriteButton.click()
  }

  async callRescue(): Promise<void> {
    await this.rescueButton.click()
    await this.homeButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, 'the map should have its close button').toBeVisible()
    await expect(this.mapCanvas, 'the map should be drawn').toBeVisible()
  }
}
