/**
 * A conversation with a neighbour: their words type themselves out in a speech bubble, the answers appear
 * beside it once they are done, and gifts are picked from a grid of what the player carries.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class VillagersTalkPage extends WindowPage {
  /** The speech bubble has no role, label or test id: its class is the only handle on it. */
  readonly speech: Locator
  readonly chatButton: Locator
  readonly giftButton: Locator
  readonly backButton: Locator
  readonly askForRequestButton: Locator
  readonly handOverRequestButton: Locator
  readonly byeButton: Locator
  readonly askToStayButton: Locator
  readonly leaveItToThemButton: Locator
  readonly wishLuckButton: Locator

  constructor(page: Page) {
    super(page, 'villagers:talk', 'Разговор')
    this.speech = this.dialog.locator('.cl-dialogue')
    this.chatButton = this.dialog.getByRole('button', { name: 'Поболтать', exact: true })
    this.giftButton = this.dialog.getByRole('button', { name: 'Подарить', exact: true })
    this.backButton = this.dialog.getByRole('button', { name: 'Назад', exact: true })
    this.askForRequestButton = this.dialog.getByRole('button', { name: /^(Помочь чем-нибудь\?|Что принести\?)$/ })
    this.handOverRequestButton = this.dialog.getByRole('button', { name: /^Отдать / })
    this.byeButton = this.dialog.getByRole('button', { name: 'Пока!', exact: true })
    this.askToStayButton = this.dialog.getByRole('button', { name: 'Оставайся!', exact: true })
    this.leaveItToThemButton = this.dialog.getByRole('button', { name: 'Решать тебе, я пойму', exact: true })
    this.wishLuckButton = this.dialog.getByRole('button', { name: 'Удачи на новом месте', exact: true })
  }

  /** An answer by its words: the answers to their question of the day, and what other plugins add. */
  choice(label: string | RegExp): Locator {
    return this.dialog.getByRole('button', { name: label, exact: true })
  }

  /** A thing in the grid of gifts, by its name (a stack is named by its count, so the title is matched too). */
  giftItem(name: string): Locator {
    return this.dialog.getByRole('button').and(this.dialog.getByTitle(name, { exact: true }))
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

  async give(name: string): Promise<void> {
    await this.giftButton.click()
    await this.giftItem(name).click()
  }

  async cancelGift(): Promise<void> {
    await this.backButton.click()
  }

  async askWhatToBring(): Promise<void> {
    await this.askForRequestButton.click()
  }

  async handOverRequest(): Promise<void> {
    await this.handOverRequestButton.click()
  }

  async askToStay(): Promise<void> {
    await this.askToStayButton.click()
  }

  async leaveItToThem(): Promise<void> {
    await this.leaveItToThemButton.click()
  }

  async wishLuck(): Promise<void> {
    await this.wishLuckButton.click()
  }

  async sayBye(): Promise<void> {
    await this.byeButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, 'the conversation should have its cross').toBeVisible()
  }

  async assertSpeaking(): Promise<void> {
    await expect(this.speech, 'the neighbour should be saying something').toBeVisible()
  }

  async assertSaid(text: string | RegExp): Promise<void> {
    await expect(this.speech, 'the neighbour should have said the line').toContainText(text)
  }

  async assertAnswersOffered(): Promise<void> {
    await expect(this.chatButton, 'a chat should be offered once the line is said').toBeVisible()
    await expect(this.byeButton, 'a goodbye should be offered once the line is said').toBeVisible()
  }

  async assertChoosingGift(): Promise<void> {
    await expect(this.backButton, 'the grid of gifts should offer a way back').toBeVisible()
    await expect(this.chatButton, 'the usual answers should give way to the gifts').toBeHidden()
  }

  async assertLeavingAsked(): Promise<void> {
    await expect(this.askToStayButton, 'a neighbour about to move should be offered to stay').toBeVisible()
    await expect(this.wishLuckButton, 'a neighbour about to move should be offered a farewell').toBeVisible()
  }
}
