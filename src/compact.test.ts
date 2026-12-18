// Compact's rows: who is at work in the row and who is out on the badge, how a row wraps, and that
// nothing on a row overlaps.
import { assert, test } from 'orca/testing'
import { atWork, badgeWidth, bumpScale, compactDecor, compactTargets, hasPresent, noteBadges, retarget, sampleTween, settle, compactAt, compactGroups, compactSeatBox, compactSpecBox, familyWidth, layoutCompact, packLines, SUB_PITCH, seatWidth, subagentPose } from './compact.js'

type Staff = { id: string; state: string; label?: string; specialists: unknown[] }
type Desk = { id: string; name: string; label: string; parentId: string | null; staff: Staff[] }

const AT_WORK = new Set(['working', 'waiting', 'blocked'])
const helpers = {
  families: (desks: Desk[]) => desks.map((d) => [d]),
  familySeats: (family: Desk[]) => family.flatMap((desk) => desk.staff.map((staff) => ({ desk, staff }))),
  activeSpecialists: (staff: Staff) => staff.specialists,
  inRow: (seat: { staff: Staff }) => AT_WORK.has(seat.staff.state),
  label: (seat: { desk: Desk }) => seat.desk.label
}

const desk = (repo: string, n: number, state = 'working', specialists = 0): Desk => ({
  id: `${repo}-${n}`,
  name: `${repo}-${n}`,
  label: `${repo}-${n}`,
  parentId: null,
  staff: state === 'asleep' ? [] : [{ id: `${repo}-agent-${n}`, state, specialists: Array.from({ length: specialists }, (_, i) => ({ id: `sp${i}` })) }]
})
const office = (floors: Record<string, Desk[]>, ownRoom: string | null = null) => ({
  at: 0,
  error: null,
  floors: Object.entries(floors).map(([repo, desks]) => (repo === ownRoom ? { repo, desks, ownRoom: true } : { repo, desks }))
})

test('waiting, blocked and watching agents stay in the row; done and idle ones are out', () => {
  const states = ['working', 'waiting', 'blocked', 'done', 'idle', 'monitoring']
  const [group] = compactGroups(office({ app: states.map((s, i) => desk('app', i, s)) }), [], {
    ...helpers,
    inRow: (seat: { staff: Staff }) => atWork(seat.staff.state)
  })
  assert.deepEqual(
    group.seats.map((s: any) => s.staff.state),
    ['working', 'waiting', 'blocked', 'monitoring']
  )
  assert.deepEqual(
    group.away.map((s: any) => s.staff.state),
    ['done', 'idle']
  )
  // one that just finished stays at its desk while Stay at desk when done lasts
  assert.equal(atWork('done', true), true)
  assert.equal(atWork('done', false), false)
  assert.equal(atWork('monitoring', false), true)
})

test('a sleeping desk is neither in the row nor out, and a team of sleeping desks has no row', () => {
  const groups = compactGroups(office({ app: [desk('app', 1), desk('app', 2, 'asleep')], quiet: [desk('quiet', 1, 'asleep')] }), [], helpers)
  assert.deepEqual(
    groups.map((g: any) => [g.name, g.seats.length, g.away.length]),
    [['app', 1, 0]]
  )
})

test('rows: bots first, then a room of its own, then projects by name', () => {
  const bot = { id: 'b1', name: 'Triage', desks: [desk('site', 9)] }
  const groups = compactGroups(office({ zeta: [desk('zeta', 1)], alpha: [desk('alpha', 1)], '[Bots]': [desk('bots', 1)] }, '[Bots]'), [bot], helpers)
  assert.deepEqual(
    groups.map((g: any) => g.name),
    ['Triage', '[Bots]', 'alpha', 'zeta']
  )
  // a bot with no desk awake still has its row, for itself
  const lone = compactGroups(office({}), [{ id: 'b2', name: 'Lone', desks: [] }], helpers)
  assert.equal(lone.length, 1)
})

