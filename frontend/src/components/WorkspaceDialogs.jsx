import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, Check, Plus, SquareCheck, Trash2, X } from 'lucide-react'
import { apiRequest } from '../services/projectApi.js'
import { issueKey, priorities, types } from '../services/workspaceStore.js'
import IssueActivity from './IssueActivity.jsx'
import { backgroundOptions, projectBackground } from '../services/projectBackground.js'

function Modal({ title, kicker, onClose, busy, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} className="workspace-dialog" aria-labelledby="dialog-title" aria-busy={busy} onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }} onClick={(event) => { if (!busy && event.target === event.currentTarget) onClose() }}>
      <div className="dialog-inner">
        <header className="dialog-header">
          <div>{kicker && <div className="dialog-kicker"><SquareCheck size={15} /> {kicker}</div>}<h2 id="dialog-title">{title}</h2></div>
          <button type="button" className="icon-button" aria-label="Close dialog" title="Close dialog" disabled={busy} onClick={onClose}><X size={19} /></button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function IssueDialog({ issue, projectId, projectKey, columnId, columns, people, userId, onClose, onSave, onDelete, busy, locked, commentRevision, boardRevision, canComment }) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')
  if (confirmDelete) return (
    <Modal title={`Delete ${issueKey(issue, projectKey)}?`} onClose={onClose} busy={busy}>
      <div className="dialog-body"><p className="muted">{issue.title} will be permanently removed from this workspace.</p>{error && <p className="field-error" role="alert">{error}</p>}</div>
      <footer className="dialog-footer"><button type="button" className="button secondary" disabled={busy} onClick={() => { setError(''); setConfirmDelete(false) }}><ArrowLeft size={16} /> Back</button><button type="button" className="button danger" disabled={locked} onClick={async () => { const problem = await onDelete(issue.id); if (problem) setError(problem) }}>{busy ? 'Deleting...' : 'Delete issue'}</button></footer>
    </Modal>
  )
  return (
    <Modal title={!issue ? 'Create issue' : locked && !busy ? 'Issue details' : 'Edit issue'} kicker={issue && issueKey(issue, projectKey)} onClose={onClose} busy={busy}>
      <form onSubmit={async (event) => {
        event.preventDefault()
        if (locked) return
        const fields = Object.fromEntries(new FormData(event.currentTarget))
        const title = fields.title.trim()
        if (!title) { setError('Enter an issue title.'); return }
        const problem = await onSave({ ...fields, title, label: fields.label.trim() }, issue?.id)
        if (problem) setError(problem)
      }}>
        <fieldset className="dialog-body form-grid" disabled={locked}>
          <label className="field wide">Title<input name="title" required maxLength={140} defaultValue={issue?.title} autoFocus placeholder="What needs to be done?" /></label>
          <label className="field wide">Description<textarea name="description" rows={3} maxLength={3000} defaultValue={issue?.description} placeholder="Add details" /></label>
          <label className="field">Status<select name="columnId" defaultValue={issue?.columnId || columnId || columns[0]?.id}>{columns.map((column) => <option key={column.id} value={column.id}>{column.name}</option>)}</select></label>
          <label className="field">Assignee<select name="assignee" defaultValue={people.some((person) => person.id === issue?.assignee) ? issue.assignee : ''}><option value="">Unassigned</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
          <label className="field">Issue type<select name="type" defaultValue={issue?.type || 'Task'}>{types.map((type) => <option key={type}>{type}</option>)}</select></label>
          <label className="field">Priority<select name="priority" defaultValue={issue?.priority || 'Medium'}>{priorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label>
          <label className="field">Label<input name="label" maxLength={30} defaultValue={issue?.label} placeholder="Add a label" /></label>
          <label className="field">Due date<input name="dueDate" type="date" defaultValue={issue?.dueDate} /></label>
          {error && <p className="field-error wide" role="alert">{error}</p>}
        </fieldset>
        <footer className="dialog-footer">
          {issue && onDelete && <button type="button" className="icon-button danger-text delete-issue" aria-label="Delete issue" title="Delete issue" disabled={locked} onClick={() => { setError(''); setConfirmDelete(true) }}><Trash2 size={17} /></button>}
          <button type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancel</button>
          {(!locked || busy) && <button type="submit" className="button primary" disabled={locked}>{busy ? 'Saving...' : issue ? 'Save changes' : 'Create issue'}</button>}
        </footer>
      </form>
      {issue && <IssueActivity projectId={projectId} issueId={issue.id} commentRevision={commentRevision} boardRevision={boardRevision} canComment={canComment} people={people} userId={userId} />}
    </Modal>
  )
}

