// Converts raw OpenStreetMap data into the engine-neutral map files used by the game.
//   data/osm-<area>.json  ->  public/maps/<area>.json
// Usage: node tools/build-map.mjs [area]     Without a name, all areas are built.
// Units: metres. x = east, z = south, origin = centre of the area.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const areas = JSON.parse(fs.readFileSync(path.join(root, 'areas.json'), 'utf8'))
const wanted = process.argv.slice(2).filter((a) => !a.startsWith('-'))
for (const id of wanted) if (!Object.hasOwn(areas, id)) { console.error(`Unknown area "${id}". Known: ${Object.keys(areas).join(', ')}`); process.exit(1) }

function build(id) {
const BBOX = areas[id].bbox, modern = areas[id].style === 'modern'
const lat0 = (BBOX.s + BBOX.n) / 2
const lon0 = (BBOX.w + BBOX.e) / 2
const MX = 111320 * Math.cos((lat0 * Math.PI) / 180)
const MZ = 111320
const r2 = (v) => Math.round(v * 100) / 100
const toXZ = (g) => [r2((g.lon - lon0) * MX), r2((lat0 - g.lat) * MZ)]
const num = (s) => { const v = parseFloat(s); return Number.isFinite(v) ? v : undefined }

const raw = JSON.parse(fs.readFileSync(path.join(root, 'data', `osm-${id}.json`), 'utf8'))
const map = {
  attribution: '© OpenStreetMap contributors (ODbL)',
  origin: { lat: lat0, lon: lon0 },
  size: [r2((BBOX.e - BBOX.w) * MX), r2((BBOX.n - BBOX.s) * MZ)],
  buildings: [], roads: [], rails: [], railways: [], parking: [], greens: [], water: [], trees: [], lamps: [],
}

const same = (a, b) => a[0] === b[0] && a[1] === b[1]
const area = (p) => { let a = 0; for (let i = 0; i < p.length; i++) { const q = p[(i + 1) % p.length]; a += p[i][0] * q[1] - q[0] * p[i][1] } return a / 2 }
const inside = ([x, z], p) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const a = p[i], b = p[j]; if (a[1] > z !== b[1] > z && x < ((b[0] - a[0]) * (z - a[1])) / (b[1] - a[1]) + a[0]) c = !c } return c }
const centre = (p) => [p.reduce((s, q) => s + q[0], 0) / p.length, p.reduce((s, q) => s + q[1], 0) / p.length]

// Closed ring without the repeated end point, always the same winding direction.
function ring(pts) {
  const p = pts.filter((q, i) => i === 0 || !same(q, pts[i - 1]))
  if (p.length > 1 && same(p[0], p[p.length - 1])) p.pop()
  if (p.length < 3) return null
  if (area(p) < 0) p.reverse()
  return p
}

// Join the member ways of a multipolygon into closed rings.
function joinRings(ways) {
  const left = ways.map((w) => w.slice())
  const out = []
  while (left.length) {
    let cur = left.pop()
    while (!same(cur[0], cur[cur.length - 1])) {
      const end = cur[cur.length - 1]
      const i = left.findIndex((w) => same(w[0], end) || same(w[w.length - 1], end))
      if (i < 0) break
      let w = left.splice(i, 1)[0]
      if (!same(w[0], end)) w = w.reverse()
      cur = cur.concat(w.slice(1))
    }
    const r = ring(cur)
    if (r) out.push(r)
  }
  return out
}

function shapes(e) {
  if (e.type === 'way') { const r = ring((e.geometry || []).map(toXZ)); return r ? [{ outer: r, holes: [] }] : [] }
  const pick = (role) => joinRings((e.members || []).filter((m) => m.type === 'way' && m.geometry && (m.role || 'outer') === role).map((m) => m.geometry.map(toXZ)))
  const holes = pick('inner')
  return pick('outer').map((outer) => ({ outer, holes: holes.filter((h) => inside(h[0], outer)) }))
}

