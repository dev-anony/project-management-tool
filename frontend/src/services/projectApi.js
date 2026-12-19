export async function apiRequest(path, { method = 'GET', body, signal } = {}) {
  const timeout = AbortSignal.timeout(12000)
  const response = await fetch(`/api/${path}`, {
    method,
    headers: { 'X-Stride-Request': '1', ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  if (response.status === 204) return null
  const data = await response.json().catch(() => null)
  if (!response.ok || !data) throw Object.assign(new Error(data?.message || 'Could not connect to Laneform.'), { status: response.status, code: data?.code })
  return data
}

export function presentPerson(person) {
  const initials = person.name.trim().split(/\s+/).slice(0, 2).map((word) => word[0]).join('').toUpperCase()
  const tone = ['lavender', 'sky', 'mint', 'peach'][parseInt(person.id.slice(-2), 16) % 4] || 'lavender'
  return { ...person, initials, tone }
}

export const roleLabels = { admin: 'Admin', member: 'Member', viewer: 'Viewer' }
