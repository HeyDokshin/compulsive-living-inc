/**
 * Osya's boat as a player uses it: a tile for each islet with a small model of it, what is found there beside it,
 * and under the sheet the way to sail to the chosen one (only from the home island) and to Nora's notes.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class ExpeditionsBoatPage extends WindowPage {
  readonly islets: Locator
  readonly sailButton: Locator
  readonly journalButton: Locator

  constructor(page: Page) {
    super(page, 'expeditions:boat', 'Лодка Оси')
    this.islets = this.dialog.getByRole('list', { name: 'Острова' }).getByRole('button')
    this.sailButton = this.dialog.getByRole('button', { name: /^Поплыть/ })
    this.journalButton = this.dialog.getByRole('button', { name: 'Записки Норы' })
  }

  islet(place: string): Locator {
    return this.islets.filter({ hasText: place })
  }

  async sailTo(place: string): Promise<void> {
    await this.islet(place).focus()
    await this.sailButton.click()
  }

  async sailToFirst(): Promise<void> {
    await this.sailButton.click()
  }

  async openJournal(): Promise<void> {
    await this.journalButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.journalButton, "the boat should always lead to Nora's notes").toBeVisible()
  }

  async assertCanSail(): Promise<void> {
    await expect(this.sailButton, 'from the home island the boat should offer to sail').toBeVisible()
  }

  async assertCanSailTo(place: string): Promise<void> {
    await this.islet(place).focus()
    await expect(this.sailButton, `the boat should offer to sail to ${place}`).toBeVisible()
  }

  async assertAway(): Promise<void> {
    await expect(this.sailButton, 'on an islet the boat should only list the places').toHaveCount(0)
  }
}
