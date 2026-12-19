import { locale, registerStrings, t } from '@sdk'
import english from './neighbours.en.json'

registerStrings('en', english)

// Saves contain the finished Russian letter. Match only shipped templates, leaving custom letters alone.
const templates = Object.keys(english)
  .filter((key) => key.includes('\n') || (key.includes('{item}') && !key.startsWith('[')))
  .map((key) => {
    const names: string[] = []
    const pattern = key
      .split(/(\{\w+\})/)
      .map((part, i) => {
        if (i % 2 === 0) return part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
        if (part === '{a}') return 'а?'
        if (part === '{sya}') return '(?:ась|ся)'
        names.push(part.slice(1, -1))
        return '([^\\n]*?)'
      })
      .join('')
    return { key, names, pattern: new RegExp('^' + pattern + '$') }
  })

function translatePart(text: string) {
  for (const { key, names, pattern } of templates) {
    const match = pattern.exec(text)
    if (!match) continue
    const vars: Record<string, string> = {}
    names.forEach((name, i) => {
      const value = match[i + 1]!
      vars[name] = name === 'player' && value !== 'сосед' ? value : t(value)
    })
    return t(key, vars)
  }
  return text
}

export function letterText(text: string): string {
  return locale.value === 'ru' ? text : text.split('\n\nP. S. ').map(translatePart).join('\n\nP.S. ')
}
