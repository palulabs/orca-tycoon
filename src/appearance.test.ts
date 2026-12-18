// The look follows Orca's light or dark appearance unless the viewer picks one.
import { assert, test } from 'orca/testing'
import { APPEARANCES, appearanceOf, darkFor, orcaIsDark, savedAppearance } from './appearance.js'

const root = (...classes: string[]) => ({ classList: { contains: (c: string) => classes.includes(c) } })
const media = (dark: boolean) => (query: string) => ({ matches: dark && query === '(prefers-color-scheme: dark)' })

test('a new viewer follows Orca, and a pick an older release saved is kept', () => {
  assert.equal(appearanceOf(null), 'orca')
  assert.equal(appearanceOf(''), 'orca')
  assert.equal(appearanceOf('dark'), 'orca')
  assert.equal(appearanceOf('true'), 'dark')
  assert.equal(appearanceOf('false'), 'light')
  for (const pick of APPEARANCES) {
    const saved = savedAppearance(pick)
    assert.equal(appearanceOf(saved), pick)
  }
  assert.equal(savedAppearance('orca'), null)
})

test('following Orca draws what Orca shows, a pick draws its own look', () => {
  assert.equal(darkFor('orca', true), true)
  assert.equal(darkFor('orca', false), false)
  for (const orcaDark of [true, false]) {
    assert.equal(darkFor('dark', orcaDark), true)
    assert.equal(darkFor('light', orcaDark), false)
  }
})

test('Orca’s look comes from the class on <html>, else from the system', () => {
  assert.equal(orcaIsDark(root('dark'), media(false)), true)
  assert.equal(orcaIsDark(root('light'), media(true)), false)
  assert.equal(orcaIsDark(root(), media(true)), true)
  assert.equal(orcaIsDark(root(), media(false)), false)
  assert.equal(orcaIsDark(undefined, undefined), false)
})
