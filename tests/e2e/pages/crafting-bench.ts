/**
 * The workbench: the known recipes as a grid, the chosen one with what it takes and the button that makes it;
 * and a second page where a piece from the pockets is repainted with a color swatch.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class CraftingBenchPage extends WindowPage {
  readonly craftTab: Locator
  readonly paintTab: Locator
  readonly workshopsButton: Locator
  readonly craftButton: Locator

  constructor(page: Page) {
    super(page, 'crafting:bench', 'Верстак')
    this.craftTab = this.dialog.getByRole('tab', { name: '🔨 Мастерить', exact: true })
    this.paintTab = this.dialog.getByRole('tab', { name: /^🎨 Перекрасить \(\d+\)$/ })
    this.workshopsButton = this.dialog.getByRole('button', { name: 'Мастерские', exact: true })
    this.craftButton = this.dialog.getByRole('button', { name: 'Смастерить', exact: true })
  }

  /** A known recipe in the grid, by the name of what it makes; on the repaint page — a piece in the pockets. */
  item(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true })
  }

  /** A color (or a part's choice) of the chosen piece, by its name. */
  swatch(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true })
  }

  async chooseRecipe(name: string): Promise<void> {
    await this.item(name).click()
  }

  async chooseColor(name: string): Promise<void> {
    await this.swatch(name).click()
  }

  async craft(name: string): Promise<void> {
    await this.item(name).click()
    await this.craftButton.click()
  }

  async openCrafting(): Promise<void> {
    await this.craftTab.click()
  }

  async openRepainting(): Promise<void> {
    await this.paintTab.click()
  }

  async goToWorkshops(): Promise<void> {
    await this.workshopsButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, "the workbench's window should have its cross").toBeVisible()
    await expect(this.craftTab, 'the workbench should have its page of recipes').toBeVisible()
    await expect(this.paintTab, 'the workbench should have its page of repainting').toBeVisible()
  }

  async assertCrafting(): Promise<void> {
    await expect(this.craftTab, 'the page of recipes should be the open one').toHaveAttribute('aria-selected', 'true')
  }

  async assertRepainting(): Promise<void> {
    await expect(this.paintTab, 'the page of repainting should be the open one').toHaveAttribute('aria-selected', 'true')
  }

  async assertRecipeKnown(name: string): Promise<void> {
    await expect(this.item(name), `the recipe of ${name} should be known`).toBeVisible()
  }

  async assertRecipeUnknown(name: string): Promise<void> {
    await expect(this.item(name), `the recipe of ${name} should not be known yet`).toBeHidden()
  }

  async assertCanCraft(): Promise<void> {
    await expect(this.craftButton, 'the pockets should hold everything the recipe takes').toBeEnabled()
  }

  async assertCannotCraft(): Promise<void> {
    await expect(this.craftButton, 'the recipe should lack something from the pockets').toBeDisabled()
  }

  async assertColorChosen(name: string): Promise<void> {
    await expect(this.swatch(name), `the color ${name} should be the chosen one`).toHaveAttribute('aria-pressed', 'true')
  }
}
