/** The milestones: every achievement as a tile; a press shows the steps of one, and the way back leads to them all. */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class QuestsMilestonesPage extends WindowPage {
  readonly tiles: Locator
  readonly steps: Locator
  readonly backButton: Locator

  constructor(page: Page) {
    super(page, 'quests:milestones', 'Вехи')
    this.tiles = this.dialog.getByRole('list', { name: 'Вехи', exact: true }).getByRole('button')
    this.steps = this.dialog.getByRole('listitem')
    this.backButton = this.dialog.getByRole('button', { name: 'Назад', exact: true })
  }

  async showSteps(name: string): Promise<void> {
    await this.dialog.getByRole('button', { name }).hover()
    await this.dialog.getByRole('button', { name: 'Ступени', exact: true }).click()
  }

  async assertStepsShown(): Promise<void> {
    await expect(this.steps.first(), 'the opened milestone should show its steps').toBeVisible()
    await expect(this.backButton, 'the steps should have a way back').toBeVisible()
  }
}
