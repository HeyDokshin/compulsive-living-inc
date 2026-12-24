/**
 * The gifts of the balloons the player missed, kept to be taken later: a row for each with its button, or
 * a line saying that all of them are taken.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class BalloonsRecoveryPage extends WindowPage {
  readonly claimButtons: Locator

  constructor(page: Page) {
    super(page, 'balloons:recovery', 'Воздушные подарки')
    this.claimButtons = this.dialog.getByRole('button', { name: 'Забрать', exact: true })
  }

  async claimGift(index = 0): Promise<void> {
    await this.claimButtons.nth(index).click()
  }

  async assertWaiting(count: number): Promise<void> {
    await expect(this.claimButtons, `${count} missed gifts should wait to be taken`).toHaveCount(count)
  }

  async assertNothingWaiting(): Promise<void> {
    await expect(this.claimButtons, 'no missed gift should wait to be taken').toHaveCount(0)
  }
}
