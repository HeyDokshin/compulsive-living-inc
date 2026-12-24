/**
 * The mailbox by the house: the way to the letters, the loan for the house with its instalments, and the
 * next house or the cellar to order from the builders.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class HouseMailboxPage extends WindowPage {
  readonly lettersButton: Locator
  readonly payButtons: Locator
  readonly smallInstalmentButton: Locator
  readonly largeInstalmentButton: Locator
  readonly payAllButton: Locator
  readonly expandButton: Locator
  readonly digCellarButton: Locator

  constructor(page: Page) {
    super(page, 'house:mailbox', 'Почтовый ящик')
    this.lettersButton = this.dialog.getByRole('button', { name: /Письма/ })
    this.payButtons = this.dialog.getByRole('button', { name: /^Внести / })
    this.smallInstalmentButton = this.payButtons.nth(0)
    this.largeInstalmentButton = this.payButtons.nth(1)
    this.payAllButton = this.payButtons.nth(2)
    this.expandButton = this.dialog.getByRole('button', { name: 'Расширить', exact: true })
    this.digCellarButton = this.dialog.getByRole('button', { name: 'Выкопать', exact: true })
  }

  async openLetters(): Promise<void> {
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
    await this.expandButton.click()
  }

  async orderCellar(): Promise<void> {
    await this.digCellarButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, 'the mailbox should have its cross').toBeVisible()
  }

  async assertLoanOwed(): Promise<void> {
    await expect(this.payButtons, 'a loan should be paid in two instalments or all at once').toHaveCount(3)
  }

  async assertNoLoan(): Promise<void> {
    await expect(this.payButtons, 'nothing should be left to pay').toHaveCount(0)
  }

  async assertExpansionOffered(): Promise<void> {
    await expect(this.expandButton, 'a house without a loan should be offered its next size').toBeEnabled()
  }

  async assertExpansionWaitsForLoan(): Promise<void> {
    await expect(this.expandButton, 'the next house should wait until the loan is paid').toBeDisabled()
  }

  async assertBuildersAtWork(): Promise<void> {
    await expect(this.expandButton, 'nothing more should be ordered while the builders work').toBeHidden()
    await expect(this.digCellarButton, 'no cellar should be ordered while the builders work').toBeHidden()
  }
}
