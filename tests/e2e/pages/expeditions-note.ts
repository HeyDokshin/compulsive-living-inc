/**
 * Nora's notes as a player reads them: the list of the notes found so far, by islet, and one note open
 * with the way back to the list.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class ExpeditionsNotePage extends WindowPage {
  readonly backToListButton: Locator

  constructor(page: Page) {
    super(page, 'expeditions:note', 'Записки Норы')
    this.backToListButton = this.dialog.getByRole('button', { name: 'Записки Норы' })
  }

  note(title: string): Locator {
    return this.dialog.getByRole('button', { name: title, exact: true })
  }

  async read(title: string): Promise<void> {
    await this.note(title).click()
  }

  async backToList(): Promise<void> {
    await this.backToListButton.click()
  }

  async assertListShown(): Promise<void> {
    await expect(this.backToListButton, 'the list of notes should be shown, not one note').toBeHidden()
  }

  async assertNoteOpen(): Promise<void> {
    await expect(this.backToListButton, 'an open note should have the way back to the list').toBeVisible()
  }

  async assertFound(title: string): Promise<void> {
    await expect(this.note(title), `the note ${title} should be in the list`).toBeVisible()
  }
}
