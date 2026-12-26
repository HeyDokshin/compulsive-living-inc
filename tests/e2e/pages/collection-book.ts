/**
 * The encyclopedia as a player leafs through it: a tab for each kind of find (with how many are found), a
 * grid of tiles — a found one is named, one not found yet is `???` and an outline — and the chosen one large.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export type CollectionKind = 'fish' | 'bug' | 'fossil' | 'mineral'

const KIND_TITLE: Record<CollectionKind, string> = { fish: 'Рыбы', bug: 'Насекомые', fossil: 'Окаменелости', mineral: 'Минералы' }

export class CollectionBookPage extends WindowPage {
  readonly fishTab: Locator
  readonly bugTab: Locator
  readonly fossilTab: Locator
  readonly mineralTab: Locator
  readonly unknownEntries: Locator
  /** Only those that can be met now, and back to all. */
  readonly onlyNowButton: Locator

  constructor(page: Page) {
    super(page, 'collection:book', 'Энциклопедия')
    this.fishTab = this.kindTab('fish')
    this.bugTab = this.kindTab('bug')
    this.fossilTab = this.kindTab('fossil')
    this.mineralTab = this.kindTab('mineral')
    this.unknownEntries = this.dialog.getByRole('button', { name: /^\?\?\?/ })
    this.onlyNowButton = this.dialog.getByRole('button', { name: 'Кто водится сейчас', exact: true })
  }

  kindTab(kind: CollectionKind): Locator {
    return this.dialog.getByRole('tab', { name: KIND_TITLE[kind] })
  }

  entry(name: string): Locator {
    // (its tick «В музее» is read with its name)
    return this.dialog.getByRole('button', { name: new RegExp(`^${name}(?![а-яё ])`, 'i') })
  }

  async showKind(kind: CollectionKind): Promise<void> {
    await this.kindTab(kind).click()
  }

  async readAbout(name: string): Promise<void> {
    await this.entry(name).click()
  }

  async lookAtUnknown(index = 0): Promise<void> {
    await this.unknownEntries.nth(index).click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.fishTab, 'the encyclopedia should have the tab of fish').toBeVisible()
    await expect(this.bugTab, 'the encyclopedia should have the tab of bugs').toBeVisible()
    await expect(this.fossilTab, 'the encyclopedia should have the tab of fossils').toBeVisible()
    await expect(this.mineralTab, 'the encyclopedia should have the tab of minerals').toBeVisible()
  }

  async assertKindShown(kind: CollectionKind): Promise<void> {
    await expect(this.kindTab(kind), `the tab of ${kind} should be the open one`).toHaveAttribute('aria-selected', 'true')
  }

  async assertFoundCount(kind: CollectionKind, found: number): Promise<void> {
    await expect(this.kindTab(kind), `the tab of ${kind} should count ${found} found`).toHaveText(new RegExp(`${KIND_TITLE[kind]} ${found}/\\d+`))
  }

  async assertKnown(name: string): Promise<void> {
    await expect(this.entry(name), `${name} should be an entry found already`).toBeVisible()
  }

  async assertNotKnown(name: string): Promise<void> {
    await expect(this.entry(name), `${name} should not be named before it is found`).toBeHidden()
  }

  async assertUnknownCount(count: number): Promise<void> {
    await expect(this.unknownEntries, `${count} entries of the open tab should still be unknown`).toHaveCount(count)
  }
}
