/**
 * The content editor (F4): first the name of the player's own mod, then the registries on the left, the list of
 * their entries with a search, and the form of the chosen entry on the right.
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class EditorMainPage extends WindowPage {
  readonly modNameInput: Locator
  readonly createModButton: Locator
  readonly addModButton: Locator
  readonly downloadZipButton: Locator
  readonly registrySelect: Locator
  readonly searchInput: Locator
  readonly newEntryIdInput: Locator
  readonly saveButton: Locator
  readonly asTextButton: Locator
  readonly asFieldsButton: Locator
  readonly copyButton: Locator
  readonly cancelNewEntryButton: Locator
  readonly giveToPocketsButton: Locator
  readonly revertButton: Locator
  readonly deleteButton: Locator
  readonly confirmDropButton: Locator

  constructor(page: Page) {
    super(page, 'editor:main', 'Редактор контента')
    this.modNameInput = this.dialog.getByRole('textbox', { name: 'Название мода', exact: true })
    this.createModButton = this.dialog.getByRole('button', { name: 'Создать', exact: true })
    this.addModButton = this.dialog.getByRole('button', { name: '＋', exact: true })
    this.downloadZipButton = this.dialog.getByRole('button', { name: 'Скачать .zip', exact: true })
    this.registrySelect = this.dialog.getByRole('combobox', { name: 'Что менять', exact: true })
    this.searchInput = this.dialog.getByRole('textbox', { name: 'Поиск по имени или id', exact: true })
    this.newEntryIdInput = this.dialog.getByRole('textbox', { name: 'id', exact: true })
    this.saveButton = this.dialog.getByRole('button', { name: 'Сохранить', exact: true })
    this.asTextButton = this.dialog.getByRole('button', { name: 'Текстом', exact: true })
    this.asFieldsButton = this.dialog.getByRole('button', { name: 'Полями', exact: true })
    this.copyButton = this.dialog.getByRole('button', { name: 'Копия', exact: true })
    this.cancelNewEntryButton = this.dialog.getByRole('button', { name: 'Отмена', exact: true })
    this.giveToPocketsButton = this.dialog.getByRole('button', { name: 'В карманы', exact: true })
    this.revertButton = this.dialog.getByRole('button', { name: 'Вернуть как было', exact: true })
    this.deleteButton = this.dialog.getByRole('button', { name: 'Удалить', exact: true })
    this.confirmDropButton = this.dialog.getByRole('button', { name: 'Точно?', exact: true })
  }

  modButton(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true })
  }

  entryButton(name: string): Locator {
    return this.dialog.getByRole('button', { name })
  }

  fieldInput(label: string): Locator {
    return this.dialog.getByLabel(label)
  }

  async createMod(name: string): Promise<void> {
    await this.modNameInput.fill(name)
    await this.createModButton.click()
  }

  async addMod(name: string): Promise<void> {
    await this.addModButton.click()
    await this.createMod(name)
  }

  async pickMod(name: string): Promise<void> {
    await this.modButton(name).click()
  }

  async downloadZip(): Promise<void> {
    await this.downloadZipButton.click()
  }

  async pickRegistry(registry: string): Promise<void> {
    await this.registrySelect.selectOption(registry)
  }

  async search(query: string): Promise<void> {
    await this.searchInput.fill(query)
  }

  async openEntry(name: string): Promise<void> {
    await this.entryButton(name).click()
  }

  async fillField(label: string, value: string): Promise<void> {
    await this.fieldInput(label).fill(value)
  }

  async save(): Promise<void> {
    await this.saveButton.click()
  }

  async showAsText(): Promise<void> {
    await this.asTextButton.click()
  }

  async showAsFields(): Promise<void> {
    await this.asFieldsButton.click()
  }

  async copyEntry(newId?: string): Promise<void> {
    await this.copyButton.click()
    if (newId !== undefined) await this.newEntryIdInput.fill(newId)
  }

  async cancelNewEntry(): Promise<void> {
    await this.cancelNewEntryButton.click()
  }

  async giveToPockets(): Promise<void> {
    await this.giveToPocketsButton.click()
  }

  async revertEntry(): Promise<void> {
    await this.revertButton.click()
    await this.confirmDropButton.click()
  }

  async deleteEntry(): Promise<void> {
    await this.deleteButton.click()
    await this.confirmDropButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(
      this.modNameInput.or(this.registrySelect).first(),
      "the editor should ask for the first mod's name or show the registries of a mod",
    ).toBeVisible()
  }

  async assertFirstModAsked(): Promise<void> {
    await expect(this.modNameInput, "the editor should ask for the first mod's name").toBeVisible()
    await expect(this.createModButton, 'the first mod should have its button to be made').toBeVisible()
    await expect(this.registrySelect, 'nothing should be offered to edit before there is a mod').toBeHidden()
  }

  async assertModReady(): Promise<void> {
    await expect(this.registrySelect, 'a mod should offer the registries to edit').toBeVisible()
    await expect(this.searchInput, 'the list of entries should have its search').toBeVisible()
    await expect(this.downloadZipButton, 'a mod should be offered as a .zip').toBeVisible()
  }

  async assertModPicked(name: string): Promise<void> {
    await expect(this.modButton(name), `the mod ${name} should be the one edited`).toHaveAttribute('aria-pressed', 'true')
  }

  async assertRegistryPicked(registry: string): Promise<void> {
    await expect(this.registrySelect, `the registry ${registry} should be the one shown`).toHaveValue(registry)
  }

  async assertEntryListed(name: string): Promise<void> {
    await expect(this.entryButton(name), `the entry ${name} should be in the list`).toBeVisible()
  }

  async assertEntryNotListed(name: string): Promise<void> {
    await expect(this.entryButton(name), `the entry ${name} should not be in the list`).toBeHidden()
  }

  async assertEntryOpen(name: string): Promise<void> {
    await expect(this.entryButton(name), `the entry ${name} should be the chosen one`).toHaveAttribute('aria-pressed', 'true')
    await expect(this.saveButton, 'the form of the entry should have its save button').toBeVisible()
  }

  async assertNewEntryDraft(): Promise<void> {
    await expect(this.newEntryIdInput, 'a new entry should ask for its id').toBeVisible()
    await expect(this.cancelNewEntryButton, 'a new entry should have a way back').toBeVisible()
  }

  async assertEntryChanged(): Promise<void> {
    await expect(this.revertButton.or(this.deleteButton).first(), 'a changed entry should offer to be put back or deleted').toBeVisible()
  }

  async assertFieldValue(label: string, value: string): Promise<void> {
    await expect(this.fieldInput(label), `the field ${label} should hold ${value}`).toHaveValue(value)
  }
}
