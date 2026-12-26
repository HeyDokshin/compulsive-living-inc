/**
 * What every window of the game shares for a page object: it is a dialog named by its title, opened by the
 * game by its id, and (when it stands on a sheet) closed by the way out written under it.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import type { G } from '../walk'

declare const game: G

export abstract class WindowPage {
  readonly page: Page
  readonly id: string
  readonly dialog: Locator
  readonly closeButton: Locator

  protected constructor(page: Page, id: string, title: string | RegExp) {
    this.page = page
    this.id = id
    this.dialog = page.getByRole('dialog', { name: title, exact: true })
    this.closeButton = this.dialog.getByRole('button', { name: 'Закрыть', exact: true })
  }

  /** What can be done in a sheet, by its words under it ("Купить"): a press on the button there. */
  action(name: string | RegExp): Locator {
    return this.dialog.locator('.cl-acts').getByRole('button', { name })
  }

  /** A row or a tile of a sheet, by the name written on it (a role would also read its note and its price). */
  thing(name: string): Locator {
    return this.dialog.locator('.cl-cells, .cl-tile').filter({ has: this.page.getByText(name, { exact: true }) })
  }

  async goto(): Promise<void> {
    await this.page.evaluate((id) => game.ui.open(id), this.id)
    await expect(this.dialog, `the window ${this.id} should open`).toBeVisible()
  }

  async close(): Promise<void> {
    await this.closeButton.click()
  }

  async dismiss(): Promise<void> {
    await this.page.evaluate(() => game.ui.close())
  }

  async assertOpen(): Promise<void> {
    await expect(this.dialog, `the window ${this.id} should be open`).toBeVisible()
  }

  async assertClosed(): Promise<void> {
    await expect(this.dialog, `the window ${this.id} should be closed`).toBeHidden()
  }
}
