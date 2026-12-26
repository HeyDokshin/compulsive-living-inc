/**
 * The box that buys what is in the pockets: a row per stack with what it is worth, the chosen one large beside
 * them with how many of it to sell, or everything at once (tools stay, and so does what the museum still lacks).
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class EconomySellPage extends WindowPage {
  /** One per row of things that can be sold, in the pockets' order. */
  readonly rows: Locator
  readonly sellButton: Locator
  readonly fewerButton: Locator
  readonly sellEverythingButton: Locator

  constructor(page: Page) {
    super(page, 'economy:sell', 'Ящик для продажи')
    this.rows = this.dialog.locator('.cl-cells')
    this.sellButton = this.action(/Продать$/)
    this.fewerButton = this.dialog.getByRole('button', { name: 'Сколько: Меньше', exact: true })
    this.sellEverythingButton = this.action(/Продать всё: /)
  }

  async sellOne(row = 0): Promise<void> {
    await this.rows.nth(row).hover()
    while (await this.fewerButton.isEnabled()) await this.fewerButton.click()
    await this.sellButton.click()
  }

  async sellStack(row = 0): Promise<void> {
    await this.rows.nth(row).hover()
    await this.sellButton.click()
  }

  async sellEverything(): Promise<void> {
    await this.sellEverythingButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, "the sell box's window should have its cross").toBeVisible()
  }

  async assertRows(count: number): Promise<void> {
    await expect(this.rows, `the box should offer to buy ${count} kinds of things`).toHaveCount(count)
  }

  async assertNothingToSell(): Promise<void> {
    await expect(this.rows, 'no thing should be offered for sale').toHaveCount(0)
    await expect(this.sellEverythingButton, 'selling everything should not be offered with nothing to sell').toBeHidden()
  }

  async assertEverythingOffered(): Promise<void> {
    await expect(this.sellEverythingButton, 'the box should offer to buy everything at once').toBeVisible()
  }
}
