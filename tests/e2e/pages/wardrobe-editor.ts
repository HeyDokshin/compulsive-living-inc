/**
 * The atelier: who one is on the island. Four pages — me, hair, face, clothes — of chips and color swatches,
 * and under them the buttons that turn the character, dress it at random, and say it is done. While the
 * character of a new island is being made the window has no cross and no name field, and its last button
 * reads «Это я!».
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export type WardrobePage = 'Я' | 'Причёска' | 'Лицо' | 'Одежда'
export type Garment = 'Верх' | 'Пальто' | 'Брюки' | 'Обувь' | 'Сумка' | 'Шарф' | 'Шапка' | 'Очки'
export type Weave = 'Гладь' | 'Рубчик' | 'Саржа' | 'Рогожка'

export class WardrobeEditorPage extends WindowPage {
  readonly pages: Locator
  readonly meTab: Locator
  readonly hairTab: Locator
  readonly faceTab: Locator
  readonly clothesTab: Locator
  readonly nameInput: Locator
  readonly editableOutfitButton: Locator
  readonly garmentSelect: Locator
  readonly originalFabricButton: Locator
  readonly turnLeftButton: Locator
  readonly turnRightButton: Locator
  readonly randomizeButton: Locator
  readonly finishButton: Locator
  readonly thatsMeButton: Locator
  readonly doneButton: Locator

  constructor(page: Page) {
    super(page, 'wardrobe:editor', 'Ателье')
    this.pages = this.dialog.getByRole('tablist')
    this.meTab = this.pages.getByRole('tab', { name: 'Я', exact: true })
    this.hairTab = this.pages.getByRole('tab', { name: 'Причёска', exact: true })
    this.faceTab = this.pages.getByRole('tab', { name: 'Лицо', exact: true })
    this.clothesTab = this.pages.getByRole('tab', { name: 'Одежда', exact: true })
    this.nameInput = this.dialog.getByRole('textbox', { name: 'Как тебя зовут?' })
    this.editableOutfitButton = this.dialog.getByRole('button', { name: 'Перейти к раздельной одежде', exact: true })
    this.garmentSelect = this.dialog.getByLabel('Ткань и отделка')
    this.originalFabricButton = this.dialog.getByRole('button', { name: 'Исходная ткань', exact: true })
    this.turnLeftButton = this.dialog.getByRole('button', { name: '↺', exact: true })
    this.turnRightButton = this.dialog.getByRole('button', { name: '↻', exact: true })
    this.randomizeButton = this.dialog.getByRole('button', { name: '🎲', exact: true })
    this.finishButton = this.dialog.getByRole('button', { name: /^(Это я!|Готово)$/ })
    this.thatsMeButton = this.dialog.getByRole('button', { name: 'Это я!', exact: true })
    this.doneButton = this.dialog.getByRole('button', { name: 'Готово', exact: true })
  }

  tab(name: WardrobePage): Locator {
    return this.pages.getByRole('tab', { name, exact: true })
  }

  /** A chip of the open page — a ready look, a hairstyle, a hat, a kind of eyes… — by its name. */
  option(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true })
  }

  /** A color swatch, by what it colors and the color's name, e.g. `swatch('Кожа', …)`. */
  swatch(channel: string, color: string): Locator {
    return this.dialog.getByRole('button', { name: `${channel}: ${color}`, exact: true })
  }

  /** A choice of the fabric's finish on the clothes page: its kind, a dye (named by its hex code) or a motif. */
  finishChoice(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true })
  }

  async openPage(name: WardrobePage): Promise<void> {
    await this.tab(name).click()
  }

  async rename(name: string): Promise<void> {
    await this.meTab.click()
    await this.nameInput.fill(name)
  }

  async choose(name: string): Promise<void> {
    await this.option(name).click()
  }

  async chooseColor(channel: string, color: string): Promise<void> {
    await this.swatch(channel, color).click()
  }

  async switchToEditableOutfit(): Promise<void> {
    await this.editableOutfitButton.click()
  }

  async chooseGarment(garment: Garment): Promise<void> {
    await this.clothesTab.click()
    await this.garmentSelect.selectOption({ label: garment })
  }

  async chooseWeave(weave: Weave): Promise<void> {
    await this.dialog.getByRole('button', { name: weave, exact: true }).click()
  }

  async chooseFinish(name: string): Promise<void> {
    await this.finishChoice(name).click()
  }

  async restoreFabric(): Promise<void> {
    await this.originalFabricButton.click()
  }

  async turnLeft(): Promise<void> {
    await this.turnLeftButton.click()
  }

  async turnRight(): Promise<void> {
    await this.turnRightButton.click()
  }

  async randomize(): Promise<void> {
    await this.randomizeButton.click()
  }

  async finish(): Promise<void> {
    await this.finishButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.meTab, 'the atelier should have its first page').toBeVisible()
    await expect(this.turnLeftButton, 'the atelier should let the character be turned left').toBeVisible()
    await expect(this.turnRightButton, 'the atelier should let the character be turned right').toBeVisible()
    await expect(this.randomizeButton, 'the atelier should offer a look at random').toBeVisible()
    await expect(this.finishButton, 'the atelier should have the button that ends it').toBeVisible()
  }

  async assertCreating(): Promise<void> {
    await expect(this.thatsMeButton, 'a character being made should end with «Это я!»').toBeVisible()
    await expect(this.closeButton, 'the atelier should not close before the character is made').toBeHidden()
  }

  async assertEditing(): Promise<void> {
    await expect(this.doneButton, 'a character being changed should end with «Готово»').toBeVisible()
    await expect(this.closeButton, 'the atelier should have its cross once the character is made').toBeVisible()
  }

  async assertPageOpen(name: WardrobePage): Promise<void> {
    await expect(this.tab(name), `the page «${name}» should be the open one`).toHaveAttribute('aria-selected', 'true')
  }

  async assertAllPagesOffered(): Promise<void> {
    await expect(this.pages.getByRole('tab'), 'a character with a style of its own should have all four pages').toHaveCount(4)
  }

  async assertName(name: string): Promise<void> {
    await expect(this.nameInput, `the character should be called ${name}`).toHaveValue(name)
  }

  async assertColorChosen(channel: string, color: string): Promise<void> {
    await expect(this.swatch(channel, color), `${color} should be the chosen color of «${channel}»`).toHaveAttribute('aria-pressed', 'true')
  }

  async assertWeaveChosen(weave: Weave): Promise<void> {
    await expect(this.dialog.getByRole('button', { name: weave, exact: true }), `the fabric should be woven as «${weave}»`).toHaveAttribute(
      'aria-pressed',
      'true',
    )
  }
}
