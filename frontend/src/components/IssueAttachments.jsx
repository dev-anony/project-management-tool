import { useEffect, useRef, useState } from 'react'
import { Download, Paperclip, Trash2, Upload, X } from 'lucide-react'
import { apiRequest } from '../services/projectApi.js'

const maxBytes = 5 * 1024 * 1024

export default function IssueAttachments({ projectId, issueId, canEdit, commentRevision }) {
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [confirm, setConfirm] = useState(null)
  const [reload, setReload] = useState(0)
  const fileInput = useRef(null)
  const path = `projects/${projectId}/issues/${issueId}/attachments`

  useEffect(() => {
    const controller = new AbortController()
    apiRequest(path, { signal: controller.signal }).then(({ items: files }) => {
      if (!controller.signal.aborted) { setItems(files); setError('') }
    }).catch((problem) => {
      if (!controller.signal.aborted) setError(problem.message)
    })
    return () => controller.abort()
  }, [path, commentRevision, reload])

  async function upload(file) {
    if (!file) return
    if (!file.size || file.size > maxBytes) { setError('Choose a file up to 5 MB.'); return }
    setBusy(true)
    setError('')
    try {
      const response = await fetch(`/api/${path}?name=${encodeURIComponent(file.name)}`, {
        method: 'POST', headers: { 'X-Stride-Request': '1', 'Content-Type': 'application/octet-stream' },
        body: file, signal: AbortSignal.timeout(30000),
      })
      const data = await response.json().catch(() => null)
      if (!response.ok || !data) throw new Error(data?.message || 'Could not upload the file.')
      setItems((current) => [data.item, ...(current ?? [])])
    } catch (problem) { setError(problem.message) }
    finally { setBusy(false); if (fileInput.current) fileInput.current.value = '' }
  }

  async function remove(id) {
    setBusy(true)
    setError('')
    try {
      await apiRequest(`${path}/${id}`, { method: 'DELETE' })
      setItems((current) => current.filter((item) => item.id !== id))
      setConfirm(null)
    } catch (problem) { setError(problem.message) }
    finally { setBusy(false) }
  }

  return <section className="issue-attachments" aria-label="Attachments">
    <div className="issue-section-heading"><h3><Paperclip size={17} /> Attachments</h3><span>{items?.length ?? 0}</span></div>
    {error && <p className="field-error" role="alert">{error} <button type="button" className="text-button" onClick={() => setReload((value) => value + 1)}>Retry</button></p>}
    {!items && !error && <p className="muted" role="status">Loading attachments...</p>}
    {items?.length > 0 && <ul className="attachment-list">{items.map((item) => <li key={item.id}>
      <a href={`/api/${path}/${item.id}/file`} download={item.name} title={item.name}><Download size={15} /><span>{item.name}</span></a>
      <small>{Math.ceil(item.size / 1024)} KB</small>
      {canEdit && (confirm === item.id ? <span className="attachment-confirm"><button type="button" className="text-button danger-text" disabled={busy} onClick={() => remove(item.id)}>Delete</button><button type="button" className="icon-button" aria-label="Cancel deletion" onClick={() => setConfirm(null)}><X size={15} /></button></span> : <button type="button" className="icon-button" aria-label={`Delete ${item.name}`} title="Delete attachment" disabled={busy} onClick={() => setConfirm(item.id)}><Trash2 size={15} /></button>)}
    </li>)}</ul>}
    {items?.length === 0 && <p className="muted">No attachments yet.</p>}
    {canEdit && <><input ref={fileInput} type="file" className="visually-hidden" aria-label="Choose attachment" onChange={(event) => upload(event.target.files?.[0])} disabled={busy || (items?.length ?? 0) >= 20} /><button type="button" className="button secondary attachment-add" disabled={busy || (items?.length ?? 0) >= 20} onClick={() => fileInput.current?.click()}><Upload size={15} /> {busy ? 'Uploading...' : 'Add file'}</button></>}
  </section>
}
