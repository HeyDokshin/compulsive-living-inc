/** Choosing finishes at the workbench, in Russian and English. */
import { registerStrings } from '@sdk'

registerStrings('en', {
  Мастерить: 'Craft',
  Верстак: 'Workbench',
  Готово: 'Made',
  Смастерить: 'Make',
  Перекрасить: 'Repaint',
  Перекрашено: 'Repainted',
  'Новый рецепт': 'New recipe',
  'Смастерить можно на верстаке.': 'Make it at the workbench.',
  'Известно рецептов: {n} из {total}. Новые — на открытках в магазине.': 'Recipes known: {n} of {total}. Find more on cards in the shop.',
  'В карманах нет поделок, которые можно перекрасить.': 'There’s nothing in your pockets to repaint.',
  'Одна краска — одна перекраска. Краски: {n}.': 'One paint per colour change. Paint left: {n}.',
  'Нужна краска: её делают на верстаке из двух цветов.': 'Make paint at the workbench with two flowers.',
})

registerStrings('ru', {
  'cr.pick': 'Нажмите на вещь, чтобы выбрать, из чего её части.',
  'cr.noRoom': 'Нет места в сумке',
})

registerStrings('en', {
  'cr.pick': 'Tap a thing to choose what its parts are made of.',
  'cr.noRoom': 'No room in your pockets',
})
