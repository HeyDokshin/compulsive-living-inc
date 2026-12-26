/**
 * The island atlas as a player reads it: the lighthouse story on its first tab, the way to the finale
 * on its last and, once the way into the lighthouse is cleared, Efim's pages between them (a map, the finds, his notes).
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class LighthouseAtlasPage extends WindowPage {
  readonly storyTab: Locator
  readonly pagesTab: Locator
  readonly pages: Locator

  constructor(page: Page) {
    super(page, 'lighthouse:atlas', 'Атлас острова')
    this.storyTab = this.dialog.getByRole('tab', { name: 'История маяка' })
    this.pagesTab = this.dialog.getByRole('tab', { name: 'Страницы Ефима' })
    this.pages = this.dialog.getByRole('list', { name: 'Страницы Ефима' }).getByRole('button')
  }

  pageRow(title: string): Locator {
    return this.pages.filter({ hasText: title })
  }

  async readStory(): Promise<void> {
    await this.storyTab.click()
  }

  async turnToPage(title: string): Promise<void> {
    await this.pagesTab.click()
    await this.pageRow(title).click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.storyTab, "the atlas should always have the lighthouse story's tab").toBeVisible()
  }

  async assertStoryShown(): Promise<void> {
    await expect(this.storyTab, 'the lighthouse story should be the open tab').toHaveAttribute('aria-selected', 'true')
  }

  async assertPageShown(title: string): Promise<void> {
    await expect(this.pageRow(title), `the atlas page ${title} should be the open one`).toHaveAttribute('aria-current', 'true')
  }

  async assertPagesLocked(): Promise<void> {
    await expect(this.pagesTab, 'the pages should not be offered while the atlas is locked in the lighthouse').toHaveCount(0)
  }

  async assertPagesOffered(count: number): Promise<void> {
    await this.pagesTab.click()
    await expect(this.pages, `the atlas should offer ${count} pages`).toHaveCount(count)
  }
}
