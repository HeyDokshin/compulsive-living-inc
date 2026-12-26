/**
 * The neighbours' stories: a row for each story the player has heard of, its chapters with what there is
 * to do, the talks to hear again, and the letters of those who are away.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class StoriesJournalPage extends WindowPage {
  readonly stories: Locator
  readonly readLetterButton: Locator
  readonly replayOpeningButtons: Locator
  readonly replayEndingButtons: Locator

  constructor(page: Page) {
    super(page, 'stories:journal', 'Истории соседей')
    this.stories = this.dialog.getByRole('list', { name: 'Истории соседей' }).getByRole('button')
    // (in the chapter; the same is written under the sheet)
    this.readLetterButton = this.dialog.getByRole('button', { name: 'Прочитать письмо' }).first()
    this.replayOpeningButtons = this.dialog.getByRole('button', { name: 'Вспомнить начало', exact: true })
    this.replayEndingButtons = this.dialog.getByRole('button', { name: 'Вспомнить финал главы', exact: true })
  }

  /** The row of a story, by the name of the neighbour it is about. */
  story(neighbour: string): Locator {
    return this.stories.filter({ hasText: neighbour })
  }

  /** A way to answer by letter, by what is handed over. */
  letterAnswer(label: string): Locator {
    return this.dialog.getByRole('button', { name: label }).first()
  }

  async showStory(neighbour: string): Promise<void> {
    await this.story(neighbour).click()
  }

  async readLetter(): Promise<void> {
    await this.readLetterButton.click()
  }

  async answerByLetter(label: string): Promise<void> {
    await this.letterAnswer(label).click()
  }

  async replayOpening(chapter = 0): Promise<void> {
    await this.replayOpeningButtons.nth(chapter).click()
  }

  async replayEnding(chapter = 0): Promise<void> {
    await this.replayEndingButtons.nth(chapter).click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, 'the journal of stories should have its way out').toBeVisible()
  }

  async assertNoStories(): Promise<void> {
    await expect(this.stories, 'no story should be in the journal before a neighbour is met').toHaveCount(0)
  }

  async assertStoryListed(neighbour: string): Promise<void> {
    await expect(this.story(neighbour), `the story of ${neighbour} should have its row`).toBeVisible()
  }

  async assertStoryShown(neighbour: string): Promise<void> {
    await expect(this.story(neighbour), `the story of ${neighbour} should be the open one`).toHaveAttribute('aria-current', 'true')
  }

  async assertLetterWaiting(): Promise<void> {
    await expect(this.readLetterButton, 'a story told by letter should offer the letter').toBeVisible()
  }
}
