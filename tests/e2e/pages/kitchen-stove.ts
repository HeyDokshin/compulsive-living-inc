/**
 * The shared kitchen: cook a known dish, give the neighbours what they ask for on the errands board, bring
 * enough different things to a tasting, and fill the season's table.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class KitchenStovePage extends WindowPage {
  readonly cookTab: Locator
  readonly errandsTab: Locator
  readonly tastingsTab: Locator
  readonly ordersTab: Locator
  readonly cookButton: Locator
  /** One per open errand, in the board's order. */
  readonly giveButtons: Locator
  /** One per tasting not held yet, in the page's order. */
  readonly bringButtons: Locator
  /** One per season's table open now and not filled yet. */
  readonly handButtons: Locator

  constructor(page: Page) {
    super(page, 'kitchen:stove', 'Общая кухня')
    this.cookTab = this.dialog.getByRole('tab', { name: '🍳 Готовить', exact: true })
    this.errandsTab = this.dialog.getByRole('tab', { name: '📌 Поручения', exact: true })
    this.tastingsTab = this.dialog.getByRole('tab', { name: '🍽 Дегустации', exact: true })
    this.ordersTab = this.dialog.getByRole('tab', { name: '🧺 Сезонный стол', exact: true })
    this.cookButton = this.dialog.getByRole('button', { name: 'Приготовить', exact: true })
    this.giveButtons = this.dialog.getByRole('button', { name: 'Отдать', exact: true })
    this.bringButtons = this.dialog.getByRole('button', { name: 'Принести', exact: true })
    this.handButtons = this.dialog.getByRole('button', { name: 'Отдать, что есть', exact: true })
  }

  /** A known dish in the grid of the cooking page, by its name. */
  dish(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true })
  }

  async openCooking(): Promise<void> {
    await this.cookTab.click()
  }

  async openErrands(): Promise<void> {
    await this.errandsTab.click()
  }

  async openTastings(): Promise<void> {
    await this.tastingsTab.click()
  }

  async openSeasonTable(): Promise<void> {
    await this.ordersTab.click()
  }

  async chooseDish(name: string): Promise<void> {
    await this.dish(name).click()
  }

  async cook(name: string): Promise<void> {
    await this.dish(name).click()
    await this.cookButton.click()
  }

  async giveForErrand(row = 0): Promise<void> {
    await this.errandsTab.click()
    await this.giveButtons.nth(row).click()
  }

  async bringToTasting(row = 0): Promise<void> {
    await this.tastingsTab.click()
    await this.bringButtons.nth(row).click()
  }

  async handToSeasonTable(row = 0): Promise<void> {
    await this.ordersTab.click()
    await this.handButtons.nth(row).click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, "the kitchen's window should have its cross").toBeVisible()
    await expect(this.cookTab, 'the kitchen should have its page of cooking').toBeVisible()
    await expect(this.errandsTab, 'the kitchen should have its errands board').toBeVisible()
    await expect(this.tastingsTab, 'the kitchen should have its page of tastings').toBeVisible()
    await expect(this.ordersTab, "the kitchen should have its season's table").toBeVisible()
  }

  async assertCooking(): Promise<void> {
    await expect(this.cookTab, 'the page of cooking should be the open one').toHaveAttribute('aria-selected', 'true')
  }

  async assertErrands(): Promise<void> {
    await expect(this.errandsTab, 'the errands board should be the open page').toHaveAttribute('aria-selected', 'true')
  }

  async assertTastings(): Promise<void> {
    await expect(this.tastingsTab, 'the page of tastings should be the open one').toHaveAttribute('aria-selected', 'true')
  }

  async assertSeasonTable(): Promise<void> {
    await expect(this.ordersTab, "the season's table should be the open page").toHaveAttribute('aria-selected', 'true')
  }

  async assertDishKnown(name: string): Promise<void> {
    await expect(this.dish(name), `the dish ${name} should be known`).toBeVisible()
  }

  async assertDishUnknown(name: string): Promise<void> {
    await expect(this.dish(name), `the dish ${name} should not be known yet`).toBeHidden()
  }

  async assertCanCook(): Promise<void> {
    await expect(this.cookButton, 'the pockets should hold everything the dish takes').toBeEnabled()
  }

  async assertCannotCook(): Promise<void> {
    await expect(this.cookButton, 'the dish should lack something from the pockets').toBeDisabled()
  }

  async assertOpenErrands(count: number): Promise<void> {
    await expect(this.giveButtons, `the board should hold ${count} open errands`).toHaveCount(count)
  }
}
