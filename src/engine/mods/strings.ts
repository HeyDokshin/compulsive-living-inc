/** What a mod is refused for, in English (the Russian text is the key). */
import { registerStrings } from '../i18n/i18n'

registerStrings('en', {
  'zip повреждён': 'the zip is damaged',
  'zip с паролем не поддерживается': 'a zip with a password cannot be opened',
  'недопустимый путь в zip: {name}': 'a path in the zip is not allowed: {name}',
  'zip обрезан': 'the zip is cut short',
  'неизвестное сжатие в zip: {name}': 'unknown compression in the zip: {name}',
  'мод слишком большой': 'the mod is too big',
  'это не zip-файл': 'this is not a zip file',
  'в моде нет файла mod.json5': 'the mod has no mod.json5 file',
  'мод сделан для SDK {mod}, а в игре SDK {game} — обновите игру': 'the mod is made for SDK {mod}, and the game has SDK {game}: update the game',
  'мод сделан для SDK {mod}, а игра работает с SDK {game} и новее — обновите мод':
    'the mod is made for SDK {mod}, and the game works with SDK {game} and newer: update the mod',
  'зависимости идут по кругу': 'the mods need each other in a circle',
  'не загружен мод «{name}»': 'the mod “{name}” is not loaded',
  'нужен «{name}» — его нет или он выключен': 'it needs “{name}”, which is missing or switched off',
  'импорт за пределы мода: {path}': 'an import from outside the mod: {path}',
  'нет файла {path}': 'there is no file {path}',
  'файлы импортируют друг друга по кругу: {path}': 'the files import each other in a circle: {path}',
  'папка называется {folder}, а id мода — {id}': 'the folder is called {folder}, and the id of the mod is {id}',
  'мод «{id}» уже есть': 'there is a mod “{id}” already',
  'мод «{id}» нельзя менять в игре': 'the mod “{id}” cannot be changed in the game',
  'нет мода «{id}»': 'there is no mod “{id}”',
  'код: {error}': 'code: {error}',
  'id «{id}» занят самой игрой': 'the id “{id}” belongs to the game itself',
  '{file}: нет export default definePlugin(…)': '{file}: there is no export default definePlugin(…)',
  'id плагина «{plugin}» должен быть «{id}» или «{id}_…»': 'the id of the plugin “{plugin}” must be “{id}” or “{id}_…”',
  '{path}: можно импортировать только «@sdk» и свои файлы, а не «{spec}»': '{path}: only “@sdk” and the mod’s own files can be imported, not “{spec}”',
  файл: 'file',
  'только a-z, 0-9 и _, первая буква — латинская': 'only a-z, 0-9 and _, a letter first',
})
