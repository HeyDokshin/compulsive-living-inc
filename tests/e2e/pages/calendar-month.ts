/** The calendar: the days of a month, the chosen day's list beside them, or the month as a list. */
import { expect, type Locator, type Page } from '@playwright/test'
import { WindowPage } from './window'

export class CalendarMonthPage extends WindowPage {
  readonly days: Locator
  readonly dayButton: Locator
  readonly todayButton: Locator
  readonly listButton: Locator
  readonly nextMonthButton: Locator

  constructor(page: Page) {
    super(page, 'calendar:month', 'Календарь')
    this.days = this.dialog.getByRole('gridcell')
    this.dayButton = this.dialog.getByRole('button', { name: 'Дела дня', exact: true })
    this.todayButton = this.dialog.getByRole('button', { name: 'Сегодня', exact: true })
    this.listButton = this.dialog.getByRole('button', { name: 'Списком', exact: true })
    this.nextMonthButton = this.dialog.getByRole('button', { name: 'Месяц / год +', exact: true })
  }

  async assertMonth(title: string | RegExp): Promise<void> {
    await expect(this.dialog.getByRole('heading', { level: 2 }), 'the calendar should be at this month').toContainText(title)
  }

  async assertTells(text: string | RegExp): Promise<void> {
    await expect(this.dialog, 'the calendar should tell of it').toContainText(text)
  }
}
