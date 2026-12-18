// Compact: the office as a pixel list. One row per project, its name on a plaque, then the agents
// at work side by side at their desks. Whoever is done or idle (on a break in the other layouts)
// is counted on a badge at the right end of the project's first row. Subagents, little cube
// critters in their role's colour, stand on a line of their own under their agent's desk, joined
// to it by a bracket in the agent's shirt colour. A row is never more than those two lines: when a
// team does not fit across, the rest of it goes into another row under it, with the team's name
// and a number. Whoever comes or goes fades in or out where they sit, and the rest slide over.
// No commons, no walking, no dog.
//
// The panel keeps the mechanics (who is at work, clicks, bubbles, the clock); this file owns where
// things are and how they look, with Brick's people and desks.

import { C, SEAT_H, SEAT_W, XMAS, desk, glyph, holidayLights, look, painter, person, roleColor, workstation } from './sprites.js'

const M = 3 // floor around and between the rows
const PAD = 3 // inside a row, between its rug and what stands on it
const HEAD_H = 10 // the name plaque across the top of a row, and the badge at its right end
const DESK_W = SEAT_W + 4 // one agent's desk, as in Brick
const SUB_W = 8 // one subagent on the line under its agent
const SUB_GAP = 4 // between two of them: half a subagent
export const SUB_PITCH = SUB_W + SUB_GAP
const MAX_SUBS = 4 // beyond this a +N says how many more
const PLUS_W = 10 // room for that +N
const SUB_H = 24 // the subagents' line: the bracket, room for a ? or !, then the subagents
const GAP = 2 // between two agents on a line
const BADGE_H = 7
const LABEL_PX = 10 // the nameplate's font, in CSS pixels
const CHAR_PX = 6.1 // one character of it: the font is monospace
const LABEL_CHARS = 12 // longer nameplates are cut short
/** The pixel scale: a list stays small, so it does not grow with the panel. */
export const COMPACT_SCALE = 2
/** How long a fade or a slide takes, in milliseconds. */
export const TWEEN_MS = 375
// for a family whose agent wears the same shirt as its neighbour's: bracket colours that tell them apart
const FAMILY_COLORS = ['#5b8cff', '#ff7a6b', '#47c98f', '#f2b134', '#a66bff', '#2cc4d4', '#ef6aa8']
const PLANK = '#d9c8a4'
const SEAM = '#c9b78f'
const PLAQUE = '#2a2633'

/** How tall a nameplate is under a desk, in art pixels at `scale`. */
const labelH = (scale) => Math.ceil((LABEL_PX + 4) / scale)

/**
 * The rows of the list: one per bot (rooms mode: the bot at its head, its desks after it), then one
 * per project, a team with a room of its own (the [Bots] office) first, then by name, so rows stay
 * put while agents come and go. Every agent is in `seats`; `inRow(seat)` says whether it is at work,
 * else it is out the door. A project with no agent at all is left out, as in Brick.
 */
export function compactGroups(snapshot, bots, { families, familySeats, inRow }) {
  const groupOf = (id, name, desks, bot = null) => {
    const seats = families(desks.filter((d) => d.staff.length > 0))
      .flatMap(familySeats)
      .map((s) => ({ ...s, key: `${s.desk.id}|${s.staff.id}` }))
    return { id, name, bot, seats: seats.filter((s) => inRow(s)), away: seats.filter((s) => !inRow(s)) }
  }
  const botRows = (bots ?? []).map((bot) => groupOf(`bot:${bot.id}`, bot.name, bot.desks, bot))
  const teams = [...(snapshot?.floors ?? [])]
    .sort((a, b) => Number(b.ownRoom === true) - Number(a.ownRoom === true) || a.repo.localeCompare(b.repo))
    .map((floor) => groupOf(`team:${floor.repo}`, floor.repo, floor.desks))
    .filter((g) => g.seats.length + g.away.length > 0)
  return [...botRows, ...teams]
}

