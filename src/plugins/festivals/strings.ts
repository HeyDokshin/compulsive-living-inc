/**
 * Every line of the festival stories, in Russian and English. Content (content/festivals) holds
 * the keys; scenes translate their lines, cast names and answers through `t`.
 */
import { registerStrings } from '@sdk'

registerStrings('ru', {
  // --- the plugin's own words
  'fest.numLocale': 'ru-RU',
  'fest.journal': 'Праздники',
  'fest.journal.empty': 'Праздников с историей пока нет.',
  'fest.journal.never': 'Этот праздник вы ещё не встречали. Смотрительница музея поможет пройти его по памяти.',
  'fest.journal.missed': 'Праздник прошёл без вас. В архиве музея его можно пройти по памяти.',
  'fest.state.never': '· {year}, не встречали',
  'fest.state.live': '· {year}, идёт',
  'fest.state.memory': '· {year}, по памяти',
  'fest.state.missed': '· {year}, пропущен',
  'fest.state.finished': '· {year}, пройден',
  'fest.progress': '{have} из {need}',
  'fest.step.done': '{name}: {title}',
  'fest.part.done': '{name}: «{title}» — готово!',
  'fest.daily': '{name}: {step}',
  'fest.reward': 'Награда праздника: {what}',
  'fest.reward.recipe': 'рецепт «{name}»',
  'fest.reward.bells': '{n} свистулек',
  'fest.reward.owed': 'Карманы полны: награда праздника подождёт, пока в них появится место.',
  'fest.deliver.label': 'Отдать: {what} ×{count}',
  'fest.deliver.thanks': 'Спасибо! Это как раз то, что нужно (×{count}).',
  'fest.deliver.short': 'Мне бы ещё {what} — {count}. Приноси, когда будет!',
})

registerStrings('en', {
  'fest.numLocale': 'en-US',
  'fest.journal': 'Festivals',
  'fest.journal.empty': 'No festivals with a story yet.',
  'fest.journal.never': 'You have not seen this festival yet. The museum keeper can help you play it from memory.',
  'fest.journal.missed': 'The festival went by without you. You can play it from memory in the museum archive.',
  'fest.state.never': '· {year}, not seen yet',
  'fest.state.live': '· {year}, going on',
  'fest.state.memory': '· {year}, from memory',
  'fest.state.missed': '· {year}, missed',
  'fest.state.finished': '· {year}, played',
  'fest.progress': '{have} of {need}',
  'fest.step.done': '{name}: {title}',
  'fest.part.done': '{name}: “{title}” is done!',
  'fest.daily': '{name}: {step}',
  'fest.reward': 'Festival reward: {what}',
  'fest.reward.recipe': 'the “{name}” recipe',
  'fest.reward.bells': '{n} bells',
  'fest.reward.owed': 'Your pockets are full: the festival reward will wait until there is room.',
  'fest.deliver.label': 'Give: {what} ×{count}',
  'fest.deliver.thanks': 'Thank you! Just what I needed (×{count}).',
  'fest.deliver.short': 'I still need {what} — {count}. Bring it when you have it!',
})
