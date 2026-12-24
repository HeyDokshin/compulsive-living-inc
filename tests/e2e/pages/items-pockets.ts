/**
 * The pockets (the glass panel of round cells): the pockets above, the quick bar under the line. A click takes
 * a thing into the hands or puts it away, a double click uses it, a right click picks it to be put on another
 * cell. A bare window: it has no cross, the player closes it with its key or Esc (specs use dismiss()).
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class ItemsPocketsPage extends WindowPage {
  readonly cells: Locator
  readonly heldCell: Locator

  constructor(page: Page) {
    super(page, 'items:pockets', 'Карманы')
    this.cells = this.dialog.getByRole('button')
    this.heldCell = this.dialog.getByRole('button', { pressed: true })
  }

  itemCell(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true })
  }

  async takeInHand(name: string): Promise<void> {
    await this.itemCell(name).first().click()
    await expect(this.itemCell(name).first(), `${name} should be in the hands`).toHaveAttribute('aria-pressed', 'true')
  }

  async putAway(): Promise<void> {
    await this.heldCell.click()
  }

  async useItem(name: string): Promise<void> {
    await this.itemCell(name).first().dblclick()
  }

  async moveItem(name: string, toCell: number): Promise<void> {
    await this.itemCell(name).first().click({ button: 'right' })
    await this.cells.nth(toCell).click()
  }

  async dragItem(name: string, toCell: number): Promise<void> {
    await this.itemCell(name).first().dragTo(this.cells.nth(toCell))
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.cells.first(), 'the pockets should show their cells').toBeVisible()
  }

  async assertHolds(name: string): Promise<void> {
    await expect(this.itemCell(name).first(), `the pockets should hold ${name}`).toBeVisible()
  }

  async assertDoesNotHold(name: string): Promise<void> {
    await expect(this.itemCell(name), `the pockets should not hold ${name}`).toHaveCount(0)
  }

  async assertInHand(name: string): Promise<void> {
    await expect(this.heldCell, `${name} should be the thing in the hands`).toHaveAccessibleName(name)
  }

  async assertHandsEmpty(): Promise<void> {
    await expect(this.heldCell, 'nothing should be in the hands').toHaveCount(0)
  }

  async assertCellCount(count: number): Promise<void> {
    await expect(this.cells, `the pockets should have ${count} cells`).toHaveCount(count)
  }
}