/**
 * Whether an agent is at work in the row, by its state: everyone but the done and idle, who are
 * out the door once `stillAtDesk` (the Stay at desk when done delay) is over. One waiting on
 * background tasks stays at its desk here, though it takes a break in Brick and the Loft.
 */
export function atWork(state, stillAtDesk = false) {
  return !(state === 'done' || state === 'idle') || stillAtDesk
}

/**
 * Packs items of `widths` into lines: the first line `firstW` wide, the others `restW`, `gap`
 * between neighbours. An item wider than its line gets a line of its own; one too wide for the
 * first line that would fit a later one leaves the first line empty. Returns item indices.
 */
export function packLines(widths, firstW, restW, gap) {
  const lines = []
  let line = []
  let used = 0
  widths.forEach((w, i) => {
    const room = lines.length === 0 ? firstW : restW
    if (!line.length && lines.length === 0 && w > firstW && w <= restW) lines.push([])
    else if (line.length && used + gap + w > room) {
      lines.push(line)
      line = []
      used = 0
    }
    used += (line.length ? gap : 0) + w
    line.push(i)
  })
  if (line.length) lines.push(line)
  return lines
}

/** How wide an agent's subagents stand on the line under it: the first MAX_SUBS, then +N. */
export function familyWidth(subs) {
  if (subs === 0) return 0
  return Math.min(subs, MAX_SUBS) * SUB_PITCH - SUB_GAP + (subs > MAX_SUBS ? PLUS_W : 0)
}

/** An agent's place on a line: its desk, its nameplate or its subagents, whichever is widest. */
export function seatWidth(subs, label, scale) {
  const text = Math.ceil((Math.min(label.length, LABEL_CHARS) * CHAR_PX + 4) / scale)
  return Math.max(DESK_W, text, familyWidth(subs))
}

/** The badge for `count` agents out: a mug and the number, on a plaque like the name's. */
export function badgeWidth(count, scale) {
  return 8 + Math.ceil((String(count).length * 7) / scale) + 2
}

/**
 * The list at `scale` for a panel `cssW` wide. `helpers`: families, familySeats, activeSpecialists,
 * inRow(seat) and label(seat), the nameplate. `bots`: the bots on the floor (rooms mode only).
 * Every row is a room: one line of agents, and a line under it for their subagents when any has
 * one, each family centred under its agent. A team too wide for one row goes on in more rows
 * (`part` 2, 3...) under the first, which alone has the badge counting who is out and, for a bot,
 * the bot at its head. Every agent is a seat, the ones out placed at the badge.
 */
