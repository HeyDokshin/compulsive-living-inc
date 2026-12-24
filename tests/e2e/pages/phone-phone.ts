/**
 * The phone (Q): the home screen with the apps, the notifications behind the bell, and the milestones. A bare
 * window: it has no cross, the player puts it away with Q or Esc (specs use dismiss()).
 */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class PhonePhonePage extends WindowPage {
  readonly bellButton: Locator
  readonly backButton: Locator

  constructor(page: Page) {
    super(page, 'phone:phone', 'Телефон')
    this.bellButton = this.dialog.getByRole('button', { name: /^Уведомления/ })
    this.backButton = this.dialog.getByRole('button', { name: 'Назад', exact: true }).first()
  }

  appButton(name: string): Locator {
    return this.dialog.getByRole('button', { name })
  }

  async openApp(name: string): Promise<void> {
    await this.appButton(name).click()
  }

  async openNotifications(): Promise<void> {
    await this.bellButton.click()
    await expect(this.bellButton, 'the bell should be lit while the notifications are shown').toHaveAttribute('aria-pressed', 'true')
  }

  async openMilestones(): Promise<void> {
    await this.appButton('Вехи').click()
  }

  async goBack(): Promise<void> {
    await this.backButton.click()
  }

  override async assertOpen(): Promise<void> {
    await super.assertOpen()
    await expect(this.bellButton, 'the phone should have its bell').toBeVisible()
  }

  async assertHomeScreen(): Promise<void> {
    await expect(this.bellButton, 'the bell should not be lit on the home screen').toHaveAttribute('aria-pressed', 'false')
    await expect(this.backButton, 'the home screen should have nowhere to go back to').toBeHidden()
  }

  async assertNotificationsScreen(): Promise<void> {
    await expect(this.bellButton, 'the bell should be lit while the notifications are shown').toHaveAttribute('aria-pressed', 'true')
    await expect(this.backButton, 'the notifications should have a way back').toBeVisible()
  }

  async assertMilestonesScreen(): Promise<void> {
    await expect(this.bellButton, 'the bell should not be lit on the milestones').toHaveAttribute('aria-pressed', 'false')
    await expect(this.backButton, 'the milestones should have a way back').toBeVisible()
  }

  async assertAppOffered(name: string): Promise<void> {
    await expect(this.appButton(name), `the app ${name} should be on the home screen`).toBeVisible()
  }

  async assertAppNotOffered(name: string): Promise<void> {
    await expect(this.appButton(name), `the app ${name} should not be on the home screen`).toBeHidden()
  }

  async assertUnread(count: number): Promise<void> {
    await expect(this.bellButton, `the bell should count ${count} unread notifications`).toHaveAccessibleName(`Уведомления, новых: ${count}`)
  }

  async assertNothingUnread(): Promise<void> {
    await expect(this.bellButton, 'the bell should count nothing unread').toHaveAccessibleName('Уведомления')
  }
}
