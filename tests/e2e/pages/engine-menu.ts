/**
 * The Esc menu of an island being played: the tab of the island itself (save, download a copy, replace it from
 * a file, start a new one) and the tab of the settings with its pages (picture, graphics, sound, interface,
 * keys, island).
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export type SettingsPageName = 'Картинка' | 'Графика' | 'Звук' | 'Интерфейс' | 'Управление' | 'Остров'

export class EngineMenuPage extends WindowPage {
  readonly islandTab: Locator
  readonly settingsTab: Locator
  readonly editorButton: Locator
  readonly titleScreenButton: Locator
  readonly saveButton: Locator
  readonly downloadCopyButton: Locator
  readonly replaceFromFileButton: Locator
  readonly islandFromFileButton: Locator
  readonly confirmButton: Locator
  readonly cancelButton: Locator
  readonly newIslandButton: Locator
  readonly cameraShakeCheckbox: Locator
  readonly showFpsCheckbox: Locator
  readonly dynamicResolutionCheckbox: Locator
  readonly resetGraphicsButton: Locator
  readonly masterVolumeSlider: Locator
  readonly sfxVolumeSlider: Locator
  readonly musicVolumeSlider: Locator
  readonly ambientVolumeSlider: Locator
  readonly uiVolumeSlider: Locator
  readonly mutedCheckbox: Locator
  readonly instantTextCheckbox: Locator
  readonly islandDateInput: Locator
  readonly deviceDateButton: Locator
  readonly resetKeysButton: Locator

  constructor(page: Page) {
    super(page, 'engine:menu', 'Меню')
    this.islandTab = this.dialog.getByRole('tab', { name: 'Мой остров', exact: true })
    this.settingsTab = this.dialog.getByRole('tab', { name: 'Настройки', exact: true })
    this.editorButton = this.dialog.getByRole('button', { name: 'Редактор', exact: true })
    this.titleScreenButton = this.dialog.getByRole('button', { name: 'Главное меню', exact: true })
    this.saveButton = this.dialog.getByRole('button', { name: 'Сохранить', exact: true })
    this.downloadCopyButton = this.dialog.getByRole('button', { name: 'Скачать копию', exact: true })
    this.replaceFromFileButton = this.dialog.getByRole('button', { name: 'Заменить из файла', exact: true })
    this.islandFromFileButton = this.dialog.getByRole('button', { name: 'Остров из файла', exact: true })
    this.confirmButton = this.dialog.getByRole('button', { name: 'Да', exact: true })
    this.cancelButton = this.dialog.getByRole('button', { name: 'Нет', exact: true }).first() // (the way out under the sheet says it too)
    this.newIslandButton = this.dialog.getByRole('button', { name: 'Новый остров', exact: true })
    this.cameraShakeCheckbox = this.dialog.getByRole('checkbox', { name: 'Тряска камеры', exact: true })
    this.showFpsCheckbox = this.dialog.getByRole('checkbox', { name: 'Показывать FPS', exact: true })
    this.dynamicResolutionCheckbox = this.dialog.getByRole('checkbox', { name: 'Динамическое разрешение', exact: true })
    this.resetGraphicsButton = this.dialog.getByRole('button', { name: 'Как в уровне качества', exact: true })
    this.masterVolumeSlider = this.dialog.getByRole('slider', { name: 'Общая громкость', exact: true })
    this.sfxVolumeSlider = this.dialog.getByRole('slider', { name: 'Звуки', exact: true })
    this.musicVolumeSlider = this.dialog.getByRole('slider', { name: 'Музыка', exact: true })
    this.ambientVolumeSlider = this.dialog.getByRole('slider', { name: 'Природа', exact: true })
    this.uiVolumeSlider = this.dialog.getByRole('slider', { name: 'Интерфейс', exact: true })
    this.mutedCheckbox = this.dialog.getByRole('checkbox', { name: 'Без звука', exact: true })
    this.instantTextCheckbox = this.dialog.getByRole('checkbox', { name: 'Реплики сразу целиком', exact: true })
    this.islandDateInput = this.dialog.getByLabel('Дата на острове', { exact: true })
    this.deviceDateButton = this.dialog.getByRole('button', { name: 'Как на устройстве', exact: true })
    this.resetKeysButton = this.dialog.getByRole('button', { name: 'Сбросить', exact: true })
  }

  settingsPageTab(name: SettingsPageName): Locator {
    return this.dialog.getByRole('tab', { name, exact: true })
  }

  optionButton(name: string): Locator {
    return this.dialog.getByRole('button', { name, exact: true })
  }

  keyRow(action: string): Locator {
    return this.dialog.getByRole('button', { name: action })
  }

  async openIsland(): Promise<void> {
    await this.islandTab.click()
  }

  async openSettings(page?: SettingsPageName): Promise<void> {
    await this.settingsTab.click()
    if (page !== undefined) await this.settingsPageTab(page).click()
  }

  async saveIsland(): Promise<void> {
    await this.saveButton.click()
  }

  async downloadCopy(): Promise<void> {
    await this.downloadCopyButton.click()
  }

  async askToReplaceFromFile(): Promise<void> {
    await this.replaceFromFileButton.click()
  }

  async confirm(): Promise<void> {
    await this.confirmButton.click()
  }

  async cancel(): Promise<void> {
    await this.cancelButton.click()
  }

  async startNewIsland(): Promise<void> {
    await this.newIslandButton.click()
  }

  async leaveToTitle(): Promise<void> {
    await this.titleScreenButton.click()
  }

  async openEditor(): Promise<void> {
    await this.editorButton.click()
  }

  async chooseOption(name: string): Promise<void> {
    await this.optionButton(name).click()
  }

  async resetGraphics(): Promise<void> {
    await this.resetGraphicsButton.click()
  }

  async setVolume(slider: Locator, value: number): Promise<void> {
    await slider.fill(String(value))
  }

  async setIslandDate(isoDate: string): Promise<void> {
    await this.islandDateInput.fill(isoDate)
    await this.islandDateInput.press('Enter') // (the field is taken when it is left, or by Enter)
  }

  async useDeviceDate(): Promise<void> {
    await this.deviceDateButton.click()
  }

  async startRebinding(action: string): Promise<void> {
    await this.keyRow(action).click()
  }

  async rebind(action: string, key: string): Promise<void> {
    await this.keyRow(action).click()
    await expect(this.keyRow(action), `the action ${action} should wait for its new key`).toHaveAttribute('aria-pressed', 'true')
    await this.page.keyboard.press(key)
  }

  async resetKeys(): Promise<void> {
    await this.resetKeysButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.islandTab, "the menu should have the island's tab").toBeVisible()
    await expect(this.settingsTab, 'the menu should have the tab of the settings').toBeVisible()
    await expect(this.titleScreenButton, 'the menu should offer the way to the title screen').toBeVisible()
  }

  async assertIslandTabOpen(): Promise<void> {
    await expect(this.islandTab, "the island's tab should be the open one").toHaveAttribute('aria-selected', 'true')
  }

  async assertSettingsTabOpen(): Promise<void> {
    await expect(this.settingsTab, 'the tab of the settings should be the open one').toHaveAttribute('aria-selected', 'true')
  }

  async assertSettingsPageOpen(name: SettingsPageName): Promise<void> {
    await expect(this.settingsPageTab(name), `the page ${name} of the settings should be the open one`).toHaveAttribute('aria-selected', 'true')
  }

  async assertIslandCanBeSaved(): Promise<void> {
    await expect(this.saveButton, 'an island being played should be offered to save').toBeVisible()
    await expect(this.downloadCopyButton, 'a saved island should be offered as a copy to download').toBeVisible()
    await expect(this.newIslandButton, 'an island being played should offer to start a new one').toBeVisible()
  }

  async assertConfirmationAsked(): Promise<void> {
    await expect(this.confirmButton, 'the change should be asked about a second time').toBeVisible()
    await expect(this.cancelButton, 'the question should have a way back').toBeVisible()
  }

  async assertNoConfirmationAsked(): Promise<void> {
    await expect(this.confirmButton, 'nothing should be asked about').toBeHidden()
  }

  async assertOptionChosen(name: string): Promise<void> {
    await expect(this.optionButton(name), `the option ${name} should be the chosen one`).toHaveAttribute('aria-pressed', 'true')
  }

  async assertOptionNotChosen(name: string): Promise<void> {
    await expect(this.optionButton(name), `the option ${name} should not be the chosen one`).toHaveAttribute('aria-pressed', 'false')
  }

  async assertSoundPage(): Promise<void> {
    await expect(this.masterVolumeSlider, 'the sound page should have the master volume').toBeVisible()
    await expect(this.mutedCheckbox, 'the sound page should have the mute switch').toBeVisible()
  }

  async assertWaitingForKey(action: string): Promise<void> {
    await expect(this.keyRow(action), `the action ${action} should wait for its new key`).toHaveAttribute('aria-pressed', 'true')
  }

  async assertNotWaitingForKey(action: string): Promise<void> {
    await expect(this.keyRow(action), `the action ${action} should not wait for a key`).toHaveAttribute('aria-pressed', 'false')
  }
}
