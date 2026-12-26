/**
 * The catch shown alone on the screen when the player lands a fish: a new species, or pockets too full for
 * it — keep it and put something else down, or let it go. What can be done is written under its card, which
 * closes itself once the catch is settled.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class CollectionFishCatchPage extends WindowPage {
  readonly fishName: Locator
  readonly continueButton: Locator
  readonly keepAndSwapButton: Locator
  readonly releaseFishButton: Locator
  readonly confirmReleaseButton: Locator
  readonly backButton: Locator
  readonly swapButton: Locator
  readonly putDownButton: Locator

  constructor(page: Page) {
    super(page, 'collection:fishCatch', 'Улов')
    this.fishName = this.dialog.getByRole('heading', { level: 2 })
    this.continueButton = this.dialog.getByRole('button', { name: 'Дальше', exact: true })
    this.keepAndSwapButton = this.dialog.getByRole('button', { name: 'Оставить себе', exact: true })
    this.releaseFishButton = this.dialog.getByRole('button', { name: 'Отпустить рыбу', exact: true })
    this.confirmReleaseButton = this.dialog.getByRole('button', { name: 'Отпустить', exact: true })
    this.backButton = this.dialog.getByRole('button', { name: 'Назад', exact: true })
    this.putDownButton = this.dialog.getByRole('button', { name: 'Положить рядом', exact: true })
    this.swapButton = this.dialog.getByRole('button', { name: 'Заменить', exact: true })
  }

  pocketItem(name: string): Locator {
    return this.dialog.getByRole('button', { name: `${name} ×` })
  }

  async acceptDiscovery(): Promise<void> {
    await this.continueButton.click()
  }

  async keepInsteadOf(item: string): Promise<void> {
    await this.keepAndSwapButton.click()
    await this.pocketItem(item).click()
    await this.swapButton.click()
  }

  async releaseFish(): Promise<void> {
    await this.releaseFishButton.click()
    await this.confirmReleaseButton.click()
  }

  async chooseToKeep(): Promise<void> {
    await this.keepAndSwapButton.click()
  }

  async chooseToRelease(): Promise<void> {
    await this.releaseFishButton.click()
  }

  async goBack(): Promise<void> {
    await this.backButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.fishName, 'the catch should be named').toBeVisible()
  }

  async assertFish(name: string): Promise<void> {
    await expect(this.fishName, `the catch should be ${name}`).toHaveText(name)
  }

  async assertDiscovery(): Promise<void> {
    await expect(this.continueButton, 'a new species should be shown with a way on').toBeVisible()
  }

  async assertPocketsFull(): Promise<void> {
    await expect(this.keepAndSwapButton, 'with full pockets the catch can be kept in place of something').toBeVisible()
    await expect(this.releaseFishButton, 'with full pockets the catch can be let go').toBeVisible()
  }

  async assertReleaseAsked(): Promise<void> {
    await expect(this.confirmReleaseButton, 'letting the fish go should be asked a second time').toBeVisible()
    await expect(this.backButton, 'letting the fish go can still be taken back').toBeVisible()
  }

  async assertPocketsOffered(item: string): Promise<void> {
    await expect(this.pocketItem(item), `${item} should be offered to put on the ground`).toBeVisible()
  }

  async assertSwapAsked(): Promise<void> {
    await expect(this.swapButton, 'the swap should be asked before it is done').toBeVisible()
  }
}
