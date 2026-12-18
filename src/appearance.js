// Light or dark: the panel follows Orca's own appearance unless the viewer picks one of the three
// choices in the header. Only a pick of light or dark is saved; following Orca saves nothing.

/** The choices: follow Orca, or keep one look whatever Orca shows. */
export const APPEARANCES = ['orca', 'light', 'dark']

/**
 * The saved choice. Older releases saved `true` or `false` once the viewer pressed the switch, so
 * those stay the look they picked; nothing saved, or anything else, follows Orca.
 */
export function appearanceOf(saved) {
  if (saved === 'true') return 'dark'
  if (saved === 'false') return 'light'
  return 'orca'
}

/** What to save for a choice: the old `true` / `false`, or null to save nothing and follow Orca. */
export const savedAppearance = (pick) => (pick === 'dark' ? 'true' : pick === 'light' ? 'false' : null)

/** Whether the office is drawn dark, for a choice and whether Orca is dark now. */
export const darkFor = (pick, orcaDark) => (pick === 'orca' ? orcaDark === true : pick === 'dark')

/**
 * Whether Orca is dark now, from the `light` / `dark` class Orca's frame shell keeps on `<html>`;
 * without either, as in a plain browser, the system preference.
 */
export function orcaIsDark(root, media) {
  if (root?.classList?.contains('dark')) return true
  if (root?.classList?.contains('light')) return false
  return media?.('(prefers-color-scheme: dark)')?.matches === true
}