test('lines wrap when the next one would not fit, and the first line is shorter for a bot', () => {
  assert.deepEqual(packLines([10, 10, 10, 10], 25, 40, 2), [[0, 1], [2, 3]])
  assert.deepEqual(packLines([10, 10, 10, 10, 10], 21, 40, 2), [[0], [1, 2, 3], [4]])
  // an agent wider than the line still gets one, alone
  assert.deepEqual(packLines([50, 10], 30, 30, 2), [[0], [1]])
  assert.deepEqual(packLines([], 30, 30, 2), [])
  // too wide for the first line (beside a bot) but not for the next: the first stays empty
  assert.deepEqual(packLines([35, 3], 30, 40, 2), [[], [0, 1]])
})

test('an agent takes its desk, its nameplate or its subagents, whichever is widest', () => {
  assert.equal(seatWidth(0, 'ab', 2), 24)
  assert.equal(seatWidth(2, 'ab', 2), 24)
  assert.ok(seatWidth(0, 'TYC-10658', 2) > 24)
  // four subagents are wider than a desk: the slot widens for them
  assert.equal(seatWidth(4, 'ab', 2), familyWidth(4))
  assert.ok(familyWidth(4) > 24)
  // half a subagent (8 wide) between neighbours
  assert.equal(SUB_PITCH, 12)
  assert.equal(familyWidth(1), 8)
  assert.equal(familyWidth(2), 8 + 4 + 8)
  // the widest family, four and a +N, still fits the first row of the narrowest panel (180px at 2x)
  assert.ok(familyWidth(9) <= 90 - 6 - 6)
  // past four, a +N instead of more of them
  assert.ok(familyWidth(9) === familyWidth(5) && familyWidth(5) > familyWidth(4))
  // a nameplate is cut short, so a long one does not widen the seat without end
  assert.equal(seatWidth(0, 'x'.repeat(40), 2), seatWidth(0, 'x'.repeat(12), 2))
})

test('subagents stand on a line under their agent, centred under its desk, never under a neighbour', () => {
  const floors = { app: [desk('app', 1, 'working', 1), desk('app', 2), desk('app', 3, 'working', 2), desk('app', 4, 'working', 5)] }
  const layout = layoutCompact(office(floors), 900, 2, helpers)
  const [room] = layout.rooms
  // one line of agents and one of subagents under it
  assert.equal(room.h, 10 + layout.lineH + 24 + 1)
  assert.equal(layout.specs.length, 1 + 2 + 4)
  for (const seat of layout.seats) {
    const kids = layout.specs.filter((sp: any) => sp.seat === seat)
    if (!kids.length) {
      assert.equal(seat.family, null)
      continue
    }
    const deskMid = seat.x - 2 + 12
    const familyMid = seat.family.x + seat.family.w / 2
    assert.ok(Math.abs(deskMid - familyMid) <= 1.5, `${seat.key}'s subagents are off centre`)
    for (const sp of kids) {
      const [x, y, w] = compactSpecBox(sp)
      assert.ok(x >= seat.slot.x - 1 && x + w <= seat.slot.x + seat.slot.w + 1, `${sp.key} stands under a neighbour`)
      assert.ok(y >= seat.y + layout.lineH, `${sp.key} is not below the line of agents`)
    }
  }
  assert.equal(layout.seats.find((s: any) => s.key === 'app-4|app-agent-4').family.more, 1)
})

test('no line of subagents when nobody in the row has one', () => {
  const layout = layoutCompact(office({ app: [desk('app', 1), desk('app', 2)] }), 900, 2, helpers)
  assert.equal(layout.rooms[0].h, 10 + layout.lineH + 1)
  assert.equal(layout.specs.length, 0)
})

