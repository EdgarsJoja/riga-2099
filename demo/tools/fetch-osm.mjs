// Downloads raw OpenStreetMap data for one area in areas.json to data/osm-<area>.json.
// Usage: node tools/fetch-osm.mjs teika      Only needed when an area is added or changed.
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const areas = JSON.parse(fs.readFileSync(path.join(root, 'areas.json'), 'utf8'))
const id = process.argv[2]
if (!Object.hasOwn(areas, id ?? '')) { console.error(`Name an area: ${Object.keys(areas).join(', ')}`); process.exit(1) }
const { s, w, n, e } = areas[id].bbox, b = `(${s},${w},${n},${e})`
const query = `[out:json][timeout:90];(
way[building]${b};relation[building]${b};way["building:part"]${b};way[highway]${b};way[railway~"^(tram|rail)$"]${b};
way[natural]${b};relation[natural=water]${b};way[leisure]${b};way[landuse]${b};way[amenity=parking]${b};
node[natural=tree]${b};node[highway=street_lamp]${b};);out geom;`
const r = await fetch(process.env.OVERPASS_URL || 'https://overpass-api.de/api/interpreter', { method: 'POST', headers: { 'User-Agent': 'osm-game-demo/0.1' }, body: new URLSearchParams({ data: query }), signal: AbortSignal.timeout(120000) })
if (!r.ok) throw new Error(`Map server answered ${r.status}. Try again in a minute.`)
const text = await r.text(), json = JSON.parse(text)
if (json.remark || !json.elements?.length) throw new Error(`Incomplete answer: ${json.remark || 'no data'}`)
fs.mkdirSync(path.join(root, 'data'), { recursive: true })
fs.writeFileSync(path.join(root, `data/osm-${id}.json`), text)
console.log(`data/osm-${id}.json: ${json.elements.length} elements`)
