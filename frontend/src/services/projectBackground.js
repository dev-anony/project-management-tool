export const backgroundOptions = [
  { id: 'auto', label: 'Auto' },
  { id: 'blue', label: 'Sky' },
  { id: 'mint', label: 'Mint' },
  { id: 'violet', label: 'Iris' },
  { id: 'amber', label: 'Amber' },
  { id: 'rose', label: 'Rose' },
]

const colors = backgroundOptions.slice(1).map(({ id }) => id)

export function projectBackground(projectId, choice) {
  if (colors.includes(choice)) return choice
  let hash = 0
  for (const letter of projectId ?? '') hash = (Math.imul(hash, 31) + letter.charCodeAt(0)) >>> 0
  return colors[hash % colors.length]
}