export function layoutCompact(snapshot, cssW, scale, helpers, bots = []) {
  const artW = Math.max(DESK_W * 2 + (M + PAD) * 2, Math.floor(cssW / scale))
  const roomW = artW - M * 2
  const innerW = roomW - PAD * 2
  const lineH = SEAT_H + labelH(scale)
  const rooms = []
  const seats = []
  const specs = []
  let y = M
  for (const group of compactGroups(snapshot, bots, helpers)) {
    const head = group.bot ? DESK_W + GAP : 0
    const placed = group.seats.map((s) => {
      const subs = helpers.activeSpecialists(s.staff)
      return { ...s, subs, w: seatWidth(subs.length, helpers.label(s), scale) }
    })
    // the badge sits beside the name, so the agents have the row's whole width
    const lines = packLines(
      placed.map((s) => s.w),
      innerW - head,
      innerW,
      GAP
    )
    // a line of agents is followed by a line for their subagents, when any of them has one
    const subLine = (line) => line.some((i) => placed[i].subs.length > 0)
    let first = null
    for (const [li, line] of (lines.length ? lines : [[]]).entries()) {
      const h = HEAD_H + lineH + (subLine(line) ? SUB_H : 0) + 1
      const part = li + 1
      const room = { id: part === 1 ? group.id : `${group.id}#${part}`, x: M, y, w: roomW, h, name: part === 1 ? group.name : `${group.name} ·${part}`, team: group.name, part, bot: group.bot, badge: null }
      if (part === 1) {
        first = room
        if (group.away.length) {
          const bw = badgeWidth(group.away.length, scale)
          room.badge = { x: room.x + roomW - PAD - bw, y: y + 2, w: bw, h: BADGE_H, away: group.away }
        }
        if (group.bot) room.head = { bot: group.bot, x: room.x + PAD + 2, y: y + HEAD_H }
      }
      const ty = y + HEAD_H
      let tx = room.x + PAD + (part === 1 ? head : 0)
      let before = null // the colour of the family to the left on this line
      for (const i of line) {
        const s = placed[i]
        const sx = tx + Math.floor((s.w - DESK_W) / 2) + 2
        const seat = { key: s.key, desk: s.desk, staff: s.staff, room, x: sx, y: ty, slot: { x: tx, w: s.w }, family: null, inRow: true }
        if (s.subs.length) {
          // centred under the desk; the desk is centred in the slot, so under the slot's middle
          const fw = familyWidth(s.subs.length)
          const fx = tx + Math.floor((s.w - fw) / 2)
          const fy = ty + lineH
          const shown = s.subs.slice(0, MAX_SUBS)
          // the agent's shirt, unless the family beside it has that colour already
          const shirt = look(s.staff.id || 'x').shirt
          const color = shirt !== before ? shirt : FAMILY_COLORS.find((c) => c !== before)
          before = color
          seat.family = { x: fx, y: fy, w: fw, more: s.subs.length - shown.length, color }
          shown.forEach((spec, k) => specs.push({ key: `${s.key}|${spec.id}`, seat, spec, x: fx + k * SUB_PITCH, y: fy + 8 }))
        }
        seats.push(seat)
        tx += s.w + GAP
      }
      rooms.push(room)
      y += h + M
    }
    // out: placed at the badge, so a bubble or a frame for one of them points there
    const badge = first.badge
    for (const s of group.away) {
      seats.push({ key: s.key, desk: s.desk, staff: s.staff, room: first, x: badge.x + badge.w / 2 - SEAT_W / 2, y: badge.y + BADGE_H, slot: null, family: null, inRow: false })
    }
  }
  const artH = y
  return {
    compact: true,
    artW,
    artH,
    scale,
    lineH,
    building: { w: artW, h: artH },
    rooms,
    seats,
    specs,
    common: null,
    coordinator: null,
    teamCount: rooms.filter((r) => !r.bot && r.part === 1).length
  }
}

/** A seat's box on screen, for clicks and the selection frame: its place on the line, or the badge. */
export function compactSeatBox(layout, seat) {
  if (!seat.inRow) {
    const b = seat.room.badge
    return [b.x, b.y, b.w, b.h]
  }
  return [seat.slot.x, seat.y, seat.slot.w, layout.lineH]
}

/** A bot's box at the head of its row, or null. */
export function compactBotBox(layout, botId) {
  const head = layout.rooms.find((r) => r.head?.bot.id === botId)?.head
  return head ? [head.x - 2, head.y, DESK_W, SEAT_H] : null
}

/** A subagent's box on its line, for clicks, its bubble and the selection frame. */
export const compactSpecBox = (sp) => [sp.x, sp.y - 3, SUB_W, 15]

/** What is under an art point: `{ seat }`, `{ spec }`, `{ bot }` or `{ out: room }` (its badge), or null. */
export function compactAt(layout, ax, ay) {
  const inBox = ([x, y, w, h]) => ax >= x && ax < x + w && ay >= y && ay < y + h
  for (const room of layout.rooms) {
    if (!inBox([room.x, room.y, room.w, room.h])) continue
    if (room.head && inBox(compactBotBox(layout, room.head.bot.id))) return { bot: room.head.bot }
    const b = room.badge
    if (b && inBox([b.x - 1, b.y - 1, b.w + 2, b.h + 2])) return { out: room }
    const spec = layout.specs.find((sp) => sp.seat.room === room && inBox(compactSpecBox(sp)))
    if (spec) return { spec }
    const seat = layout.seats.find((s) => s.inRow && s.room === room && inBox(compactSeatBox(layout, s)))
    return seat ? { seat } : null
  }
  return null
}

