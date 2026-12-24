/**
 * The player's emotes (T): a row of buttons, one per emote; choosing one closes the window and shows it over
 * the player's head.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class EmotesWheelPage extends WindowPage {
  constructor(page: Page) {
    super(page, 'emotes:wheel', 'Эмоции')
  }

  emoteButton(name: string): Locator {
    return this.dialog.getByRole('button', { name })
  }

  async showEmote(name: string): Promise<void> {
    await this.emoteButton(name).click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, 'the emotes should have their close button').toBeVisible()
  }

  async assertEmoteOffered(name: string): Promise<void> {
    await expect(this.emoteButton(name), `the emote ${name} should be offered`).toBeVisible()
  }
}
