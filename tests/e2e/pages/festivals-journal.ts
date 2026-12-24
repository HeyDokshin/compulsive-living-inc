/**
 * The journal of festivals: each festival's parts and steps with their progress. It is only read — nothing
 * in it is pressed but the cross.
 */
import { expect, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class FestivalsJournalPage extends WindowPage {
  constructor(page: Page) {
    super(page, 'festivals:journal', 'Праздники')
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, 'the journal of festivals should have its cross').toBeVisible()
  }

  async assertTells(text: string | RegExp): Promise<void> {
    await expect(this.dialog, 'the journal of festivals should tell of it').toContainText(text)
  }
}
