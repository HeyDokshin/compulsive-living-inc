/**
 * A talk with the guest of a holiday: their words in a speech bubble, the answers beside it, and their
 * stall of wares on the day itself.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class EventsGuestPage extends WindowPage {
  /** The speech bubble has no role, label or test id: its class is the only handle on it. */
  readonly speech: Locator
  readonly buyButton: Locator
  readonly backButton: Locator
  readonly chatButton: Locator
  readonly byeButton: Locator

  constructor(page: Page) {
    super(page, 'events:guest', 'Гость острова')
    this.speech = this.dialog.locator('.cl-dialogue')
    this.buyButton = this.dialog.getByRole('button', { name: 'Купить', exact: true })
    this.backButton = this.dialog.getByRole('button', { name: 'Назад', exact: true })
    this.chatButton = this.dialog.getByRole('button', { name: 'Поболтать', exact: true })
    this.byeButton = this.dialog.getByRole('button', { name: 'Пока!', exact: true })
  }

  /** An answer by its words: what other plugins have the guest offer. */
  choice(label: string | RegExp): Locator {
    return this.dialog.getByRole('button', { name: label, exact: true })
  }

  /** A thing on the guest's stall, by its name (its price is part of it). */
  ware(name: string): Locator {
    return this.dialog.getByRole('button', { name })
  }

  async skipTyping(): Promise<void> {
    await this.speech.click()
    await expect(this.speech, 'the line should be shown whole once it is clicked').not.toHaveAttribute('data-typing')
  }

  async chat(): Promise<void> {
    await this.chatButton.click()
  }

  async answer(label: string | RegExp): Promise<void> {
    await this.choice(label).click()
  }

  async browseWares(): Promise<void> {
    await this.buyButton.click()
  }

  async buy(name: string): Promise<void> {
    await this.ware(name).click()
  }

  async leaveWares(): Promise<void> {
    await this.backButton.click()
  }

  async sayBye(): Promise<void> {
    await this.byeButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, "the guest's talk should have its cross").toBeVisible()
  }

  async assertSpeaking(): Promise<void> {
    await expect(this.speech, 'the guest should be saying something').toBeVisible()
  }

  async assertSaid(text: string | RegExp): Promise<void> {
    await expect(this.speech, 'the guest should have said the line').toContainText(text)
  }

  async assertAnswersOffered(): Promise<void> {
    await expect(this.chatButton, 'a chat should be offered once the line is said').toBeVisible()
    await expect(this.byeButton, 'a goodbye should be offered once the line is said').toBeVisible()
  }

  async assertBrowsingWares(): Promise<void> {
    await expect(this.backButton, 'the stall should offer a way back').toBeVisible()
    await expect(this.chatButton, 'the usual answers should give way to the stall').toBeHidden()
  }
}