test('a team too wide for one row goes on in more rows, in order, each with its own subagents line', () => {
  const floors = { app: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => desk('app', n, n === 6 ? 'done' : 'working', n % 2)) }
  const layout = layoutCompact(office(floors), 360, 2, helpers)
  const rooms = layout.rooms.filter((r: any) => r.team === 'app')
  assert.ok(rooms.length >= 2)
  assert.deepEqual(
    rooms.map((r: any) => r.name),
    rooms.map((_: any, i: number) => (i === 0 ? 'app' : `app ·${i + 1}`))
  )
  // one line of agents per row, and in the order they came
  for (const room of rooms) assert.equal(new Set(layout.seats.filter((s: any) => s.room === room && s.inRow).map((s: any) => s.y)).size, 1)
  const order = layout.seats.filter((s: any) => s.inRow).map((s: any) => s.key)
  assert.deepEqual(order, [1, 2, 3, 4, 5, 7, 8].map((n) => `app-${n}|app-agent-${n}`))
  // each row: a subagents line only when one of its agents has subagents, under its own agents
  for (const room of rooms) {
    const kids = layout.specs.filter((sp: any) => sp.seat.room === room)
    assert.equal(room.h, 10 + layout.lineH + (kids.length ? 24 : 0) + 1)
    for (const sp of kids) assert.ok(sp.y > room.y + 10 + layout.lineH && sp.y < room.y + room.h)
  }
  // one badge, on the first row, counting the whole team
  assert.equal(rooms[0].badge.away.length, 1)
  for (const room of rooms.slice(1)) assert.equal(room.badge, null)
  // still one team
  assert.equal(layout.teamCount, 1)
})

test('a row never holds more than one line of agents and one of subagents', () => {
  for (const width of [180, 360, 600, 900]) {
    const floors = { big: Array.from({ length: 20 }, (_, n) => desk('big', n, 'working', n % 6)) }
    const layout = layoutCompact(office(floors), width, 2, helpers, [{ id: 'b', name: 'Bot', desks: [desk('bd', 1, 'working', 5), desk('bd', 2)] }])
    for (const room of layout.rooms) {
      const ys = new Set(layout.seats.filter((s: any) => s.room === room && s.inRow).map((s: any) => s.y))
      assert.ok(ys.size <= 1, `${room.name} at ${width}px has ${ys.size} lines of agents`)
      assert.ok(room.h <= 10 + layout.lineH + 24 + 1)
    }
  }
})

const overlap = ([ax, ay, aw, ah]: number[], [bx, by, bw, bh]: number[]) => ax < bx + bw && bx < ax + aw && ay < by + bh && by < ay + ah

for (const width of [360, 900]) {
  test(`at ${width}px nothing on a row overlaps, and everything stays inside its row`, () => {
    const floors = {
      app: [1, 2, 3, 4, 5, 6, 7].map((n) => desk('app', n, n === 3 ? 'waiting' : 'working', n === 2 ? 4 : 0)),
      site: [desk('site', 1), desk('site', 2, 'done')],
      idle: [desk('idle', 1, 'done')]
    }
    const layout = layoutCompact(office(floors), width, 2, helpers, [{ id: 'b', name: 'Bot', desks: [desk('x', 1)] }])
    assert.equal(new Set(layout.rooms.map((r: any) => r.team)).size, 4)
    for (let i = 1; i < layout.rooms.length; i++) {
      const [a, b] = [layout.rooms[i - 1], layout.rooms[i]]
      assert.ok(a.y + a.h <= b.y, `${a.name} runs into ${b.name}`)
    }
    for (const room of layout.rooms) {
      const inside = (box: number[]) => box[0] >= room.x && box[0] + box[2] <= room.x + room.w && box[1] >= room.y && box[1] + box[3] <= room.y + room.h
      const d = room.badge ?? { x: -99, y: -99, w: 0, h: 0 }
      if (room.badge) assert.ok(inside([d.x, d.y, d.w, d.h]), `${room.name}'s badge sticks out`)
      const boxes = layout.seats.filter((s: any) => s.room === room && s.inRow).map((s: any) => compactSeatBox(layout, s))
      for (const box of boxes) {
        assert.ok(inside(box), `a seat sticks out of ${room.name}`)
        assert.ok(!overlap(box, [d.x, d.y, d.w, d.h]), `a seat covers ${room.name}'s badge`)
      }
      for (const sp of layout.specs.filter((sp: any) => sp.seat.room === room)) boxes.push(compactSpecBox(sp))
      for (const box of boxes) assert.ok(inside(box), `something sticks out of ${room.name}`)
      for (let i = 0; i < boxes.length; i++) for (let j = i + 1; j < boxes.length; j++) assert.ok(!overlap(boxes[i], boxes[j]), `two people overlap in ${room.name}`)
      if (room.head) for (const box of boxes) assert.ok(!overlap(box, [room.head.x - 2, room.head.y, 24, 22]), 'a seat covers the bot')
    }
    // the narrow panel splits the big team into more rows; the wide one keeps it in one
    const apps = layout.rooms.filter((r: any) => r.team === 'app').length
    if (width === 360) assert.ok(apps > 1)
    else assert.equal(apps, 1)
  })
}

