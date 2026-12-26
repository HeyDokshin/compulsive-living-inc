/**
 * The gifts of the balloons the player missed, kept to be taken later: the chosen one large over a row for each,
 * or a line saying that all of them are taken.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class BalloonsRecoveryPage extends WindowPage {
  readonly things: Locator
  readonly takeButton: Locator

  constructor(page: Page) {
    super(page, 'balloons:recovery', 'Подарки шариков')
    this.things = this.dialog.getByRole('list').getByRole('button')
    this.takeButton = this.dialog.getByRole('button', { name: 'Забрать', exact: true })
  }

  async claimGift(index = 0): Promise<void> {
    // (the pointer chooses the row it is over, a press takes it)
    await this.things.nth(index).click()
  }

  async assertWaiting(count: number): Promise<void> {
    await expect(this.things, `${count} missed gifts should wait to be taken`).toHaveCount(count)
  }

  async assertNothingWaiting(): Promise<void> {
    await expect(this.things, 'no missed gift should wait to be taken').toHaveCount(0)
  }
}
