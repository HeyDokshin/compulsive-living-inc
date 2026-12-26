/**
 * The bottles the player missed on the shore, kept to be opened later: the chosen one large over a row for each,
 * or a line saying that all of them are opened.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class BottlesRecoveryPage extends WindowPage {
  readonly things: Locator
  readonly takeButton: Locator

  constructor(page: Page) {
    super(page, 'bottles:recovery', 'Бутылки с берега')
    this.things = this.dialog.getByRole('list').getByRole('button')
    this.takeButton = this.dialog.getByRole('button', { name: 'Открыть', exact: true })
  }

  async openBottle(index = 0): Promise<void> {
    // (the pointer chooses the row it is over, a press takes it)
    await this.things.nth(index).click()
  }

  async assertWaiting(count: number): Promise<void> {
    await expect(this.things, `${count} missed bottles should wait to be opened`).toHaveCount(count)
  }

  async assertNothingWaiting(): Promise<void> {
    await expect(this.things, 'no missed bottle should wait to be opened').toHaveCount(0)
  }
}
