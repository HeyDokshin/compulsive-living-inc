/**
 * The atelier: who one is on the island. Pages — the ready-made characters and the things to wear in pictures (a press puts
 * it on), how one is built, the face (whose head, its colours, the eyes, the brows, what is drawn on it) and the clothes (whose they are, their colours and cloths), the outfits kept and their code, trying on; under the sheet: turn the
 * character, somebody at random (but for the pages that are locked), take back, make again.
 * While the character of a new island is being made the window cannot be closed and has no name field, and its last
 * action reads «Это я!».
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

/** The lock (somebody at random keeps the page as it is) is on the face, the clothes, the things, and on «Сложение» of the first page. */
export type WardrobePage = 'Облик' | 'Лицо' | 'Одежда' | 'Вещи' | 'Образы' | 'Примерка'
export type WardrobeSection =
  | 'Люди'
  | 'Звери'
  | 'Сложение'
  | 'Голова'
  | 'Цвет'
  | 'Глаза'
  | 'Брови'
  | 'Рисунки'
  | 'Наряд'
  | 'Рубашка'
  | 'Верх'
  | 'Брюки'
  | 'Обувь'
  | 'Аксессуар'
  | 'Головной убор'
  | 'Очки'
  | 'У ушей'
  | 'На шее'
  | 'За спиной'
  | 'Сохранённые'
  | 'Код образа'
export type Weave = 'Гладь' | 'Рубчик' | 'Саржа' | 'Рогожка'

export class WardrobeEditorPage extends WindowPage {
  readonly pages: Locator
  readonly meTab: Locator
  readonly faceTab: Locator
  readonly clothesTab: Locator
  readonly thingsTab: Locator
  readonly nameInput: Locator
  readonly originalFabricButton: Locator
  readonly turnLeftButton: Locator
  readonly turnRightButton: Locator
  readonly randomizeButton: Locator
  readonly undoButton: Locator
  readonly redoButton: Locator
  readonly lockButton: Locator
  readonly asMadeButton: Locator
  readonly keepButton: Locator
  readonly codeInput: Locator
  readonly wearCodeButton: Locator
  readonly thatsMeButton: Locator

  constructor(page: Page) {
    super(page, 'wardrobe:editor', 'Ателье')
    this.pages = this.dialog.getByRole('tablist')
    this.meTab = this.pages.getByRole('tab', { name: 'Облик', exact: true })
    this.faceTab = this.pages.getByRole('tab', { name: 'Лицо', exact: true })
    this.clothesTab = this.pages.getByRole('tab', { name: 'Одежда', exact: true })
    this.thingsTab = this.pages.getByRole('tab', { name: 'Вещи', exact: true })
    this.nameInput = this.dialog.getByRole('textbox', { name: 'Как тебя зовут?' })
    this.originalFabricButton = this.dialog.getByRole('button', { name: 'Как было', exact: true })
    this.turnLeftButton = this.dialog.getByRole('button', { name: 'Повернуть −', exact: true })
    this.turnRightButton = this.dialog.getByRole('button', { name: 'Повернуть +', exact: true })
    this.randomizeButton = this.dialog.getByRole('button', { name: 'Случайно', exact: true })
    this.undoButton = this.dialog.getByRole('button', { name: 'Отменить', exact: true })
    this.redoButton = this.dialog.getByRole('button', { name: 'Вернуть', exact: true })
    this.lockButton = this.dialog.getByRole('button', { name: 'Не менять случайно', exact: true })
    this.asMadeButton = this.dialog.getByRole('button', { name: 'Снять всё, вернуть свои цвета', exact: true })
    this.keepButton = this.dialog.getByRole('button', { name: 'Сохранить нынешний', exact: true })
    this.codeInput = this.dialog.getByRole('textbox', { name: 'Код образа', exact: true })
    this.wearCodeButton = this.dialog.getByRole('button', { name: 'Надеть', exact: true })
    this.thatsMeButton = this.dialog.getByRole('button', { name: 'Это я!', exact: true })
  }

  tab(name: WardrobePage): Locator {
    return this.pages.getByRole('tab', { name, exact: true })
  }

  /** A picture of the open section — a body, a hat, a scarf… — by its name. */
  option(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true })
  }

  /** A color of the face or of a thing put on, by what it colors and the color's name, e.g. `swatch('Кожа', …)`. */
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

  async openSection(name: WardrobeSection): Promise<void> {
    await this.dialog.getByRole('button', { name, exact: true }).click()
  }

  /** The cloth of the thing put on. */
  async openCloth(): Promise<void> {
    await this.dialog.getByRole('button', { name: 'Ткань', exact: true }).click()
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

  async undo(): Promise<void> {
    await this.undoButton.click()
  }

  async redo(): Promise<void> {
    await this.redoButton.click()
  }

  /** Lock the open page, or open it again. */
  async toggleLock(): Promise<void> {
    await this.lockButton.click()
  }

  async restoreBody(): Promise<void> {
    await this.meTab.click()
    await this.asMadeButton.click()
  }

  async keepOutfit(): Promise<void> {
    await this.openPage('Образы')
    await this.keepButton.click()
  }

  async wearCode(code: string): Promise<void> {
    await this.openPage('Образы')
    await this.openSection('Код образа')
    await this.codeInput.fill(code)
    await this.wearCodeButton.click()
  }

  async finish(): Promise<void> {
    await this.thatsMeButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.meTab, 'the atelier should have its first page').toBeVisible()
    await expect(this.turnLeftButton, 'the atelier should let the character be turned left').toBeVisible()
    await expect(this.turnRightButton, 'the atelier should let the character be turned right').toBeVisible()
    await expect(this.randomizeButton, 'the atelier should offer a look at random').toBeVisible()
  }

  async assertCreating(): Promise<void> {
    await expect(this.thatsMeButton, 'a character being made should end with «Это я!»').toBeVisible()
    await expect(this.closeButton, 'the atelier should not close before the character is made').toBeHidden()
  }

  async assertEditing(): Promise<void> {
    await expect(this.thatsMeButton, 'a character made is not made again').toBeHidden()
    await expect(this.closeButton, 'the atelier should close once the character is made').toBeVisible()
  }

  async assertPageOpen(name: WardrobePage): Promise<void> {
    await expect(this.tab(name), `the page «${name}» should be the open one`).toHaveAttribute('aria-selected', 'true')
  }

  async assertAllPagesOffered(): Promise<void> {
    await expect(this.pages.getByRole('tab'), 'the atelier should have all its pages').toHaveCount(6)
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
