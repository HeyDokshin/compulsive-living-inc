/** UI texts of the museum's halls, research and keepsakes (exhibits' and artifacts' own texts are content, in Russian). */
import { registerStrings } from '@sdk'

registerStrings('ru', {
  'mus.artifact_look': 'Артефакт: {name}',
  'mus.artifact_empty': 'Место для артефакта',
  'mus.artifact_hint': 'Этот артефакт ещё не найден. Он откроется в исследовании «{chain}».',
  'mus.shown': 'Собрано {n} из {of}',
  'mus.missing': 'Не хватает: {names}',
  'mus.keep': 'Памятный подарок: {name}',
  'mus.keep_take': 'Забрать',
  'mus.keep_had': 'Получено',
  'mus.keep_given': 'Это вам от музея: «{name}». Пусть напоминает об острове!',
  'mus.keep_full': 'В карманах нет места. Подарок подождёт здесь, у меня.',
})

registerStrings('en', {
  'mus.artifact_look': 'Artifact: {name}',
  'mus.artifact_empty': 'A place for an artifact',
  'mus.artifact_hint': 'This artifact has not been found yet. The research “{chain}” leads to it.',
  'mus.shown': '{n} of {of} collected',
  'mus.missing': 'Still missing: {names}',
  'mus.keep': 'Keepsake: {name}',
  'mus.keep_take': 'Take it',
  'mus.keep_had': 'Received',
  'mus.keep_given': 'From the museum to you: “{name}”. Let it remind you of the island!',
  'mus.keep_full': 'Your pockets are full. The gift will wait here with me.',
})
