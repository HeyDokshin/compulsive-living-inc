/**
 * The board of the day's prices: one row per category of goods, the dearest first, with the last days as little
 * bars. It is only read.
 */
import { expect, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class EconomyMarketPage extends WindowPage {
  constructor(page: Page) {
    super(page, 'economy:market', 'Цены дня')
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, "the prices' board should say how to close it").toBeVisible()
  }
}
