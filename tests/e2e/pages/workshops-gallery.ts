/**
 * The exhibitions of all the workshops at once: every trade with its shows and what stands in them, a way
 * into the exhibition hall, and the way back to the workshops.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class WorkshopsGalleryPage extends WindowPage {
  readonly visitHallButton: Locator
  readonly workshopsButton: Locator

  constructor(page: Page) {
    super(page, 'workshops:gallery', 'Выставки мастерских')
    this.visitHallButton = this.action('Войти в выставочный зал')
    this.workshopsButton = this.action('Мастерские')
  }

  /** A work standing in one of the opened exhibitions, by its name. */
  exhibit(name: string): Locator {
    return this.thing(name).and(this.dialog.locator(':not([data-dim])'))
  }

  async visitHall(): Promise<void> {
    await this.visitHallButton.click()
  }

  async goToWorkshops(): Promise<void> {
    await this.workshopsButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, "the exhibitions' window should have its cross").toBeVisible()
    await expect(this.workshopsButton, 'the exhibitions should lead back to the workshops').toBeVisible()
  }

  async assertExhibited(name: string): Promise<void> {
    await expect(this.exhibit(name).first(), `${name} should stand in an exhibition`).toBeVisible()
  }

  async assertNotExhibited(name: string): Promise<void> {
    await expect(this.exhibit(name), `${name} should not stand in any exhibition`).toHaveCount(0)
  }
}
