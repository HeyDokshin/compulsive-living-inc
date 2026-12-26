/** Nora's notes as a player reads them: the notes found so far down the side, by islet, and the chosen one open beside them. */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class ExpeditionsNotePage extends WindowPage {
  readonly notes: Locator

  constructor(page: Page) {
    super(page, 'expeditions:note', 'Записки Норы')
    this.notes = this.dialog.getByRole('list', { name: 'Записки Норы' }).getByRole('button')
  }

  note(title: string): Locator {
    return this.notes.filter({ hasText: title })
  }

  async read(title: string): Promise<void> {
    await this.note(title).click()
  }

  async assertNoteOpen(title: string): Promise<void> {
    await expect(this.dialog.getByRole('heading', { name: title, exact: true }), `the note ${title} should be the one open`).toBeVisible()
  }

  async assertFound(title: string): Promise<void> {
    await expect(this.note(title), `the note ${title} should be in the list`).toBeVisible()
  }
}
