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

export const HIDDEN_GROUPS = ['Baseplate']

export function getPartDef(id) {
  return PART_DEFS.find((part) => part.id === id) || null
}

export function partIdFromGroupName(name) {
  const match = PART_DEFS.find((part) => part.groups.includes(name))
  return match?.id || null
}
