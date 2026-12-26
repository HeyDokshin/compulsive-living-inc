/**
 * The letters from the mailbox: the list of them on the left, the one being read on the right, with what
 * was tucked into its envelope.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class MailLettersPage extends WindowPage {
  readonly listenButton: Locator
  readonly stopListeningButton: Locator
  readonly collectGiftButton: Locator

  constructor(page: Page) {
    super(page, 'mail:letters', 'Письма')
    this.listenButton = this.dialog.getByRole('button', { name: 'Прослушать', exact: true })
    this.stopListeningButton = this.dialog.getByRole('button', { name: 'Остановить', exact: true })
    this.collectGiftButton = this.dialog.getByRole('button', { name: /^Забрать из письма/ })
  }

  /** The letters in the list from this sender (the latest first). */
  lettersFrom(sender: string): Locator {
    return this.dialog.getByRole('button', { name: sender })
  }

  async readLetterFrom(sender: string): Promise<void> {
    await this.lettersFrom(sender).first().click()
  }

  async collectGift(): Promise<void> {
    await this.collectGiftButton.click()
  }

  async listen(): Promise<void> {
    await this.listenButton.click()
  }

  async stopListening(): Promise<void> {
    await this.stopListeningButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, 'the letters should have their way out').toBeVisible()
  }

  async assertLetterFrom(sender: string): Promise<void> {
    await expect(this.lettersFrom(sender).first(), `a letter from ${sender} should be in the list`).toBeVisible()
  }

  async assertGiftWaiting(): Promise<void> {
    await expect(this.collectGiftButton, 'the open letter should offer what is in its envelope').toBeVisible()
  }

  async assertGiftCollected(): Promise<void> {
    await expect(this.collectGiftButton, 'nothing should be left to take from the open letter').toBeHidden()
  }
}
