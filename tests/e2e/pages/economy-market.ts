/**
 * The board of the day's prices: one tile per category of goods with the last days as little bars. It is only
 * read — nothing on it can be pressed but the cross.
 */
import { expect, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class EconomyMarketPage extends WindowPage {
  constructor(page: Page) {
    super(page, 'economy:market', 'Цены дня')
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, "the prices' board should have its cross").toBeVisible()
  }
}