// ---- fading and sliding ------------------------------------------------------------------------
// Everything drawn is keyed: `room:<id>`, `seat:<desk|staff>`, `spec:<desk|staff|specialist>`. Each
// key tweens from where it is now to where the latest layout puts it; a newcomer fades in at its
// place, one that left fades out where it was. A layout that comes mid-tween starts from wherever
// things are at that moment, so nothing jumps.

const ease = (k) => 1 - (1 - k) ** 3

/** Where a tween is at `now`: x, y, h (a room's height) and alpha a; `done` once it has arrived. */
export function sampleTween(e, now, ms = TWEEN_MS) {
  const k = Math.min(1, Math.max(0, (now - e.start) / ms))
  const q = ease(k)
  const mix = (a, b) => a + (b - a) * q
  return { x: mix(e.from.x, e.to.x), y: mix(e.from.y, e.to.y), h: mix(e.from.h, e.to.h), a: mix(e.from.a, e.to.a), done: k >= 1 }
}

/** What a layout puts where: rooms, the agents in the row and their subagents, by key. */
export function compactTargets(layout) {
  const out = new Map()
  for (const room of layout.rooms) out.set(`room:${room.id}`, { x: room.x, y: room.y, h: room.h, item: room })
  for (const seat of layout.seats) if (seat.inRow) out.set(`seat:${seat.key}`, { x: seat.x, y: seat.y, h: 0, item: seat })
  for (const sp of layout.specs) out.set(`spec:${sp.key}`, { x: sp.x, y: sp.y, h: 0, item: sp })
  return out
}

/**
 * Points every tween in `anim` (key -> tween) at `targets`, as of `now`. New keys fade in, unless
 * `instant` (the first office drawn is already true when the panel opens); keys gone fade out
 * where they are. Each keeps the latest thing it stands for in `item`, a leaving one the last.
 */
export function retarget(anim, targets, now, { instant = false, ms = TWEEN_MS } = {}) {
  for (const [key, t] of targets) {
    const to = { x: t.x, y: t.y, h: t.h ?? 0, a: 1 }
    const e = anim.get(key)
    if (!e) {
      anim.set(key, { from: { ...to, a: instant ? 1 : 0 }, to, start: now, item: t.item, leaving: false })
      continue
    }
    e.item = t.item
    if (!e.leaving && e.to.x === to.x && e.to.y === to.y && e.to.h === to.h) continue
    const at = sampleTween(e, now, ms)
    e.from = { x: at.x, y: at.y, h: at.h, a: at.a }
    e.to = to
    e.start = now
    e.leaving = false
  }
  for (const [key, e] of anim) {
    if (targets.has(key) || e.leaving) continue
    const at = sampleTween(e, now, ms)
    if (instant) {
      anim.delete(key)
      continue
    }
    e.from = { x: at.x, y: at.y, h: at.h, a: at.a }
    e.to = { ...e.from, a: 0 }
    e.start = now
    e.leaving = true
  }
  return anim
}

/** Forgets what has finished fading out. */
export function settle(anim, now, ms = TWEEN_MS) {
  for (const [key, e] of anim) if (e.leaving && now - e.start >= ms) anim.delete(key)
  return anim
}

/** Keeps each team's count of who is out, and when it last changed, for the badge's bump. */
export function noteBadges(bumps, layout, now) {
  for (const room of layout.rooms) {
    if (room.part !== 1) continue
    const count = room.badge?.away.length ?? 0
    const prev = bumps.get(room.id)
    if (!prev) bumps.set(room.id, { count, at: -Infinity })
    else if (prev.count !== count) bumps.set(room.id, { count, at: now })
  }
  return bumps
}

/** How big the badge's number is drawn: a quick swell and back when its count just changed. */
export function bumpScale(entry, now, ms = TWEEN_MS) {
  const k = entry ? (now - entry.at) / ms : 1
  return k >= 0 && k < 1 ? 1 + 0.4 * Math.sin(Math.PI * k) : 1
}

