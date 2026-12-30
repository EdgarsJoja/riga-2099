// Which part of the city to load. Chosen with ?area=teika or in the panel, and remembered.
import list from '../areas.json'
import type { P2 } from './map'

export type Area = { name: string; bbox: { s: number; w: number; n: number; e: number }; start: P2; fires: P2[]; style: 'old' | 'modern'; tram?: P2; wagons?: P2 }
export const AREAS = list as unknown as Record<string, Area>
const KEY = 'riga2099.area'
const stored = () => { try { return localStorage.getItem(KEY) } catch { return null } }
const asked = new URLSearchParams(location.search).get('area') ?? stored() ?? ''
export const areaId = Object.hasOwn(AREAS, asked) ? asked : 'old-riga'
export const area = AREAS[areaId]
try { localStorage.setItem(KEY, areaId) } catch { /* storage blocked */ }
export function goTo(id: string) { location.search = '?area=' + id }
