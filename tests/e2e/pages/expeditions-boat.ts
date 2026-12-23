/**
 * Osya's boat as a player uses it: a card for each islet with what is found there, a button to sail to it
 * (only from the home island), and the way to Nora's notes.
 *
 * `sailButton(place)` finds an islet's card by a class (`.cl-card`) as a last resort: the card has no role or
 * label, and every card's button is named the same.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class ExpeditionsBoatPage extends WindowPage {
  readonly sailButtons: Locator
  readonly journalButton: Locator

  constructor(page: Page) {
    super(page, 'expeditions:boat', 'Лодка Оси')
    this.sailButtons = this.dialog.getByRole('button', { name: 'Поплыть', exact: true })
    this.journalButton = this.dialog.getByRole('button', { name: 'Записки Норы' })
  }

  sailButton(place: string): Locator {
    return this.dialog.locator('.cl-card').filter({ hasText: place }).getByRole('button', { name: 'Поплыть', exact: true })
  }

  async sailTo(place: string): Promise<void> {
    await this.sailButton(place).click()
  }

  async sailToFirst(): Promise<void> {
    await this.sailButtons.first().click()
  }

  async openJournal(): Promise<void> {
    await this.journalButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.journalButton, "the boat should always lead to Nora's notes").toBeVisible()
  }

  async assertCanSail(): Promise<void> {
    await expect(this.sailButtons.first(), 'from the home island the boat should offer to sail').toBeVisible()
  }

  async assertCanSailTo(place: string): Promise<void> {
    await expect(this.sailButton(place), `the boat should offer to sail to ${place}`).toBeVisible()
  }

  async assertAway(): Promise<void> {
    await expect(this.sailButtons, 'on an islet the boat should only list the places').toHaveCount(0)
  }
}