// ---- Christmas ---------------------------------------------------------------------------------

/** A seat that gets a present on its desk at Christmas: about one in three, the same ones each time. */
export function hasPresent(key) {
  let h = 2166136261
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619)
  h ^= h >>> 15
  return (h >>> 0) % 3 === 0
}

/**
 * What Christmas puts up in Compact, when its decorations are on: fairy lights along each row's top
 * edge, a little snow on the floor above it, and presents on some desks. Nothing when they are off.
 */
export function compactDecor(layout, on) {
  if (!on) return { lights: new Set(), presents: new Set() }
  return {
    lights: new Set(layout.rooms.map((r) => r.id)),
    presents: new Set(layout.seats.filter((s) => s.inRow && hasPresent(s.key)).map((s) => s.key))
  }
}

/** A present, 5 x 4, on a desk's corner. */
function present(p, x, y) {
  p(x, y + 1, 5, 3, XMAS.santaRed)
  p(x + 2, y + 1, 1, 3, XMAS.starGold)
  p(x, y + 2, 5, 1, XMAS.starGold)
  p(x + 1, y, 1, 1, XMAS.starGold)
  p(x + 3, y, 1, 1, XMAS.starGold)
}

// ---- subagents -------------------------------------------------------------------------------

/**
 * How a subagent critter shows its state: 'working' bobs and sparks, looking down at its work;
 * 'monitoring' rests, blinks slowly and fills a little progress bar; 'waiting' and 'blocked' stand
 * still under a ? or !; 'resting' (done or idle) stands still with its eyes shut.
 */
export function subagentPose(state) {
  if (state === 'working' || state === 'monitoring' || state === 'waiting' || state === 'blocked') return state
  return 'resting'
}

