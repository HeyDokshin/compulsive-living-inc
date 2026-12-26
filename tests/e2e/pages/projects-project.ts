/**
 * The community project read off its sign: a tab for each project, the stages of the chosen one, how far
 * the current stage is and every way to help with it.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class ProjectsProjectPage extends WindowPage {
  readonly projectTabs: Locator
  readonly stages: Locator
  readonly progress: Locator
  readonly blockedNotice: Locator
  /** The action under the sheet: gives what is chosen. */
  readonly giveButtons: Locator
  /** What may be given, a row each. */
  readonly ways: Locator

  constructor(page: Page) {
    super(page, 'projects:project', 'Общий проект')
    this.projectTabs = this.dialog.getByRole('tablist', { name: 'Общий проект', exact: true })
    this.stages = this.dialog.getByRole('listitem')
    this.progress = this.dialog.getByRole('progressbar')
    this.blockedNotice = this.dialog.getByRole('alert')
    this.giveButtons = this.dialog.getByRole('button', { name: /^Внести / })
    this.ways = this.dialog.getByRole('list').getByRole('button')
  }

  /** The tab of a project, by its title. */
  projectTab(title: string): Locator {
    return this.projectTabs.getByRole('tab', { name: title })
  }

  async showProject(title: string): Promise<void> {
    await this.projectTab(title).click()
  }

  async give(nth = 0): Promise<void> {
    await this.ways.nth(nth).hover()
    await this.giveButtons.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, "the project's window should say how to close it").toBeVisible()
  }

  async assertProjectChosen(): Promise<void> {
    await expect(this.projectTabs, 'the projects should have their tabs').toBeVisible()
    await expect(this.stages.first(), 'the chosen project should list its stages').toBeVisible()
  }

  async assertProjectShown(title: string): Promise<void> {
    await expect(this.projectTab(title), `the project ${title} should be the open one`).toHaveAttribute('aria-selected', 'true')
  }

  async assertHelpWanted(): Promise<void> {
    await expect(this.progress, 'a stage being gathered for should show how far it is').toBeVisible()
  }

  async assertProgress(given: number): Promise<void> {
    await expect(this.dialog, `the stage should have ${given} gathered`).toContainText(new RegExp(`(^|\\D)${given}/\\d`))
  }

  async assertBlocked(): Promise<void> {
    await expect(this.blockedNotice, 'a project with no room for it should say so').toBeVisible()
  }

  async assertNothingToGive(): Promise<void> {
    await expect(this.giveButtons, 'nothing should be asked for once a stage is gathered').toHaveCount(0)
  }
}