export function NameDialog({ title, label, value, onClose, onSave, busy, locked }) {
  const [error, setError] = useState('')
  return (
    <Modal title={title} onClose={onClose} busy={busy}>
      <form onSubmit={async (event) => {
        event.preventDefault()
        if (locked) return
        const name = String(new FormData(event.currentTarget).get('name')).trim()
        const problem = name ? await onSave(name) : `Enter a ${label.toLowerCase()}.`
        if (problem) setError(problem)
      }}>
        <div className="dialog-body">
          <label className="field">{label}<input name="name" maxLength={42} required autoFocus disabled={locked} defaultValue={value} onChange={() => setError('')} aria-invalid={Boolean(error)} aria-describedby={error ? 'name-error' : undefined} /></label>
          {error && <p className="field-error" id="name-error" role="alert">{error}</p>}
        </div>
        <footer className="dialog-footer"><button type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="button primary" disabled={locked}>{busy ? 'Saving...' : value ? 'Save changes' : 'Add column'}</button></footer>
      </form>
    </Modal>
  )
}

export function BackgroundDialog({ projectId, value, onClose, onSave, busy, locked }) {
  const [choice, setChoice] = useState(value)
  const [error, setError] = useState('')
  return <Modal title="Project background" onClose={onClose} busy={busy}>
    <form onSubmit={async (event) => {
      event.preventDefault()
      if (locked || choice === value) return
      setError(await onSave(choice) || '')
    }}>
      <fieldset className="dialog-body background-options" aria-label="Background color" disabled={locked}>
        {backgroundOptions.map(({ id, label }) => <label key={id} className="background-option" data-project-background={projectBackground(projectId, id)}>
          <input type="radio" name="background" value={id} checked={choice === id} onChange={() => { setChoice(id); setError('') }} />
          <span className="background-swatch" aria-hidden="true">{choice === id && <Check size={18} />}</span>
          <span>{label}</span>
        </label>)}
        {error && <p className="field-error wide" role="alert">{error}</p>}
      </fieldset>
      <footer className="dialog-footer">
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancel</button>
        <button className="button primary" type="submit" disabled={locked || choice === value}>{busy ? 'Saving...' : 'Save background'}</button>
      </footer>
    </form>
  </Modal>
}

function suggestedKey(name) {
  const words = name.toUpperCase().match(/[A-Z][A-Z0-9]*/g) ?? []
  const initials = words.map((word) => word[0]).join('')
  return (initials.length >= 2 ? initials : words[0] ?? '').slice(0, 8)
}

export function CreateProjectDialog({ onClose, onCreated, onAccessChanged }) {
  const [name, setName] = useState('')
  const [customKey, setCustomKey] = useState(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const key = customKey ?? suggestedKey(name)
  return <Modal title="Create project" onClose={onClose} busy={busy}>
    <form onSubmit={async (event) => {
      event.preventDefault()
      if (!name.trim() || !/^[A-Z][A-Z0-9]{1,7}$/.test(key)) {
        setError('Enter a project name and a key with 2-8 letters or digits, starting with a letter.')
        return
      }
      setError('')
      setBusy(true)
      try {
        const { project } = await apiRequest('projects', { method: 'POST', body: { name, key } })
        onCreated(project)
      } catch (problem) {
        if ([401, 403].includes(problem.status)) onAccessChanged()
        else setError(problem.message)
      } finally { setBusy(false) }
    }}>
      <fieldset className="dialog-body project-fields" disabled={busy}>
        <label className="field">Project name<input autoFocus required maxLength={42} value={name} onChange={(event) => setName(event.target.value)} /></label>
        <label className="field">Project key<input required maxLength={8} autoCapitalize="characters" value={key} onChange={(event) => setCustomKey(event.target.value.trim().toUpperCase())} /></label>
        {error && <p role="alert" className="field-error">{error}</p>}
      </fieldset>
      <footer className="dialog-footer"><button type="button" className="button secondary" onClick={onClose} disabled={busy}>Cancel</button><button type="submit" className="button primary" disabled={busy}><Plus size={16} /> {busy ? 'Creating...' : 'Create project'}</button></footer>
    </form>
  </Modal>
}
