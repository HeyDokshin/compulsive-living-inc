/**
 * The workshops: a trade is chosen along the top, its artisan speaks, and below are the trade's four pages —
 * its bench (lessons and the recipes learned so far), its orders, the finish of things from the pockets, and
 * its exhibitions.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class WorkshopsStudioPage extends WindowPage {
  readonly trades: Locator
  readonly benchButton: Locator
  readonly ordersButton: Locator
  readonly finishButton: Locator
  readonly exhibitionsButton: Locator
  readonly visitArtisanButton: Locator
  readonly startLessonButton: Locator
  readonly craftButton: Locator
  /** One per order of the trade, in its order. */
  readonly askArtisanButtons: Locator
  /** One per order not accepted yet, in the trade's order. */
  readonly submitWorkButtons: Locator
  /** One per exhibition not opened yet, the showcase last. */
  readonly openDisplayButtons: Locator
  readonly galleryButton: Locator
  readonly applyFinishButton: Locator
  readonly restoreFinishButton: Locator

  constructor(page: Page) {
    super(page, 'workshops:studio', 'Мастерские')
    this.trades = this.dialog.getByRole('tab')
    this.benchButton = this.dialog.getByRole('button', { name: /^Верстак · \d+\/\d+$/ })
    this.ordersButton = this.dialog.getByRole('button', { name: /^Заказы · \d+\/\d+$/ })
    this.finishButton = this.dialog.getByRole('button', { name: 'Отделка', exact: true })
    this.exhibitionsButton = this.dialog.getByRole('button', { name: 'Выставки', exact: true })
    this.visitArtisanButton = this.dialog.getByRole('button', { name: /^В гости к мастеру · / })
    this.startLessonButton = this.dialog.getByRole('button', { name: 'Начать урок', exact: true })
    this.craftButton = this.dialog.getByRole('button', { name: 'Смастерить', exact: true })
    this.askArtisanButtons = this.dialog.getByRole('button', { name: 'Спросить мастера', exact: true })
    this.submitWorkButtons = this.dialog.getByRole('button', { name: 'Показать работу', exact: true })
    this.openDisplayButtons = this.dialog.getByRole('button', { name: /^Открыть выставку в музее \+\d+$/ })
    this.galleryButton = this.dialog.getByRole('button', { name: 'Выставки мастерских', exact: true })
    this.applyFinishButton = this.dialog.getByRole('button', { name: /^Нанести · / })
    this.restoreFinishButton = this.dialog.getByRole('button', { name: 'Вернуть исходный вид', exact: true })
  }

  /** A trade along the top, by its name. */
  trade(name: string): Locator {
    return this.dialog.getByRole('tab', { name, exact: true })
  }

  /** A recipe of the trade learned so far (on its bench), or a thing on the workshop's shelf, by its name. */
  item(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true })
  }

  /** A choice of the finish page: a kind of finish, a color (named by its hex code) or a motif. */
  finishChoice(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true })
  }

  async chooseTrade(name: string): Promise<void> {
    await this.trade(name).click()
  }

  async openBench(): Promise<void> {
    await this.benchButton.click()
  }

  async openOrders(): Promise<void> {
    await this.ordersButton.click()
  }

  async openFinish(): Promise<void> {
    await this.finishButton.click()
  }

  async openExhibitions(): Promise<void> {
    await this.exhibitionsButton.click()
  }

  async visitArtisan(): Promise<void> {
    await this.visitArtisanButton.click()
  }

  async startLesson(): Promise<void> {
    await this.benchButton.click()
    await this.startLessonButton.click()
  }

  async craft(name: string): Promise<void> {
    await this.benchButton.click()
    await this.item(name).click()
    await this.craftButton.click()
  }

  async askArtisanAbout(order = 0): Promise<void> {
    await this.ordersButton.click()
    await this.askArtisanButtons.nth(order).click()
  }

  async submitWork(order = 0): Promise<void> {
    await this.ordersButton.click()
    await this.submitWorkButtons.nth(order).click()
  }

  async openDisplay(row = 0): Promise<void> {
    await this.exhibitionsButton.click()
    await this.openDisplayButtons.nth(row).click()
  }

  async goToGallery(): Promise<void> {
    await this.exhibitionsButton.click()
    await this.galleryButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, "the workshops' window should have its cross").toBeVisible()
    await expect(this.trades.first(), 'the workshops should offer their trades').toBeVisible()
    await expect(this.benchButton, "the trade's bench should be offered").toBeVisible()
    await expect(this.ordersButton, "the trade's orders should be offered").toBeVisible()
    await expect(this.finishButton, 'the finish of things should be offered').toBeVisible()
    await expect(this.exhibitionsButton, "the trade's exhibitions should be offered").toBeVisible()
  }

  async assertTradeChosen(name: string): Promise<void> {
    await expect(this.trade(name), `the trade ${name} should be the chosen one`).toHaveAttribute('aria-selected', 'true')
  }

  async assertBench(): Promise<void> {
    await expect(this.benchButton, "the trade's bench should be the open page").toHaveAttribute('aria-pressed', 'true')
  }

  async assertOrders(): Promise<void> {
    await expect(this.ordersButton, "the trade's orders should be the open page").toHaveAttribute('aria-pressed', 'true')
  }

  async assertFinish(): Promise<void> {
    await expect(this.finishButton, 'the finish of things should be the open page').toHaveAttribute('aria-pressed', 'true')
  }

  async assertExhibitions(): Promise<void> {
    await expect(this.exhibitionsButton, "the trade's exhibitions should be the open page").toHaveAttribute('aria-pressed', 'true')
  }

  async assertLessonOffered(): Promise<void> {
    await expect(this.startLessonButton, 'the artisan should offer the next lesson').toBeVisible()
  }

  async assertRecipeLearned(name: string): Promise<void> {
    await expect(this.item(name), `the recipe of ${name} should be on the trade's bench`).toBeVisible()
  }
}
