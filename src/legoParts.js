export const PART_DEFS = [
  {
    id: 'blok',
    label: 'blok',
    groups: ['Base_frame', 'Part_4', 'Part_5', 'Part_6', 'Part_7'],
    panel: '#caa45c',
    core: '#f7f7f7',
  },
  {
    id: 'schuin',
    label: 'schuin dak',
    groups: ['Schuin_dak', 'Part_8', 'Part_9', 'Part_10', 'Part_11'],
    panel: '#537994',
    core: '#f7f7f7',
  },
  {
    id: 'treden',
    label: 'treden dak',
    groups: ['Treden_dak', 'Part_12', 'Part_13', 'Part_14'],
    panel: '#7f9eb5',
    core: '#f7f7f7',
  },
  {
    id: 'punt',
    label: 'puntdak',
    groups: ['Puntdak', 'Part_16', 'Part_17', 'Part_18', 'Part_19'],
    panel: '#d4b26f',
    core: '#f7f7f7',
  },
]

/** Gemeten footprint van een gegrond onderdeel (na -90° X). */
export const PART_SIZE = { x: 0.038, y: 0.04, z: 0.092 }

export const SNAP_THRESHOLD = 0.038
export const SHELF_GAP = 0.1

export function getPartDef(id) {
  return PART_DEFS.find((part) => part.id === id) || null
}

export function makePartKey(id, suffix = '') {
  return `${id}-${Date.now()}-${suffix}${Math.random().toString(36).slice(2, 7)}`
}

export function createStarterHouseParts() {
  const half = PART_SIZE.x / 2
  const h = PART_SIZE.y

  const raw = [
    { id: 'blok', x: -half, y: 0, z: 0, rotY: 0 },
    { id: 'blok', x: half, y: 0, z: 0, rotY: 0 },
    { id: 'blok', x: -half, y: h, z: 0, rotY: 0 },
    { id: 'blok', x: half, y: h, z: 0, rotY: 0 },
    { id: 'schuin', x: -half, y: h * 2, z: 0, rotY: Math.PI },
    { id: 'schuin', x: half, y: h * 2, z: 0, rotY: 0 },
  ]

  // Centreer het huis op de oorsprong.
  const minX = Math.min(...raw.map((p) => p.x)) - PART_SIZE.x / 2
  const maxX = Math.max(...raw.map((p) => p.x)) + PART_SIZE.x / 2
  const minZ = Math.min(...raw.map((p) => p.z)) - PART_SIZE.z / 2
  const maxZ = Math.max(...raw.map((p) => p.z)) + PART_SIZE.z / 2
  const shiftX = (minX + maxX) / 2
  const shiftZ = (minZ + maxZ) / 2

  return raw.map((part, index) => ({
    ...part,
    key: `start-${part.id}-${index}`,
    x: part.x - shiftX,
    z: part.z - shiftZ,
    shelved: false,
  }))
}

export function getBuildBounds(parts) {
  const built = parts.filter((part) => !part.shelved)
  if (!built.length) {
    return { minX: -0.05, maxX: 0.05, minZ: -0.05, maxZ: 0.05, maxY: 0 }
  }

  let minX = Infinity
  let maxX = -Infinity
  let minZ = Infinity
  let maxZ = -Infinity
  let maxY = 0

  built.forEach((part) => {
    minX = Math.min(minX, part.x - PART_SIZE.x / 2)
    maxX = Math.max(maxX, part.x + PART_SIZE.x / 2)
    minZ = Math.min(minZ, part.z - PART_SIZE.z / 2)
    maxZ = Math.max(maxZ, part.z + PART_SIZE.z / 2)
    maxY = Math.max(maxY, part.y + PART_SIZE.y)
  })

  return { minX, maxX, minZ, maxZ, maxY }
}

export function getOccupiedMaxX(parts) {
  if (!parts.length) return 0.05
  return Math.max(...parts.map((part) => part.x + PART_SIZE.x / 2))
}

export function getNextShelfPosition(parts) {
  // Altijd rechts van álles wat er al staat (huis + losse blokken).
  const startX = getOccupiedMaxX(parts) + SHELF_GAP + PART_SIZE.x / 2
  return {
    x: startX,
    y: 0,
    z: 0,
    rotY: 0,
    shelved: true,
  }
}

export function isInShelfZone(x, parts) {
  // Shelf begint voorbij het meest rechtse onderdeel, niet alleen het hoofdhuis.
  const maxX = getOccupiedMaxX(parts)
  return x > maxX + SHELF_GAP * 0.45
}

function posesOverlap(a, b, sx, sy, sz) {
  return (
    Math.abs(a.x - b.x) < sx * 0.55 &&
    Math.abs(a.y - b.y) < sy * 0.55 &&
    Math.abs(a.z - b.z) < sz * 0.55
  )
}

/**
 * Zoek de beste snap: op of tegen een ander onderdeel (ook losse blokken ernaast).
 * Geeft { x, y, z, shelved:false, anchorKey } of null.
 */
export function findSnapPose(moving, parts) {
  const others = parts.filter((part) => part.key !== moving.key)
  if (!others.length) return null

  const sx = PART_SIZE.x
  const sy = PART_SIZE.y
  const sz = PART_SIZE.z
  let best = null
  let bestScore = SNAP_THRESHOLD

  others.forEach((other) => {
    const candidates = [
      // Op het onderdeel — iets ruimere horizontale tolerantie
      { x: other.x, y: other.y + sy, z: other.z, kind: 'top' },
      { x: other.x + sx, y: other.y, z: other.z, kind: 'side' },
      { x: other.x - sx, y: other.y, z: other.z, kind: 'side' },
      { x: other.x, y: other.y, z: other.z + sz, kind: 'side' },
      { x: other.x, y: other.y, z: other.z - sz, kind: 'side' },
    ]

    candidates.forEach((pose) => {
      if (pose.y < -0.0001) return

      const horizontal = Math.hypot(moving.x - pose.x, moving.z - pose.z)
      const vertical = Math.abs(moving.y - pose.y)
      const score =
        pose.kind === 'top'
          ? horizontal * 0.85 + vertical * 0.35
          : Math.hypot(moving.x - pose.x, moving.y - pose.y, moving.z - pose.z)

      const limit = pose.kind === 'top' ? SNAP_THRESHOLD * 1.35 : SNAP_THRESHOLD
      if (score >= Math.min(bestScore, limit)) return

      const overlaps = others.some((part) => {
        if (part.key === other.key && pose.kind === 'top') return false
        return posesOverlap(pose, part, sx, sy, sz)
      })
      if (overlaps) return

      bestScore = score
      best = {
        x: pose.x,
        y: pose.y,
        z: pose.z,
        shelved: false,
        anchorKey: other.key,
      }
    })
  })

  return best
}
