/** Words of eating, in Russian and English. */
import { registerStrings } from '@sdk'

registerStrings('ru', {
  'energy.eat': 'Съесть',
  'energy.eatWhat': 'Съесть: {name}',
  'energy.full': 'Больше не влезет!',
  'energy.yum': 'Ням! Вкусно. Бегается легче.',
  'energy.title': 'Сытость: {n} из {max}. Бег быстрее, и хватит сил срубить дерево.',
})

registerStrings('en', {
  'energy.eat': 'Eat',
  'energy.eatWhat': 'Eat: {name}',
  'energy.full': 'No room for more!',
  'energy.yum': 'Yum! Running feels lighter.',
  'energy.title': 'Fed: {n} of {max}. You run faster and can fell a tree.',
})
