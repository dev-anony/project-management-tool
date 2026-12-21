import { useEffect, useState } from 'react'
import { Bookmark, Save, Trash2, X } from 'lucide-react'
import { apiRequest } from '../services/projectApi.js'

function matches(item, current) {
  return item.view === current.view && item.query === current.query && item.boardScope === current.boardScope
    && ['type', 'priority', 'assignee'].every((key) => item.filters[key] === current.filters[key])
}

export default function SavedViews({ projectId, current, canSave, onApply, onAccessChanged }) {
  const [items, setItems] = useState([])
  const [name, setName] = useState('')
  const [saving, setSaving] = useState(false)
  const [showSave, setShowSave] = useState(false)
  const [confirm, setConfirm] = useState(false)
  const [selectedId, setSelectedId] = useState('')
  const [error, setError] = useState('')
  const path = `projects/${projectId}/saved-views`
  const selected = items.find((item) => item.id === selectedId && matches(item, current)) ?? items.find((item) => matches(item, current))

  useEffect(() => {
    const controller = new AbortController()
    apiRequest(path, { signal: controller.signal }).then(({ items: views }) => {
      if (!controller.signal.aborted) setItems(views)
    }).catch((problem) => {
      if (controller.signal.aborted) return
      if ([401, 403].includes(problem.status)) onAccessChanged()
      else setError(problem.message)
    })
    return () => controller.abort()
  }, [path, onAccessChanged])

  async function save(event) {
    event.preventDefault()
    setSaving(true)
    setError('')
    try {
      const { item } = await apiRequest(path, { method: 'POST', body: { ...current, name } })
      setItems((previous) => [...previous, item])
      setSelectedId(item.id)
      setName('')
      setShowSave(false)
    } catch (problem) { setError(problem.message) }
    finally { setSaving(false) }
  }

  async function remove() {
    if (!selected) return
    setSaving(true)
    setError('')
    try {
      await apiRequest(`${path}/${selected.id}`, { method: 'DELETE' })
      setItems((previous) => previous.filter((item) => item.id !== selected.id))
      setSelectedId('')
      setConfirm(false)
    } catch (problem) { setError(problem.message) }
    finally { setSaving(false) }
  }

  return <div className="saved-views-bar">
    <Bookmark size={16} aria-hidden="true" />
    <select aria-label="Saved views" value={selected?.id ?? ''} onChange={(event) => {
      const item = items.find((candidate) => candidate.id === event.target.value)
      if (item) { setSelectedId(item.id); onApply(item); setConfirm(false) }
    }}><option value="">Saved views</option>{items.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select>
    {canSave && <button type="button" className="icon-button" aria-label="Save current view" title="Save current view" disabled={saving || items.length >= 20} onClick={() => { setShowSave(!showSave); setConfirm(false) }}><Save size={16} /></button>}
    {canSave && selected && !confirm && <button type="button" className="icon-button" aria-label={`Delete saved view ${selected.name}`} title="Delete saved view" disabled={saving} onClick={() => setConfirm(true)}><Trash2 size={16} /></button>}
    {confirm && <span className="saved-view-confirm"><span>Delete {selected?.name}?</span><button type="button" className="text-button danger-text" disabled={saving} onClick={remove}>Delete</button><button type="button" className="icon-button" aria-label="Cancel deletion" onClick={() => setConfirm(false)}><X size={15} /></button></span>}
    {showSave && <form className="saved-view-form" onSubmit={save}><input aria-label="View name" placeholder="View name" required maxLength={40} value={name} onChange={(event) => setName(event.target.value)} /><button type="submit" className="button primary" disabled={saving || !name.trim()}>{saving ? 'Saving...' : 'Save'}</button></form>}
    {error && <span className="field-error" role="alert">{error}</span>}
  </div>
}