const WIDTH = { trunk: 12, trunk_link: 6, unclassified: 6.5, primary: 11, secondary: 9, tertiary: 8, primary_link: 6, secondary_link: 6, residential: 6, living_street: 6, pedestrian: 6, service: 4, footway: 2.4, path: 1.6, cycleway: 2.2, steps: 2.4, track: 2.5 }
const ASPHALT = new Set(['trunk', 'trunk_link', 'unclassified', 'primary', 'secondary', 'tertiary', 'primary_link', 'secondary_link', 'residential', 'service', 'cycleway'])
const parts = [], outlines = []

for (const e of raw.elements) {
  const t = e.tags || {}
  if (e.type === 'node') {
    if (t.natural === 'tree') map.trees.push(toXZ(e))
    if (t.highway === 'street_lamp') map.lamps.push(toXZ(e))
    continue
  }
  if (t.building || t['building:part']) {
    if (t.location === 'underground' || num(t.layer) < 0) continue
    for (const s of shapes(e)) {
      const b = {
        id: e.id, p: s.outer, holes: s.holes, name: t.name, kind: t.building || 'part',
        height: num(t.height), levels: num(t['building:levels']),
        min: num(t.min_height) ?? (num(t['building:min_level']) || 0) * 3.3,
        roof: t['roof:shape'], roofHeight: num(t['roof:height']) ?? (num(t['roof:levels']) ? num(t['roof:levels']) * 2.8 : undefined),
        across: t['roof:orientation'] === 'across' || undefined,
        colour: t['building:colour'], material: t['building:material'], roofColour: t['roof:colour'],
      }
      ;(t['building:part'] ? parts : outlines).push(b)
    }
    continue
  }
  if (t.highway) {
    const layer = num(t.layer) || 0
    if (['proposed', 'construction', 'corridor', 'platform'].includes(t.highway) || layer < 0 || (t.tunnel && t.tunnel !== 'building_passage')) continue
    const p = e.geometry.map(toXZ)
    map.roads.push({
      p, kind: t.highway, w: num(t.width) ?? WIDTH[t.highway] ?? 3,
      s: /asphalt|concrete$/.test(t.surface || '') || (!t.surface && ASPHALT.has(t.highway)) || (modern && !/sett|cobble|paving/.test(t.surface || '')) ? 'asphalt' : 'cobble',
      area: t.area === 'yes' || undefined, bridge: (t.bridge && t.bridge !== 'no') || undefined,
      passage: t.tunnel === 'building_passage' || undefined,
    })
    continue
  }
  if (t.railway === 'rail') { map.railways.push(e.geometry.map(toXZ)); continue }
  if (t.amenity === 'parking') { if (t.parking !== 'underground') for (const s of shapes(e)) map.parking.push(s.outer); continue }
  if (t.railway === 'tram') { map.rails.push(e.geometry.map(toXZ)); continue }
  if (t.natural === 'water') { for (const s of shapes(e)) if (Math.abs(area(s.outer)) > 20000) map.water.push(s.outer); continue }
  if (['grass', 'flowerbed'].includes(t.landuse) || ['park', 'garden'].includes(t.leisure) || t.natural === 'scrub') for (const s of shapes(e)) map.greens.push(s.outer)
}

// Where detailed parts describe a building, use them in place of its plain outline.
for (const o of outlines) {
  const own = parts.filter((p) => inside(centre(p.p), o.p))
  const covered = own.filter((p) => p.min < 1).reduce((s, p) => s + area(p.p), 0)
  if (covered < area(o.p) * 0.6) map.buildings.push(o)
  for (const p of own) { p.owner = o.id; p.kind = o.kind; p.name ??= o.name; p.colour ??= o.colour; p.roofColour ??= o.roofColour }
}
map.buildings.push(...parts)

fs.mkdirSync(path.join(root, 'public/maps'), { recursive: true })
fs.writeFileSync(path.join(root, `public/maps/${id}.json`), JSON.stringify(map))
console.log(`${id}: ${map.size.join(' x ')} m`, Object.fromEntries(Object.entries(map).filter(([, v]) => Array.isArray(v)).map(([k, v]) => [k, v.length])))
}
for (const id of wanted.length ? wanted : Object.keys(areas)) build(id)
