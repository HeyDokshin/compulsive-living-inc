/**
 * The bottles the player missed on the shore, kept to be opened later: a row for each with its button, or
 * a line saying that all of them are opened.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class BottlesRecoveryPage extends WindowPage {
  readonly openButtons: Locator

  constructor(page: Page) {
    super(page, 'bottles:recovery', 'Бутылки с берега')
    this.openButtons = this.dialog.getByRole('button', { name: 'Открыть', exact: true })
  }

  async openBottle(index = 0): Promise<void> {
    await this.openButtons.nth(index).click()
  }

  async assertWaiting(count: number): Promise<void> {
    await expect(this.openButtons, `${count} missed bottles should wait to be opened`).toHaveCount(count)
  }

  async assertNothingWaiting(): Promise<void> {
    await expect(this.openButtons, 'no missed bottle should wait to be opened').toHaveCount(0)
  }
}
