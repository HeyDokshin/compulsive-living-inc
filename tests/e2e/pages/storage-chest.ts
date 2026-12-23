/**
 * An open chest: its cells above, the pockets below. A click moves the whole stack across, a right click one
 * thing; the buttons below move everything at once, and an empty chest can be carried away.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class StorageChestPage extends WindowPage {
  /**
   * The two grids of cells have no role, label or test id (`ui.Grid` renders a bare `div.cl-grid`), so they
   * are found by that class, in the order the window draws them: the chest, then the pockets.
   */
  readonly chestGrid: Locator
  readonly pocketsGrid: Locator
  readonly chestCells: Locator
  readonly pocketCells: Locator
  readonly storeEverythingButton: Locator
  readonly fetchEverythingButton: Locator
  readonly carryAwayButton: Locator

  constructor(page: Page) {
    super(page, 'storage:chest', 'Сундук')
    this.chestGrid = this.dialog.locator('.cl-grid').nth(0)
    this.pocketsGrid = this.dialog.locator('.cl-grid').nth(1)
    this.chestCells = this.chestGrid.getByRole('button')
    this.pocketCells = this.pocketsGrid.getByRole('button')
    this.storeEverythingButton = this.dialog.getByRole('button', { name: 'Положить всё', exact: true })
    this.fetchEverythingButton = this.dialog.getByRole('button', { name: 'Забрать всё', exact: true })
    this.carryAwayButton = this.dialog.getByRole('button', { name: 'Унести сундук', exact: true })
  }

  /**
   * A cell of the chest holding the named thing. By its `title`: a cell's accessible name is its count once
   * it holds more than one, so the role alone does not find a stack.
   */
  chestItem(name: string): Locator {
    return this.chestGrid.locator(`[role="button"][title=${JSON.stringify(name)}]`)
  }

  /** A cell of the pockets holding the named thing (by its `title`, as `chestItem`). */
  pocketItem(name: string): Locator {
    return this.pocketsGrid.locator(`[role="button"][title=${JSON.stringify(name)}]`)
  }

  async store(name: string): Promise<void> {
    await this.pocketItem(name).first().click()
  }

  async storeOne(name: string): Promise<void> {
    await this.pocketItem(name).first().click({ button: 'right' })
  }

  async fetch(name: string): Promise<void> {
    await this.chestItem(name).first().click()
  }

  async fetchOne(name: string): Promise<void> {
    await this.chestItem(name).first().click({ button: 'right' })
  }

  async storeEverything(): Promise<void> {
    await this.storeEverythingButton.click()
  }

  async fetchEverything(): Promise<void> {
    await this.fetchEverythingButton.click()
  }

  async carryAway(): Promise<void> {
    await this.carryAwayButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.closeButton, "the chest's window should have its cross").toBeVisible()
    await expect(this.storeEverythingButton, 'an open chest should offer to take everything from the pockets').toBeVisible()
  }

  async assertEmpty(): Promise<void> {
    await expect(this.carryAwayButton, 'an empty chest should be possible to carry away').toBeVisible()
    await expect(this.fetchEverythingButton, 'an empty chest should have nothing to take out').toBeHidden()
  }

  async assertHoldsThings(): Promise<void> {
    await expect(this.fetchEverythingButton, 'a chest with things should offer to take them all out').toBeVisible()
    await expect(this.carryAwayButton, 'a chest with things should stay where it stands').toBeHidden()
  }

  async assertInChest(name: string): Promise<void> {
    await expect(this.chestItem(name).first(), `${name} should lie in the chest`).toBeVisible()
  }

  async assertNotInChest(name: string): Promise<void> {
    await expect(this.chestItem(name), `${name} should not lie in the chest`).toHaveCount(0)
  }

  async assertInPockets(name: string): Promise<void> {
    await expect(this.pocketItem(name).first(), `${name} should be in the pockets`).toBeVisible()
  }

  async assertNotInPockets(name: string): Promise<void> {
    await expect(this.pocketItem(name), `${name} should not be in the pockets`).toHaveCount(0)
  }
}
