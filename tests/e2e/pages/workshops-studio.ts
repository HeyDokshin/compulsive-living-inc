/**
 * The workshops: a trade is chosen along the top, and below are its four pages (its artisan talks in a window of their own) —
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
  /** The orders or the exhibitions (the showcase last) of the open page; the chosen one is large beside them. */
  readonly rows: Locator
  readonly askArtisanButton: Locator
  readonly submitWorkButton: Locator
  readonly openDisplayButton: Locator
  readonly galleryButton: Locator
  readonly applyFinishButton: Locator
  readonly restoreFinishButton: Locator

  constructor(page: Page) {
    super(page, 'workshops:studio', 'Мастерские')
    this.trades = this.dialog.getByRole('group', { name: 'Мастерские', exact: true }).getByRole('button')
    this.benchButton = this.dialog.getByRole('tab', { name: /^Верстак · \d+\/\d+$/ })
    this.ordersButton = this.dialog.getByRole('tab', { name: /^Заказы · \d+\/\d+$/ })
    this.finishButton = this.dialog.getByRole('tab', { name: 'Отделка', exact: true })
    this.exhibitionsButton = this.dialog.getByRole('tab', { name: 'Выставки', exact: true })
    this.visitArtisanButton = this.dialog.getByRole('button', { name: 'В гости к мастеру', exact: true })
    this.startLessonButton = this.dialog.getByRole('button', { name: 'Начать урок', exact: true })
    this.craftButton = this.action('Смастерить')
    this.rows = this.dialog.locator('.cl-cells')
    this.askArtisanButton = this.action('Спросить мастера')
    this.submitWorkButton = this.dialog.locator('.cl-look').getByRole('button', { name: 'Показать работу', exact: true })
    this.openDisplayButton = this.dialog.getByRole('button', { name: 'Открыть выставку в музее', exact: true })
    this.galleryButton = this.action('Выставки мастерских')
    this.applyFinishButton = this.dialog.getByRole('button', { name: /^Нанести · / })
    this.restoreFinishButton = this.dialog.getByRole('button', { name: 'Вернуть исходный вид', exact: true })
  }

  /** A trade along the top, by its name. */
  trade(name: string): Locator {
    return this.trades.and(this.dialog.getByRole('button', { name, exact: true }))
  }

  /** A recipe of the trade learned so far (on its bench), or a thing on the workshop's shelf, by its name. */
  item(name: string): Locator {
    return this.thing(name)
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
    await this.item(name).hover()
    await this.craftButton.click()
  }

  async askArtisanAbout(order = 0): Promise<void> {
    await this.ordersButton.click()
    await this.rows.nth(order).hover()
    await this.askArtisanButton.click()
  }

  async submitWork(order = 0): Promise<void> {
    await this.ordersButton.click()
    await this.rows.nth(order).hover()
    await this.submitWorkButton.click()
  }

  async openDisplay(row = 0): Promise<void> {
    await this.exhibitionsButton.click()
    await this.rows.nth(row).hover()
    await this.openDisplayButton.click()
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
    await expect(this.trade(name), `the trade ${name} should be the chosen one`).toHaveAttribute('aria-pressed', 'true')
  }

  async assertBench(): Promise<void> {
    await expect(this.benchButton, "the trade's bench should be the open page").toHaveAttribute('aria-selected', 'true')
  }

  async assertOrders(): Promise<void> {
    await expect(this.ordersButton, "the trade's orders should be the open page").toHaveAttribute('aria-selected', 'true')
  }

  async assertFinish(): Promise<void> {
    await expect(this.finishButton, 'the finish of things should be the open page').toHaveAttribute('aria-selected', 'true')
  }

  async assertExhibitions(): Promise<void> {
    await expect(this.exhibitionsButton, "the trade's exhibitions should be the open page").toHaveAttribute('aria-selected', 'true')
  }

  async assertLessonOffered(): Promise<void> {
    await expect(this.startLessonButton, 'the artisan should offer the next lesson').toBeVisible()
  }

  async assertRecipeLearned(name: string): Promise<void> {
    await expect(this.item(name), `the recipe of ${name} should be on the trade's bench`).toBeVisible()
  }
}
