/**
 * The title screen as a player uses it: the menu on the left, the chosen page as a panel beside it, and the
 * form of a new island. Specs take `titlePage` from the `test` exported here.
 */
import { expect, test as base, type Locator, type Page } from '@playwright/test'
import { gameUrl, WAIT } from '../walk'

export interface NewIsland {
  island?: string
  player?: string
  seed?: string
}

export class TitlePage {
  readonly page: Page
  readonly logo: Locator
  readonly continueButton: Locator
  readonly newIslandButton: Locator
  readonly islandsButton: Locator
  readonly modsButton: Locator
  readonly settingsButton: Locator
  readonly panel: Locator
  readonly closePanelButton: Locator
  readonly islandNameInput: Locator
  readonly playerNameInput: Locator
  readonly moreSettingsToggle: Locator
  readonly seedInput: Locator
  readonly downloadCopyButton: Locator
  readonly startButton: Locator
  readonly confirmReplaceButton: Locator
  readonly cancelReplaceButton: Locator

  constructor(page: Page) {
    this.page = page
    this.logo = page.getByRole('img', { name: 'Compulsive Living' })
    this.continueButton = page.getByRole('button', { name: /^Продолжить/ })
    this.newIslandButton = page.getByRole('button', { name: 'Новый остров', exact: true })
    this.islandsButton = page.getByRole('button', { name: 'Мой остров', exact: true })
    this.modsButton = page.getByRole('button', { name: /^Моды/ })
    this.settingsButton = page.getByRole('button', { name: 'Настройки', exact: true })
    this.panel = page.getByRole('dialog')
    this.closePanelButton = this.panel.getByRole('button', { name: 'Закрыть' })
    this.islandNameInput = this.panel.getByLabel('Как назовём остров?')
    this.playerNameInput = this.panel.getByLabel('Как вас зовут?')
    this.moreSettingsToggle = this.panel.locator('summary')
    this.seedInput = this.panel.getByLabel('Код острова')
    this.downloadCopyButton = this.panel.getByRole('button', { name: 'Скачать копию' })
    this.startButton = this.panel.getByRole('button', { name: 'В путь!' })
    this.confirmReplaceButton = this.panel.getByRole('button', { name: 'Да, начать новый' })
    this.cancelReplaceButton = this.panel.getByRole('button', { name: 'Нет', exact: true })
  }

  async goto(): Promise<void> {
    await this.page.goto(gameUrl())
    await expect(this.islandsButton, 'the title menu should appear once the game has loaded').toBeVisible({ timeout: WAIT })
  }

  async continueIsland(): Promise<void> {
    await this.continueButton.click()
  }

  async startNewIsland(details: NewIsland = {}): Promise<void> {
    await this.newIslandButton.click()
    if (details.island !== undefined) await this.islandNameInput.fill(details.island)
    if (details.player !== undefined) await this.playerNameInput.fill(details.player)
    if (details.seed !== undefined) {
      await this.moreSettingsToggle.click()
      await this.seedInput.fill(details.seed)
    }
    await this.startButton.click()
  }

  async confirmReplacingIsland(): Promise<void> {
    await this.confirmReplaceButton.click()
  }

  async keepCurrentIsland(): Promise<void> {
    await this.cancelReplaceButton.click()
  }

  async openIslands(): Promise<void> {
    await this.islandsButton.click()
  }

  async openMods(): Promise<void> {
    await this.modsButton.click()
  }

  async openSettings(): Promise<void> {
    await this.settingsButton.click()
  }

  async closePanel(): Promise<void> {
    await this.closePanelButton.click()
  }

  async assertLoaded(): Promise<void> {
    await expect(this.logo, 'the logo should be on the title screen').toBeVisible()
    await expect(this.newIslandButton, 'the menu should offer a new island').toBeVisible()
    await expect(this.settingsButton, 'the menu should offer the settings').toBeVisible()
  }

  async assertContinueOffered(): Promise<void> {
    await expect(this.continueButton, 'a saved island should be offered to continue').toBeVisible()
  }

  async assertNoIslandYet(): Promise<void> {
    await expect(this.continueButton, 'nothing should be offered to continue before the first island').toBeHidden()
  }

  async assertPanelOpen(): Promise<void> {
    await expect(this.panel, 'the chosen page should open as a panel beside the menu').toBeVisible()
  }

  async assertPanelClosed(): Promise<void> {
    await expect(this.panel, 'the panel should be closed').toBeHidden()
  }

  async assertNewIslandForm(): Promise<void> {
    await expect(this.islandNameInput, "the new island's form should ask for the island's name").toBeVisible()
    await expect(this.playerNameInput, "the new island's form should ask for the player's name").toBeVisible()
    await expect(this.startButton, "the new island's form should have its start button").toBeVisible()
  }

  async assertReplacementAsked(): Promise<void> {
    await expect(this.confirmReplaceButton, 'replacing the saved island should be asked a second time').toBeVisible()
  }

  async assertIslandStarted(): Promise<void> {
    await expect(this.panel, "the new island's form should close once the island is being made").toBeHidden({ timeout: WAIT })
    await expect(this.logo, 'the title screen should give way to the island').toBeHidden({ timeout: WAIT })
  }
}

export const test = base.extend<{ titlePage: TitlePage }>({
  titlePage: async ({ page }, use) => {
    await use(new TitlePage(page))
  },
})

export { expect }
