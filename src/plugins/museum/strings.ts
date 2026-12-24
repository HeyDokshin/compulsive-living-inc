/** UI texts of the museum's halls, research and keepsakes (exhibits' and artifacts' own texts are content, in Russian). */
import { registerStrings } from '@sdk'
import english from './museum.en.json'

// English under the Russian text: research, the archive, the exhibits and the keeper's lines
registerStrings('en', english)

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
  // --- past festivals (with the festival stories)
  'fest.memory.tab': 'Праздники',
  'fest.memory.intro': 'Здесь хранятся истории праздников острова. Пропущенный праздник можно пройти по памяти — в любой день.',
  'fest.memory.row': '{name} · {year} · {state}',
  'fest.memory.state.never': 'ещё не встречали',
  'fest.memory.state.live': 'идёт на острове',
  'fest.memory.state.memory': 'проходите по памяти',
  'fest.memory.state.missed': 'пропущен',
  'fest.memory.state.finished': 'пройден',
  'fest.memory.play': 'Пройти по памяти',
  'museum.letters': 'Письма уехавших соседей: историй ждёт ответа — {n}',
  'museum.letters.open': 'Открыть журнал',
  'fest.memory.begin': 'Хорошо, вспомним «{name}» вместе. Шаги те же, что были бы на площади; что нужно сделать, записано в журнале праздников.',
  'fest.memory.no': 'Этот праздник сейчас не вспомнить: он идёт на острове или уже пройден.',
  'fest.memory.wait': 'Осталось дождаться утра.',
  'fest.memory.give': 'Отдать: {what} ×{count}',
  'fest.memory.given': 'Принято в архив праздника: {what} ×{count}.',
  'fest.memory.short': 'Для этого шага нужно: {what} ×{count}. Приносите, когда соберёте.',
  'fest.memory.read': 'Прочитать письмо из архива',
  'fest.memory.read.done': 'Письмо прочитано. Так всё и было на площади в тот вечер.',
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
  'fest.memory.tab': 'Festivals',
  'fest.memory.intro': 'The stories of the island’s festivals are kept here. A festival you missed can be played from memory — on any day.',
  'fest.memory.row': '{name} · {year} · {state}',
  'fest.memory.state.never': 'not seen yet',
  'fest.memory.state.live': 'going on',
  'fest.memory.state.memory': 'being played from memory',
  'fest.memory.state.missed': 'missed',
  'fest.memory.state.finished': 'played',
  'fest.memory.play': 'Play from memory',
  'museum.letters': 'Letters from neighbours who moved away: stories waiting for an answer — {n}',
  'museum.letters.open': 'Open the journal',
  'fest.memory.begin':
    'All right, let us remember “{name}” together. The steps are the ones you would take on the plaza; the festival journal says what to do.',
  'fest.memory.no': 'This festival cannot be remembered now: it is going on, or it has been played.',
  'fest.memory.wait': 'All that is left is to wait for the morning.',
  'fest.memory.give': 'Give: {what} ×{count}',
  'fest.memory.given': 'Taken into the festival’s archive: {what} ×{count}.',
  'fest.memory.short': 'This step needs: {what} ×{count}. Bring it when you have it.',
  'fest.memory.read': 'Read the letter from the archive',
  'fest.memory.read.done': 'The letter is read. That is just how it was on the plaza that evening.',
})