test('the badge counts who is out, a click finds the badge, a seat or the bot', () => {
  const layout = layoutCompact(office({ app: [desk('app', 1), desk('app', 2, 'done'), desk('app', 3, 'idle')] }), 600, 2, helpers, [
    { id: 'b', name: 'Bot', desks: [] }
  ])
  const app = layout.rooms.find((r: any) => r.name === 'app')
  assert.equal(app.badge.away.length, 2)
  // nobody out: no badge
  assert.equal(layout.rooms.find((r: any) => r.name === 'Bot').badge, null)
  const d = app.badge
  assert.equal(compactAt(layout, d.x + 2, d.y + 2).out, app)
  // the badge sits in the name's strip, at the right end, above the agents
  assert.ok(d.y + d.h <= app.y + 10 && d.x + d.w <= app.x + app.w)
  for (const s of layout.seats.filter((s: any) => s.inRow)) assert.ok(s.y >= d.y + d.h)
  // and it is narrower than the door was (14 wide plus 4 beside it)
  assert.ok(d.w < 18)
  const seat = layout.seats.find((s: any) => s.inRow && s.room === app)
  assert.equal(compactAt(layout, seat.x + 4, seat.y + 8).seat.key, seat.key)
  const bot = layout.rooms.find((r: any) => r.head).head
  assert.equal(compactAt(layout, bot.x + 4, bot.y + 8).bot.id, 'b')
  // the staff count keeps everyone, at work or out
  assert.equal(layout.seats.length, 3)
})

test('a subagent at work bobs, one watching blinks, one that needs you stands still with its mark, a finished one rests', () => {
  assert.equal(subagentPose('working'), 'working')
  assert.equal(subagentPose('monitoring'), 'monitoring')
  assert.equal(subagentPose('waiting'), 'waiting')
  assert.equal(subagentPose('blocked'), 'blocked')
  assert.equal(subagentPose('done'), 'resting')
  assert.equal(subagentPose('idle'), 'resting')
})

test('neighbouring subagents stand half a subagent apart, inside their own slot', () => {
  const layout = layoutCompact(office({ app: [desk('app', 1, 'working', 3), desk('app', 2, 'working', 2)] }), 900, 2, helpers)
  for (const seat of layout.seats) {
    const xs = layout.specs.filter((sp: any) => sp.seat === seat).map((sp: any) => sp.x)
    for (let i = 1; i < xs.length; i++) assert.equal(xs[i] - xs[i - 1], 12)
    assert.ok(seat.slot.w >= seat.family.w)
  }
})

test('the first office is drawn in place; later, a newcomer fades in and one that left fades out where it was', () => {
  const anim = new Map()
  const at = (x: number) => new Map([[`seat:a`, { x, y: 10, h: 0, item: { x, y: 10 } }]])
  retarget(anim, at(5), 0, { instant: true, ms: 100 })
  assert.equal(sampleTween(anim.get('seat:a'), 0, 100).a, 1)
  // b comes in: it starts invisible at its place and is fully there after the tween
  const both = new Map([...at(5), ['seat:b', { x: 40, y: 10, h: 0, item: { x: 40, y: 10 } }]])
  retarget(anim, both, 1000, { ms: 100 })
  const b0 = sampleTween(anim.get('seat:b'), 1000, 100)
  assert.equal(b0.a, 0)
  assert.equal(b0.x, 40)
  assert.equal(sampleTween(anim.get('seat:b'), 1100, 100).a, 1)
  // a leaves: it fades where it was, and is forgotten once faded
  retarget(anim, new Map([['seat:b', { x: 40, y: 10, h: 0, item: { x: 40, y: 10 } }]]), 2000, { ms: 100 })
  const gone = sampleTween(anim.get('seat:a'), 2050, 100)
  assert.equal(gone.x, 5)
  assert.ok(gone.a > 0 && gone.a < 1)
  settle(anim, 2050, 100)
  assert.ok(anim.has('seat:a'))
  settle(anim, 2100, 100)
  assert.ok(!anim.has('seat:a'))
})

