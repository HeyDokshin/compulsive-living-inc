/**
 * The museum's desk as a player talks at it: the curator's line types itself out, then her answers appear
 * — give a find, the memory archive, the halls, the research, how the museum is doing, goodbye.
 *
 * `speech` is found by a class (`.cl-dialogue` of ui.Dialogue) as a last resort: the typing line has no role
 * or label, and a click on it is how a player shows the whole text at once.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class MuseumDeskPage extends WindowPage {
  readonly speech: Locator
  readonly donateButton: Locator
  readonly workshopsButton: Locator
  readonly archiveButton: Locator
  readonly festivalsButton: Locator
  readonly hallsButton: Locator
  readonly researchButton: Locator
  readonly assessFossilButton: Locator
  readonly progressButton: Locator
  readonly byeButton: Locator
  readonly backButton: Locator
  readonly lettersButton: Locator
  readonly archiveClaimButtons: Locator
  readonly keepsakeButtons: Locator
  readonly bellRewardButtons: Locator
  readonly rememberFestivalButtons: Locator

  constructor(page: Page) {
    super(page, 'museum:desk', 'Музей острова')
    this.speech = this.dialog.locator('.cl-dialogue')
    this.donateButton = this.dialog.getByRole('button', { name: 'Подарить находку', exact: true })
    this.workshopsButton = this.dialog.getByRole('button', { name: 'Выставки мастерских', exact: true })
    this.archiveButton = this.dialog.getByRole('button', { name: /^Архив памяти \(/ })
    this.festivalsButton = this.dialog.getByRole('button', { name: 'Праздники', exact: true })
    this.hallsButton = this.dialog.getByRole('button', { name: /^Залы и экспозиции \(/ })
    this.researchButton = this.dialog.getByRole('button', { name: /^Исследования \(/ })
    this.assessFossilButton = this.dialog.getByRole('button', { name: /^Оценить окаменелость \(/ })
    this.progressButton = this.dialog.getByRole('button', { name: 'Как дела у музея?', exact: true })
    this.byeButton = this.dialog.getByRole('button', { name: 'Пока!', exact: true })
    this.backButton = this.dialog.getByRole('button', { name: 'Назад', exact: true })
    this.lettersButton = this.dialog.getByRole('button', { name: 'Открыть журнал', exact: true })
    this.archiveClaimButtons = this.dialog.getByRole('button', { name: /^Забрать \+\d/ })
    this.keepsakeButtons = this.dialog.getByRole('button', { name: 'Забрать', exact: true })
    this.bellRewardButtons = this.dialog.getByRole('button', { name: /^\+\d/ })
    this.rememberFestivalButtons = this.dialog.getByRole('button', { name: 'Пройти по памяти', exact: true })
  }

  find(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true })
  }

  hall(name: string): Locator {
    return this.dialog.getByRole('button', { name })
  }

  async hearOut(): Promise<void> {
    await this.speech.click()
    await expect(this.speech, 'the line should be shown whole once it is clicked').not.toHaveAttribute('data-typing')
  }

  async donate(name: string): Promise<void> {
    await this.hearOut()
    await this.donateButton.click()
    await this.hearOut()
    await this.find(name).click()
  }

  async openArchive(): Promise<void> {
    await this.hearOut()
    await this.archiveButton.click()
    await this.hearOut()
  }

  async openFestivals(): Promise<void> {
    await this.hearOut()
    await this.festivalsButton.click()
    await this.hearOut()
  }

  async openHalls(): Promise<void> {
    await this.hearOut()
    await this.hallsButton.click()
    await this.hearOut()
  }

  async openResearch(): Promise<void> {
    await this.hearOut()
    await this.researchButton.click()
    await this.hearOut()
  }

  async openWorkshopShows(): Promise<void> {
    await this.hearOut()
    await this.workshopsButton.click()
  }

  async walkToHall(name: string): Promise<void> {
    await this.openHalls()
    await this.hall(name).click()
  }

  async assessFossil(): Promise<void> {
    await this.hearOut()
    await this.assessFossilButton.click()
  }

  async askHowMuseumIs(): Promise<void> {
    await this.hearOut()
    await this.progressButton.click()
  }

  async backToTalk(): Promise<void> {
    await this.hearOut()
    await this.backButton.click()
  }

  async sayBye(): Promise<void> {
    await this.hearOut()
    await this.byeButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.speech, "the curator's line should be shown").toBeVisible()
  }

  async assertAnswersOffered(): Promise<void> {
    await expect(this.donateButton, 'the curator should offer to take a find').toBeVisible()
    await expect(this.progressButton, 'the curator can be asked how the museum is doing').toBeVisible()
    await expect(this.byeButton, 'the talk can be ended').toBeVisible()
  }

  async assertSectionOpen(): Promise<void> {
    await expect(this.backButton, 'a section of the desk should have its way back').toBeVisible()
    await expect(this.byeButton, 'the answers of the talk should give way to the section').toBeHidden()
  }

  async assertFindOffered(name: string): Promise<void> {
    await expect(this.find(name), `${name} should be offered to give to the museum`).toBeVisible()
  }

  async assertFossilToAssess(): Promise<void> {
    await expect(this.assessFossilButton, 'an unknown fossil in the pockets should be offered to assess').toBeVisible()
  }

  async assertHallOffered(name: string): Promise<void> {
    await expect(this.hall(name), `the hall ${name} should be offered for a walk`).toBeVisible()
  }
}
