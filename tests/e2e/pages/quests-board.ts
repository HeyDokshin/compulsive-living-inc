/**
 * The island board: today's tasks, the catalogue of rewards, the achievements, and the island's rating
 * with the projects to fund — one tab each.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class QuestsBoardPage extends WindowPage {
  readonly tasksTab: Locator
  readonly rewardsTab: Locator
  readonly achievementsTab: Locator
  readonly islandTab: Locator
  readonly bellsRewards: Locator
  readonly startProjectButtons: Locator

  constructor(page: Page) {
    super(page, 'quests:board', 'Доска острова')
    this.tasksTab = this.dialog.getByRole('tab', { name: 'Задания' })
    this.rewardsTab = this.dialog.getByRole('tab', { name: 'Каталог' })
    this.achievementsTab = this.dialog.getByRole('tab', { name: 'Достижения' })
    this.islandTab = this.dialog.getByRole('tab', { name: 'Остров' })
    this.bellsRewards = this.dialog.getByRole('button', { name: '🪙', exact: true })
    this.startProjectButtons = this.dialog.getByRole('button', { name: 'Начать', exact: true })
  }

  /** A thing in the catalogue, by its name (a stack is named by its count, so the title is matched too). */
  reward(name: string): Locator {
    return this.dialog.getByRole('button').and(this.dialog.getByTitle(name, { exact: true }))
  }

  async showTasks(): Promise<void> {
    await this.tasksTab.click()
  }

  async showRewards(): Promise<void> {
    await this.rewardsTab.click()
  }

  async showAchievements(): Promise<void> {
    await this.achievementsTab.click()
  }

  async showIsland(): Promise<void> {
    await this.islandTab.click()
  }

  async buyReward(name: string): Promise<void> {
    await this.rewardsTab.click()
    await this.reward(name).click()
  }

  async buyBells(): Promise<void> {
    await this.rewardsTab.click()
    await this.bellsRewards.first().click()
  }

  async startProject(nth = 0): Promise<void> {
    await this.islandTab.click()
    await this.startProjectButtons.nth(nth).click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, 'the board should have its cross').toBeVisible()
    await expect(this.tasksTab, 'the board should have its tab of tasks').toBeVisible()
    await expect(this.rewardsTab, 'the board should have its tab of rewards').toBeVisible()
    await expect(this.achievementsTab, 'the board should have its tab of achievements').toBeVisible()
    await expect(this.islandTab, 'the board should have its tab of the island').toBeVisible()
  }

  async assertTasksShown(): Promise<void> {
    await expect(this.tasksTab, 'the tab of tasks should be the open one').toHaveAttribute('aria-selected', 'true')
  }

  async assertRewardsShown(): Promise<void> {
    await expect(this.rewardsTab, 'the tab of rewards should be the open one').toHaveAttribute('aria-selected', 'true')
  }

  async assertAchievementsShown(): Promise<void> {
    await expect(this.achievementsTab, 'the tab of achievements should be the open one').toHaveAttribute('aria-selected', 'true')
  }

  async assertIslandShown(): Promise<void> {
    await expect(this.islandTab, 'the tab of the island should be the open one').toHaveAttribute('aria-selected', 'true')
  }

  async assertRewardOffered(name: string): Promise<void> {
    await expect(this.reward(name), `${name} should be in today's catalogue`).toBeVisible()
  }
}
