/**
 * Talking to Тоша over her counter: she speaks first (her words type themselves out), then offers the answers —
 * to look at the day's goods, to sell, to hear about the market, to grow the shop, or to say goodbye. A thing
 * picked from the goods is asked about once more before it is bought. Her speech (`ui.Dialogue`) has no role, label
 * or testid: it is found by its class, as a last resort, to hear a line out without waiting for it to be typed.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class ShopCounterPage extends WindowPage {
  readonly speech: Locator
  readonly buyButton: Locator
  readonly backButton: Locator
  readonly sellButton: Locator
  readonly marketNewsButton: Locator
  readonly growShopButton: Locator
  readonly pricesButton: Locator
  readonly byeButton: Locator
  readonly confirmPurchaseButton: Locator
  readonly declinePurchaseButton: Locator
  readonly investButton: Locator
  readonly laterButton: Locator

  constructor(page: Page) {
    super(page, 'shop:counter', 'Лавка Тоши')
    this.speech = this.dialog.locator('.cl-dialogue')
    this.buyButton = this.dialog.getByRole('button', { name: 'Купить', exact: true })
    this.backButton = this.dialog.getByRole('button', { name: 'Назад', exact: true })
    this.sellButton = this.dialog.getByRole('button', { name: 'Продать', exact: true })
    this.marketNewsButton = this.dialog.getByRole('button', { name: 'Что на рынке?', exact: true })
    this.growShopButton = this.dialog.getByRole('button', { name: 'Расширить лавку', exact: true })
    this.pricesButton = this.dialog.getByRole('button', { name: 'Цены дня', exact: true })
    this.byeButton = this.dialog.getByRole('button', { name: 'Пока!', exact: true })
    this.confirmPurchaseButton = this.dialog.getByRole('button', { name: 'Беру!', exact: true })
    this.declinePurchaseButton = this.dialog.getByRole('button', { name: 'Не надо', exact: true })
    this.investButton = this.dialog.getByRole('button', { name: 'Вложиться', exact: true })
    this.laterButton = this.dialog.getByRole('button', { name: 'Потом', exact: true })
  }

  /** One of the day's goods, by the item's name (shown once the goods are being browsed). */
  good(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true })
  }

  async hearOut(): Promise<void> {
    await this.speech.click()
    await expect(this.speech, 'the line should be shown whole once it is clicked').not.toHaveAttribute('data-typing')
  }

  async browseGoods(): Promise<void> {
    await this.hearOut()
    await this.buyButton.click()
    await this.hearOut()
  }

  async stopBrowsing(): Promise<void> {
    await this.hearOut()
    await this.backButton.click()
    await this.hearOut()
  }

  async askAbout(name: string): Promise<void> {
    await this.good(name).click()
    await this.hearOut()
  }

  async buy(name: string): Promise<void> {
    await this.good(name).click()
    await this.hearOut()
    await this.confirmPurchaseButton.click()
  }

  async declinePurchase(): Promise<void> {
    await this.hearOut()
    await this.declinePurchaseButton.click()
    await this.hearOut()
  }

  async goSell(): Promise<void> {
    await this.hearOut()
    await this.sellButton.click()
  }

  async askMarketNews(): Promise<void> {
    await this.hearOut()
    await this.marketNewsButton.click()
    await this.hearOut()
  }

  async seePrices(): Promise<void> {
    await this.hearOut()
    await this.pricesButton.click()
  }

  async growShop(): Promise<void> {
    await this.hearOut()
    await this.growShopButton.click()
    await this.hearOut()
    await this.investButton.click()
  }

  async putOffGrowingShop(): Promise<void> {
    await this.hearOut()
    await this.laterButton.click()
    await this.hearOut()
  }

  async sayBye(): Promise<void> {
    await this.hearOut()
    await this.byeButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, "the counter's window should have its cross").toBeVisible()
  }

  async assertTalking(): Promise<void> {
    await expect(this.buyButton, 'Тоша should offer to show her goods once she has spoken').toBeVisible()
    await expect(this.sellButton, 'Тоша should offer to buy things').toBeVisible()
    await expect(this.byeButton, 'one should be able to say goodbye').toBeVisible()
  }

  async assertBrowsing(): Promise<void> {
    await expect(this.backButton, 'the goods should be shown with a way back to the talk').toBeVisible()
    await expect(this.buyButton, 'the offer to browse should be gone while browsing').toBeHidden()
  }

  async assertGoodOffered(name: string): Promise<void> {
    await expect(this.good(name), `${name} should be among the day's goods`).toBeVisible()
  }

  async assertPurchaseAsked(): Promise<void> {
    await expect(this.confirmPurchaseButton, 'Тоша should ask before selling the thing').toBeVisible()
    await expect(this.declinePurchaseButton, 'the purchase should be possible to decline').toBeVisible()
  }

  async assertInvestmentAsked(): Promise<void> {
    await expect(this.investButton, 'Тоша should ask before taking the investment').toBeVisible()
    await expect(this.laterButton, 'growing the shop should be possible to put off').toBeVisible()
  }
}