const FACE = '#f4efe6'
const shade = (hex, k) => {
  const n = parseInt(hex.slice(1), 16)
  const f = (v) => Math.max(0, Math.min(255, Math.round(v * k)))
  return `#${[f(n >> 16), f((n >> 8) & 255), f(n & 255)].map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

/**
 * A subagent: a little cube critter of our own, 8 x 11 from its top left. A rounded block in its
 * role's colour with a sprout of an antenna, a pale face plate like a tiny screen with two dot eyes
 * on it, and two square feet. Only ever moves up and down. At Christmas it wears a Santa hat
 * instead of its antenna.
 */
function critter(p, spec, t, festiveOn) {
  const body = roleColor(spec.role)
  const dark = shade(body, 0.7)
  const light = shade(body, 1.25)
  const pose = subagentPose(spec.state)
  const dy = pose === 'working' && t % 2 ? -1 : 0
  const b = (x, y, w, h, c) => p(x, y + dy, w, h, c)
  // feet stay on the floor while the body bobs
  p(1, 9, 2, 2, dark)
  p(5, 9, 2, 2, dark)
  if (festiveOn) {
    b(3, -1, 2, 1, XMAS.santaRed)
    b(2, 0, 4, 1, XMAS.santaRed)
    b(1, 1, 6, 1, C.white)
    b(5, -2, 1, 1, C.white)
  } else {
    b(3, 0, 2, 1, pose === 'working' && (t >> 1) % 2 ? C.amber : light)
    b(3, 1, 1, 1, dark)
  }
  b(1, 2, 6, 7, body)
  b(0, 3, 8, 5, body)
  b(1, 8, 6, 1, dark)
  // the face plate
  b(1, 4, 6, 3, FACE)
  b(1, 3, 6, 1, light)
  const ink = C.ink
  if (pose === 'resting' || (pose === 'monitoring' && t % 16 < 2)) {
    b(2, 5, 1, 1, ink)
    b(5, 5, 1, 1, ink)
  } else if (pose === 'working') {
    b(2, 5, 1, 2, ink)
    b(5, 5, 1, 2, ink)
    // a spark off its work
    if ((t >> 1) % 3 === 0) p(7, 1, 1, 1, C.white)
    else if ((t >> 1) % 3 === 1) p(0, 0, 1, 1, C.white)
  } else {
    b(2, 4, 1, 2, ink)
    b(5, 4, 1, 2, ink)
  }
  if (pose === 'monitoring') {
    b(2, 7, 4, 1, dark)
    b(2, 7, (t >> 1) % 5, 1, C.green)
  }
  if (pose === 'working') b(2, 7, 4, 1, (t >> 1) % 2 ? light : dark)
  if (pose === 'waiting') glyph(p, '?', 2, -6, C.amber)
  if (pose === 'blocked') glyph(p, '!', 2, -6, C.red)
}

// ---- drawing ---------------------------------------------------------------------------------

/** A row's rug: the area rug of Brick's rooms, rounded corners and a darker rim. */
function rug(p, { x, y, w, h }, carpet) {
  p(x + 2, y, w - 4, h, carpet)
  p(x, y + 2, w, h - 4, carpet)
  p(x + 1, y + 1, w - 2, h - 2, carpet)
  p(x + 3, y + 2, w - 6, 1, 'rgba(255,255,255,0.10)')
  p(x + 2, y + h - 1, w - 4, 1, 'rgba(0,0,0,0.18)')
  p(x + w - 1, y + 2, 1, h - 4, 'rgba(0,0,0,0.12)')
}

/** A mug, 5 x 5: the badge's sign for who is out, having a coffee. */
function mug(p, x, y) {
  p(x, y + 1, 4, 4, C.white)
  p(x + 4, y + 2, 1, 2, C.white)
  p(x + 1, y + 2, 2, 1, '#8a5a3a')
  p(x + 1, y, 1, 1, C.steam)
  p(x + 3, y - 1, 1, 1, C.steam)
}

/**
 * Draws the list. `world`: tick; now and ms for the tweens in anim (from retarget; the layout as it
 * stands when none is given); awake(seat) for one that just finished and sits up; carpet(room);
 * station(head) to draw a bot at its desk; nameplate(seat); drawText as in the panel; selected;
 * bumps (from noteBadges); festive, whether Christmas decorations are on.
 */
export function drawCompact(ctx, layout, world) {
  const p = painter(ctx)
  const t = world.tick
  const now = world.now ?? 0
  const ms = world.ms ?? TWEEN_MS
  const anim = world.anim ?? retarget(new Map(), compactTargets(layout), now, { instant: true })
  const { w, h } = layout.building
  const s = layout.scale
  const decor = compactDecor(layout, world.festive)
  const alpha = (a) => (ctx.globalAlpha = Math.max(0, Math.min(1, a)))
  const rooms = []
  const seats = []
  const specs = []
  for (const e of anim.values()) {
    const at = sampleTween(e, now, ms)
    const it = { item: e.item, at, dx: at.x - e.item.x, dy: at.y - e.item.y }
    if (e.item.team !== undefined) rooms.push(it)
    else if (e.item.spec) specs.push(it)
    else seats.push(it)
  }
  p(0, 0, w, h, PLANK)
  for (let ly = 3; ly < h; ly += 4) p(0, ly, w, 1, SEAM)
  for (const { item: room, at } of rooms) {
    alpha(at.a)
    const box = { x: room.x, y: Math.round(at.y), w: room.w, h: Math.round(at.h) }
    rug(p, box, world.carpet(room))
    if (decor.lights.has(room.id)) {
      // snow on the floor above the row, lights along its top edge
      for (let k = 0; box.x + 4 + k * 11 < box.x + box.w - 4; k++) p(box.x + 4 + k * 11 + ((k * 5) % 3), box.y - 2 + (k % 2), 1, 1, C.white)
      holidayLights(painter(ctx, box.x + 2, box.y - 1), box.w - 4, t)
    }
    if (room.head) world.station({ ...room.head, y: room.head.y + Math.round(at.y - room.y) })
  }
  // people first, then the desk over their laps, then monitors and hands, as in Brick
  const at = (it) => [Math.round(it.item.x + it.dx), Math.round(it.item.y + it.dy)]
  for (const it of seats) {
    alpha(it.at.a)
    const [x, y] = at(it)
    person(painter(ctx, x, y), it.item.staff, t, false, world.awake(it.item))
  }
  for (const it of seats) {
    alpha(it.at.a)
    const [x, y] = at(it)
    desk(painter(ctx, x - 2, y), DESK_W)
  }
  for (const it of seats) {
    alpha(it.at.a)
    const [x, y] = at(it)
    workstation(painter(ctx, x, y), it.item.staff, t, false, Boolean(it.item.desk.environment), world.awake(it.item))
    if (decor.presents.has(it.item.key)) present(p, x + 15, y + 9)
  }
  // each family: a stem down from under the nameplate, a bar across, a tick down to each subagent
  for (const it of seats) {
    const f = it.item.family
    const kids = specs.filter((sp) => sp.item.seat === it.item)
    if (!f || !kids.length) continue
    alpha(it.at.a)
    const [x, y] = at(it)
    const fy = f.y + (y - it.item.y)
    const mid = x + SEAT_W / 2 - 1
    const xs = kids.map((k) => Math.round(k.item.x + k.dx))
    // never narrower than the desk's middle third, so one subagent's link reads as a bracket, not a !
    const left = Math.min(mid - 3, Math.min(...xs) + 1)
    const right = Math.max(mid + 5, Math.max(...xs) + 7)
    p(mid, fy, 2, 2, f.color)
    p(left, fy + 2, right - left, 1, f.color)
    // no tick over one with a ? or ! there: the mark hangs from the bar instead
    kids.forEach((k, i) => {
      const pose = subagentPose(k.item.spec.state)
      if (pose === 'waiting' || pose === 'blocked') return
      alpha(Math.min(it.at.a, k.at.a))
      p(xs[i] + 3, fy + 3, 2, 2, f.color)
    })
  }
  for (const it of specs) {
    alpha(it.at.a)
    const [x, y] = at(it)
    critter(painter(ctx, x, y), it.item.spec, t, world.festive)
  }
  for (const { item: room, at: ra } of rooms) {
    alpha(ra.a)
    const y = Math.round(ra.y)
    const b = room.badge
    const plaqueW = room.w - PAD * 2 - (b ? b.w + 3 : 0)
    const textW = Math.min(plaqueW, Math.ceil((room.name.length * 7 + 8) / s))
    p(room.x + PAD, y + 2, textW, 7, PLAQUE)
    world.drawText(room.name, (room.x + PAD + 2) * s, (y + 5.5) * s, (plaqueW - 4) * s, C.white, { weight: 700, size: 11 })
    if (b) {
      const by = b.y + (y - room.y)
      p(b.x, by, b.w, b.h, PLAQUE)
      mug(p, b.x + 2, by + 1)
      const k = bumpScale(world.bumps?.get(room.id), now, ms)
      world.drawText(String(b.away.length), (b.x + 8 + (b.w - 9) / 2) * s, (by + 3.5) * s, (b.w - 8) * s + 8, C.white, { align: 'center', size: Math.round(11 * k), weight: 700 })
    }
  }
  const lh = layout.lineH
  for (const it of seats) {
    alpha(it.at.a)
    const [x, y] = at(it)
    const seat = it.item
    const f = seat.family
    if (f?.more) world.drawText(`+${f.more}`, (f.x + (x - seat.x) + f.w - PLUS_W + 1) * s, (f.y + (y - seat.y) + 15) * s, PLUS_W * s, PLAQUE, { size: 9, weight: 700 })
    const color = seat.key === world.selected ? '#2a1f6b' : PLAQUE
    world.drawText(world.nameplate(seat), (seat.slot.x + (x - seat.x) + seat.slot.w / 2) * s, (y + SEAT_H + (lh - SEAT_H) / 2) * s, seat.slot.w * s, color, { align: 'center', size: LABEL_PX })
  }
  ctx.globalAlpha = 1
}
