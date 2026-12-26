/**
 * The journal of festivals: when each comes and how far its story is; one of them opens step by step, and the
 * calendar opens at its day.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class FestivalsJournalPage extends WindowPage {
  readonly toCalendarButton: Locator
  readonly stepsButton: Locator

  constructor(page: Page) {
    super(page, 'festivals:journal', 'Праздники')
    this.toCalendarButton = this.dialog.getByRole('button', { name: 'В календарь', exact: true })
    this.stepsButton = this.dialog.getByRole('button', { name: 'По шагам', exact: true })
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, 'the journal of festivals should say how to close it').toBeVisible()
  }

  async assertTells(text: string | RegExp): Promise<void> {
    await expect(this.dialog, 'the journal of festivals should tell of it').toContainText(text)
  }
}
