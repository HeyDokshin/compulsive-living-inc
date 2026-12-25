/** The editor's form while one types in it: a field stays what it was, and the text and the fields are one entry. */
import { describe, expect, it } from 'vitest'
import { z } from 'zod'
import { Editor } from '../../../src/plugins/editor/ui'
import { button, mount, text, walk } from '../../helpers/component'

type Entry = { id: string } & Record<string, unknown>
type Typed = (e: { target: { value: string } }) => void

/** The editor open on one entry of the mod's own: its form, and the fields in it, each with its state kept between renders. */
function editing(entry: Entry, schema: z.ZodType) {
  const saved: string[] = []
  const api = {
    mods: {
      list: () => [{ id: 'my', name: 'My', source: 'installed', active: true }],
      read: () => null,
      write: (_mod: string, _path: string, file: string) => Promise.resolve(void saved.push(file)),
    },
    content: {
      registries: () => [{ name: 'items', size: 1 }],
      ids: () => [entry.id],
      get: () => entry,
      without: () => entry,
      schema: () => z.toJSONSchema(schema, { io: 'input' }),
      check: (_registry: string, e: unknown) => (schema.safeParse(e).success ? [] : ['bad']),
      ownerOf: () => 'content:core',
    },
    ui: { itemIcon: () => Promise.resolve('') },
  }
  const component = (tree: ReturnType<typeof walk>, name: string) => [...tree].filter((v) => typeof v.type === 'function' && v.type.name === name)
  const editor = mount(Editor, { api, cfg: { listLimit: 200 }, kinds: { all: () => [], get: () => undefined } } as never)
  const first = [...walk(editor.render())].find((v) => v.type === 'button' && v.props.class === 'cl-row')!
  ;(first.props.onClick as () => void)()
  const opened = component(walk(editor.render()), 'Form')[0]!
  const form = mount(opened.type as never, opened.props as object)
  const row = (key: string) => component(walk(form.render()), 'FieldRow').find((v) => (v.props.field as { key: string }).key === key)
  /** What `FieldInput` was given for a field now. */
  const given = (key: string) => component(walk(row(key)), 'FieldInput')[0]!
  const field = (key: string) => {
    // (Preact keeps the input while its row's key and the type stay: so does this one, its props follow the form)
    const props = { ...given(key).props }
    const rowKey = row(key)!.key
    const input = mount(given(key).type as never, props)
    const tree = () => {
      expect(row(key)!.key).toBe(rowKey)
      Object.assign(props, given(key).props)
      return [...walk(input.render())]
    }
    const box = () => tree().find((v) => (v.type === 'input' && v.props.type !== 'color') || v.type === 'textarea')!
    return {
      type: (value: string) => (box().props.onInput as Typed)({ target: { value } }),
      tree,
      shows: () => box().props.value,
      kind: () => (given(key).props.field as { kind: string }).kind,
      value: () => given(key).props.value,
    }
  }
  const says = () => text(form.render())
  return {
    field,
    has: (key: string) => !!row(key),
    press: (label: string) => button(form.render(), label)(),
    says,
    /** The whole entry as text. */
    write: (value: string) => ([...walk(form.render())].find((v) => v.type === 'textarea')!.props.onInput as Typed)({ target: { value } }),
    written: () => [...walk(form.render())].find((v) => v.type === 'textarea')?.props.value,
    saved,
  }
}

describe('a field while one types in it', () => {
  it('stays JSON when what is typed happens to be a list of texts', () => {
    const { field } = editing({ id: 'a:b' }, z.looseObject({ id: z.string(), of: z.union([z.string(), z.array(z.string())]).optional() }))
    const of = field('of')
    expect(of.kind()).toBe('json')
    of.type('["a"]')
    of.type('["a"] ')
    expect([of.kind(), of.value()]).toEqual(['json', ['a']])
  })

  it('stays a colour while its number is unfinished, the swatch on the last whole one', () => {
    const { field } = editing({ id: 'a:b', color: '#aabbcc' }, z.looseObject({ id: z.string(), color: z.string() }))
    const color = field('color')
    const swatch = () => color.tree().find((v) => v.type === 'input' && v.props.type === 'color')?.props.value
    color.type('#aabbc')
    expect([color.kind(), color.shows(), swatch()]).toEqual(['color', '#aabbc', '#aabbcc'])
    color.type('#aabbcd')
    expect([color.kind(), swatch()]).toEqual(['color', '#aabbcd'])
  })

  it('stays one line when its text grows long', () => {
    const { field } = editing({ id: 'a:b', name: 'x' }, z.looseObject({ id: z.string(), name: z.string() }))
    const name = field('name')
    name.type('x'.repeat(61))
    expect(name.kind()).toBe('text')
  })

  it('stays in the form when emptied, though the schema does not know it', () => {
    const { field, has } = editing({ id: 'a:b', extra: 5 }, z.looseObject({ id: z.string() }))
    field('extra').type('')
    expect(has('extra')).toBe(true)
  })
})

describe('the entry as text', () => {
  const schema = z.looseObject({ id: z.string(), price: z.number() })

  it('goes into the fields: values, and fields that were not there', () => {
    const { field, has, press, write } = editing({ id: 'a:b', price: 1 }, schema)
    press('Текстом')
    write('{ id: "a:c", price: 99, note: "new" }')
    press('Полями')
    expect(field('price').shows()).toBe('99')
    expect(has('note')).toBe(true)
    // (the id of an entry that exists stays)
    press('Текстом')
    write('{ price: 7 }')
    press('Полями')
    expect(field('price').value()).toBe(7)
    expect(has('note')).toBe(false)
  })

  it('that cannot be read stays as text, and says why', () => {
    const { press, write, written, says } = editing({ id: 'a:b', price: 1 }, schema)
    press('Текстом')
    write('{ price: ')
    press('Полями')
    expect(written()).toBe('{ price: ')
    expect(says()).toContain('Текст не читается')
    write('{ price: 2 }')
    press('Полями')
    expect(written()).toBeUndefined()
    expect(says()).not.toContain('Текст не читается')
  })

  it('waits for a field that is not a value yet, so nothing typed is lost on the way', () => {
    const { field, press, written, says } = editing({ id: 'a:b', price: 1 }, schema)
    const price = field('price')
    price.type('12x')
    press('Текстом')
    expect(written()).toBeUndefined()
    expect(says()).toContain('price: нужно число')
    price.type('12')
    press('Текстом')
    expect(JSON.parse(String(written()))).toEqual({ id: 'a:b', price: 12 })
  })
})
