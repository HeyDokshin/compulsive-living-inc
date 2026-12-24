/**
 * The day's card: a greeting, the date and the season, a line from every plugin that has something to say
 * today, and the goodbye button that closes it.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class DailySummaryPage extends WindowPage {
  readonly goodbyeButton: Locator

  constructor(page: Page) {
    super(page, 'daily:summary', 'Новый день')
    this.goodbyeButton = this.dialog.getByRole('button', { name: 'Вот и всё на сегодня. Хорошего дня!', exact: true })
  }

  async sayGoodbye(): Promise<void> {
    await this.goodbyeButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, "the day's card should have its close button").toBeVisible()
    await expect(this.goodbyeButton, "the day's card should have its goodbye button").toBeVisible()
  }
}
