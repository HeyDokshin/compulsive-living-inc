/**
 * The island board: today's tasks, the catalogue of rewards, and the island's rating with the projects to fund —
 * one tab each. What is chosen is used by a second press on it, or by the action under the sheet.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class QuestsBoardPage extends WindowPage {
  readonly tasksTab: Locator
  readonly rewardsTab: Locator
  readonly islandTab: Locator
  readonly bellsRewards: Locator
  readonly takeButton: Locator
  readonly startProjectButton: Locator
  readonly milestonesButton: Locator

  constructor(page: Page) {
    super(page, 'quests:board', 'Доска острова')
    this.tasksTab = this.dialog.getByRole('tab', { name: 'Задания' })
    this.rewardsTab = this.dialog.getByRole('tab', { name: 'Каталог' })
    this.islandTab = this.dialog.getByRole('tab', { name: 'Остров' })
    this.bellsRewards = this.dialog.getByRole('button', { name: /свистулек/ })
    this.takeButton = this.dialog.getByRole('button', { name: 'Взять', exact: true })
    this.startProjectButton = this.dialog.getByRole('button', { name: 'Начать', exact: true })
    this.milestonesButton = this.dialog.getByRole('button', { name: 'Вехи', exact: true })
  }

  /** A thing in the catalogue, by its name. */
  reward(name: string): Locator {
    return this.dialog.getByRole('button', { name })
  }

  async showTasks(): Promise<void> {
    await this.tasksTab.click()
  }

  async showRewards(): Promise<void> {
    await this.rewardsTab.click()
  }

  async showIsland(): Promise<void> {
    await this.islandTab.click()
  }

  async showMilestones(): Promise<void> {
    await this.milestonesButton.click()
  }

  async buyReward(name: string): Promise<void> {
    await this.rewardsTab.click()
    await this.reward(name).hover()
    await this.takeButton.click()
  }

  async buyBells(): Promise<void> {
    await this.rewardsTab.click()
    await this.bellsRewards.first().hover()
    await this.takeButton.click()
  }

  async startProject(name: string): Promise<void> {
    await this.islandTab.click()
    await this.dialog.getByRole('button', { name }).hover()
    await this.startProjectButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, 'the board should say how to close it').toBeVisible()
    await expect(this.tasksTab, 'the board should have its tab of tasks').toBeVisible()
    await expect(this.rewardsTab, 'the board should have its tab of rewards').toBeVisible()
    await expect(this.islandTab, 'the board should have its tab of the island').toBeVisible()
  }

  async assertTasksShown(): Promise<void> {
    await expect(this.tasksTab, 'the tab of tasks should be the open one').toHaveAttribute('aria-selected', 'true')
  }

  async assertRewardsShown(): Promise<void> {
    await expect(this.rewardsTab, 'the tab of rewards should be the open one').toHaveAttribute('aria-selected', 'true')
  }

  async assertIslandShown(): Promise<void> {
    await expect(this.islandTab, 'the tab of the island should be the open one').toHaveAttribute('aria-selected', 'true')
  }

  async assertRewardOffered(name: string): Promise<void> {
    await expect(this.reward(name), `${name} should be in today's catalogue`).toBeVisible()
  }
}
