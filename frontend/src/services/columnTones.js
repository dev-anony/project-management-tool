export const columnTones = [
  { id: 'neutral', label: 'Slate' },
  { id: 'blue', label: 'Blue' },
  { id: 'violet', label: 'Violet' },
  { id: 'green', label: 'Green' },
  { id: 'amber', label: 'Amber' },
  { id: 'teal', label: 'Teal' },
  { id: 'rose', label: 'Rose' },
  { id: 'coral', label: 'Coral' },
  { id: 'indigo', label: 'Indigo' },
]

export const isCompletedColumn = (column) => column?.completed ?? column?.tone === 'green'
