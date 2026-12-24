/**
 * The neighbours' stories: a tab for each story the player has heard of, its chapters with what there is
 * to do, the talks to hear again, and the letters of those who are away.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class StoriesJournalPage extends WindowPage {
  readonly storyTabs: Locator
  readonly readLetterButton: Locator
  readonly replayOpeningButtons: Locator
  readonly replayEndingButtons: Locator

  constructor(page: Page) {
    super(page, 'stories:journal', 'Истории соседей')
    this.storyTabs = this.dialog.getByRole('tab')
    this.readLetterButton = this.dialog.getByRole('button', { name: 'Прочитать письмо' })
    this.replayOpeningButtons = this.dialog.getByRole('button', { name: 'Вспомнить начало', exact: true })
    this.replayEndingButtons = this.dialog.getByRole('button', { name: 'Вспомнить финал главы', exact: true })
  }

  /** The tab of a story, by the name of the neighbour it is about. */
  storyTab(neighbour: string): Locator {
    return this.dialog.getByRole('tab', { name: neighbour })
  }

  /** A way to answer by letter, by what is handed over. */
  letterAnswer(label: string): Locator {
    return this.dialog.getByRole('button', { name: label })
  }

  async showStory(neighbour: string): Promise<void> {
    await this.storyTab(neighbour).click()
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
    await expect(this.closeButton, 'the journal of stories should have its cross').toBeVisible()
  }

  async assertNoStories(): Promise<void> {
    await expect(this.storyTabs, 'no story should be in the journal before a neighbour is met').toHaveCount(0)
  }

  async assertStoryListed(neighbour: string): Promise<void> {
    await expect(this.storyTab(neighbour), `the story of ${neighbour} should have its tab`).toBeVisible()
  }

  async assertStoryShown(neighbour: string): Promise<void> {
    await expect(this.storyTab(neighbour), `the story of ${neighbour} should be the open one`).toHaveAttribute('aria-selected', 'true')
  }

  async assertLetterWaiting(): Promise<void> {
    await expect(this.readLetterButton, 'a story told by letter should offer the letter').toBeVisible()
  }
}
