/**
 * The island atlas as a player reads it: the lighthouse story on its first tab and, once the way into the
 * lighthouse is cleared, a tab for each of Efim's pages (a map, the finds, his notes).
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class LighthouseAtlasPage extends WindowPage {
  readonly tabs: Locator
  readonly storyTab: Locator

  constructor(page: Page) {
    super(page, 'lighthouse:atlas', 'Атлас острова')
    this.tabs = this.dialog.getByRole('tab')
    this.storyTab = this.dialog.getByRole('tab', { name: 'История маяка' })
  }

  pageTab(title: string): Locator {
    return this.dialog.getByRole('tab', { name: title })
  }

  async readStory(): Promise<void> {
    await this.storyTab.click()
  }

  async turnToPage(title: string): Promise<void> {
    await this.pageTab(title).click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.storyTab, "the atlas should always have the lighthouse story's tab").toBeVisible()
  }

  async assertStoryShown(): Promise<void> {
    await expect(this.storyTab, 'the lighthouse story should be the open tab').toHaveAttribute('aria-selected', 'true')
  }

  async assertPageShown(title: string): Promise<void> {
    await expect(this.pageTab(title), `the atlas page ${title} should be the open tab`).toHaveAttribute('aria-selected', 'true')
  }

  async assertPagesLocked(): Promise<void> {
    await expect(this.tabs, 'only the story should be offered while the atlas is locked in the lighthouse').toHaveCount(1)
  }

  async assertPagesOffered(count: number): Promise<void> {
    await expect(this.tabs, `the atlas should offer the story and ${count} pages`).toHaveCount(count + 1)
  }
}
