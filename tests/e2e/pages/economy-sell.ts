/**
 * The box that buys what is in the pockets: a row per stack with its price, sold by one, by the stack, or
 * everything at once (tools stay, and so does what the museum still lacks).
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class EconomySellPage extends WindowPage {
  /** One per row of things that can be sold, in the pockets' order. */
  readonly sellOneButtons: Locator
  /** One per row that holds more than one of its thing, in the pockets' order. */
  readonly sellStackButtons: Locator
  readonly sellEverythingButton: Locator

  constructor(page: Page) {
    super(page, 'economy:sell', 'Ящик для продажи')
    this.sellOneButtons = this.dialog.getByRole('button', { name: 'Продать 1', exact: true })
    this.sellStackButtons = this.dialog.getByRole('button', { name: 'Все', exact: true })
    this.sellEverythingButton = this.dialog.getByRole('button', { name: /^Продать всё · / })
  }

  async sellOne(row = 0): Promise<void> {
    await this.sellOneButtons.nth(row).click()
  }

  async sellStack(row = 0): Promise<void> {
    await this.sellStackButtons.nth(row).click()
  }

  async sellEverything(): Promise<void> {
    await this.sellEverythingButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, "the sell box's window should have its cross").toBeVisible()
  }

  async assertRows(count: number): Promise<void> {
    await expect(this.sellOneButtons, `the box should offer to buy ${count} kinds of things`).toHaveCount(count)
  }

  async assertNothingToSell(): Promise<void> {
    await expect(this.sellOneButtons, 'no thing should be offered for sale').toHaveCount(0)
    await expect(this.sellEverythingButton, 'selling everything should not be offered with nothing to sell').toBeHidden()
  }

  async assertEverythingOffered(): Promise<void> {
    await expect(this.sellEverythingButton, 'the box should offer to buy everything at once').toBeVisible()
  }
}
