/**
 * The mailbox by the house: a list of the house with its loan, the next house and the cellar to order from the
 * builders, and the letters; the chosen one large beside it with its buttons.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class HouseMailboxPage extends WindowPage {
  readonly houseRow: Locator
  readonly nextHouseRow: Locator
  readonly cellarRow: Locator
  readonly lettersRow: Locator
  readonly lettersButton: Locator
  readonly payButtons: Locator
  readonly smallInstalmentButton: Locator
  readonly largeInstalmentButton: Locator
  readonly payAllButton: Locator
  readonly expandButton: Locator
  readonly digCellarButton: Locator

  constructor(page: Page) {
    super(page, 'house:mailbox', 'Почтовый ящик')
    this.lettersButton = this.dialog.getByRole('button', { name: 'Открыть письма', exact: true }).first()
    this.houseRow = this.dialog.locator('.cl-cells').first()
    this.nextHouseRow = this.dialog.locator('.cl-cells').filter({ hasText: /Следующий дом|Строители/ })
    this.cellarRow = this.thing('Подвал')
    this.lettersRow = this.thing('Письма')
    this.payButtons = this.dialog.locator('.cl-look').getByRole('button', { name: /^Внести|^Выплатить/ })
    this.smallInstalmentButton = this.payButtons.nth(0)
    this.largeInstalmentButton = this.payButtons.nth(1)
    this.payAllButton = this.payButtons.last()
    this.expandButton = this.dialog.getByRole('button', { name: /^Расширить/ }).first()
    this.digCellarButton = this.dialog.getByRole('button', { name: /^Выкопать/ }).first()
  }

  async openLetters(): Promise<void> {
    await this.lettersRow.click()
    await this.lettersButton.click()
  }

  async paySmallInstalment(): Promise<void> {
    await this.smallInstalmentButton.click()
  }

  async payLargeInstalment(): Promise<void> {
    await this.largeInstalmentButton.click()
  }

  async payAllOnHand(): Promise<void> {
    await this.payAllButton.click()
  }

  async orderExpansion(): Promise<void> {
    await this.nextHouseRow.hover()
    await this.expandButton.click()
  }

  async orderCellar(): Promise<void> {
    await this.cellarRow.hover()
    await this.digCellarButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, 'the mailbox should have its cross').toBeVisible()
  }

  async assertLoanOwed(): Promise<void> {
    await expect(this.payAllButton, 'a loan should be paid in instalments or all at once').toBeVisible()
  }

  async assertNoLoan(): Promise<void> {
    await expect(this.payButtons, 'nothing should be left to pay').toHaveCount(0)
  }

  async assertExpansionOffered(): Promise<void> {
    await this.nextHouseRow.hover()
    await expect(this.expandButton, 'a house without a loan should be offered its next size').toBeEnabled()
  }

  async assertExpansionWaitsForLoan(): Promise<void> {
    await this.nextHouseRow.hover()
    await expect(this.expandButton, 'the next house should wait until the loan is paid').toBeDisabled()
  }

  async assertBuildersAtWork(): Promise<void> {
    await expect(this.expandButton, 'nothing more should be ordered while the builders work').toBeHidden()
    await expect(this.digCellarButton, 'no cellar should be ordered while the builders work').toBeHidden()
  }
}
