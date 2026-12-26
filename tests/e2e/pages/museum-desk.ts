/**
 * The museum's desk as a player talks at it: the curator's line types itself out, then her answers appear
 * — give a find, the memory archive, the halls, the research, how the museum is doing, goodbye. A page of the desk
 * opens on a whole sheet: rows (or tiles of halls), the chosen one beside them, what can be done under it, and back.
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
  readonly claimButton: Locator
  readonly keepsakeButtons: Locator
  readonly rememberFestivalButton: Locator
  readonly giveButton: Locator
  readonly giveAllButton: Locator
  readonly walkButton: Locator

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
    this.claimButton = this.dialog.getByRole('button', { name: /^Забрать \+\d/ })
    this.keepsakeButtons = this.dialog.getByRole('button', { name: /^Забрать(?! \+)/ })
    this.rememberFestivalButton = this.dialog.getByRole('button', { name: 'Пройти по памяти', exact: true })
    this.giveButton = this.dialog.getByRole('button', { name: 'Подарить музею', exact: true })
    this.giveAllButton = this.dialog.getByRole('button', { name: 'Подарить всё', exact: true })
    this.walkButton = this.dialog.getByRole('button', { name: 'Пройти в зал', exact: true })
  }

  find(name: string): Locator {
    return this.dialog.getByRole('list').getByRole('button').filter({ hasText: name })
  }

  hall(name: string): Locator {
    return this.dialog.getByRole('list').getByRole('button').filter({ hasText: name })
  }

  async hearOut(): Promise<void> {
    await this.speech.click()
    await expect(this.speech, 'the line should be shown whole once it is clicked').not.toHaveAttribute('data-typing')
  }

  async donate(name: string): Promise<void> {
    await this.hearOut()
    await this.donateButton.click()
    await this.find(name).focus()
    await this.giveButton.click()
  }

  async openArchive(): Promise<void> {
    await this.hearOut()
    await this.archiveButton.click()
  }

  async openFestivals(): Promise<void> {
    await this.hearOut()
    await this.festivalsButton.click()
  }

  async openHalls(): Promise<void> {
    await this.hearOut()
    await this.hallsButton.click()
  }

  async openResearch(): Promise<void> {
    await this.hearOut()
    await this.researchButton.click()
  }

  async openWorkshopShows(): Promise<void> {
    await this.hearOut()
    await this.workshopsButton.click()
  }

  async walkToHall(name: string): Promise<void> {
    await this.openHalls()
    await this.hall(name).focus()
    await this.walkButton.click()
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
