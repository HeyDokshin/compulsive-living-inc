/**
 * «Что сделать?»: asked when one cell can be acted on in two ways; a button per way. A bare window: it has no
 * cross, the player answers it or presses Esc (specs use dismiss()).
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class PlayerChoicePage extends WindowPage {
  readonly optionButtons: Locator

  constructor(page: Page) {
    super(page, 'player:choice', 'Что сделать?')
    this.optionButtons = this.dialog.getByRole('button')
  }

  optionButton(label: string): Locator {
    return this.dialog.getByRole('button', { name: label, exact: true })
  }

  async choose(label: string): Promise<void> {
    await this.optionButton(label).click()
  }

  async chooseFirst(): Promise<void> {
    await this.optionButtons.first().click()
  }

  async assertOptionOffered(label: string): Promise<void> {
    await expect(this.optionButton(label), `the choice should offer ${label}`).toBeVisible()
  }

  async assertOptionCount(count: number): Promise<void> {
    await expect(this.optionButtons, `the choice should offer ${count} things to do`).toHaveCount(count)
  }
}