test('a neighbour slides to its new place, and a layout mid-slide starts from where it is', () => {
  const anim = new Map()
  const to = (x: number) => new Map([['seat:n', { x, y: 0, h: 0, item: { x, y: 0 } }]])
  retarget(anim, to(100), 0, { instant: true, ms: 100 })
  retarget(anim, to(50), 1000, { ms: 100 })
  const mid = sampleTween(anim.get('seat:n'), 1050, 100)
  assert.ok(mid.x < 100 && mid.x > 50)
  assert.equal(mid.a, 1)
  // retargeted mid-slide: no jump back, it carries on from where it was
  retarget(anim, to(80), 1050, { ms: 100 })
  assert.equal(sampleTween(anim.get('seat:n'), 1050, 100).x, mid.x)
  assert.equal(sampleTween(anim.get('seat:n'), 1150, 100).x, 80)
  // the same place again does not restart the slide
  const start = anim.get('seat:n').start
  retarget(anim, to(80), 1100, { ms: 100 })
  assert.equal(anim.get('seat:n').start, start)
  // one that left and comes back fades in again from where it is
  retarget(anim, new Map(), 2000, { ms: 100 })
  retarget(anim, to(80), 2050, { ms: 100 })
  const back = anim.get('seat:n')
  assert.equal(back.leaving, false)
  assert.equal(sampleTween(back, 2150, 100).a, 1)
})

test('subagents and their parent are keyed apart and move together; rooms tween their height', () => {
  const floors = { app: [desk('app', 1, 'working', 2), desk('app', 2)] }
  const before = layoutCompact(office(floors), 900, 2, helpers)
  const after = layoutCompact(office({ app: [desk('app', 0), ...floors.app] }), 900, 2, helpers)
  const t0 = compactTargets(before)
  const t1 = compactTargets(after)
  assert.ok(t0.has('seat:app-1|app-agent-1') && t0.has('spec:app-1|app-agent-1|sp0') && t0.has('room:team:app'))
  // a newcomer on the left pushes the family right by the same amount, parent and subagents alike
  const shift = (k: string) => t1.get(k).x - t0.get(k).x
  assert.ok(shift('seat:app-1|app-agent-1') > 0)
  assert.equal(shift('spec:app-1|app-agent-1|sp0'), shift('seat:app-1|app-agent-1'))
  assert.equal(t0.get('room:team:app').h, before.rooms[0].h)
})

test('the badge swells when its count changes, not when the panel opens', () => {
  const bumps = new Map()
  const layoutWith = (out: number) => layoutCompact(office({ app: [desk('app', 1), ...Array.from({ length: out }, (_, i) => desk('app', 10 + i, 'done'))] }), 600, 2, helpers)
  noteBadges(bumps, layoutWith(1), 0)
  assert.equal(bumpScale(bumps.get('team:app'), 0), 1)
  noteBadges(bumps, layoutWith(2), 1000)
  assert.ok(bumpScale(bumps.get('team:app'), 1000 + 150) > 1.2)
  assert.equal(bumpScale(bumps.get('team:app'), 1000 + 1000), 1)
  // a wider number, a wider badge
  assert.ok(badgeWidth(12, 2) > badgeWidth(2, 2))
})

test('Christmas in Compact: lights on every row and presents on some desks, only when its decorations are on', () => {
  const layout = layoutCompact(office({ app: Array.from({ length: 9 }, (_, n) => desk('app', n)), web: [desk('web', 1)] }), 900, 2, helpers)
  const off = compactDecor(layout, false)
  assert.equal(off.lights.size + off.presents.size, 0)
  const on = compactDecor(layout, true)
  assert.equal(on.lights.size, layout.rooms.length)
  assert.ok(on.presents.size > 0 && on.presents.size < 10)
  // the same desks each time
  assert.equal(hasPresent('app-1|app-agent-1'), hasPresent('app-1|app-agent-1'))
})
