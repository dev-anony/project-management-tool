import { useEffect, useRef, useState } from 'react'
import { Archive, ArchiveRestore, ArrowLeft, Check, CornerDownRight, Link2, ListChecks, Plus, SquareCheck, Trash2, X } from 'lucide-react'
import { apiRequest } from '../services/projectApi.js'
import { issueKey, priorities, types } from '../services/workspaceStore.js'
import IssueActivity from './IssueActivity.jsx'
import IssueAttachments from './IssueAttachments.jsx'
import { backgroundOptions, projectBackground } from '../services/projectBackground.js'
import { columnTones, isCompletedColumn } from '../services/columnTones.js'

function Modal({ title, kicker, onClose, busy, wide, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} className={`workspace-dialog${wide ? ' issue-detail-dialog' : ''}`} aria-labelledby="dialog-title" aria-busy={busy} onCancel={(event) => { event.preventDefault(); if (!busy) onClose() }} onClick={(event) => { if (!busy && event.target === event.currentTarget) onClose() }}>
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

export function IssueDialog({ issue, issues, projectId, projectKey, columnId, sprintId, columns, sprints, people, userId, onClose, onSave, onCreateSubtask, onOpenRelated, onDelete, busy, locked, commentRevision, boardRevision, canComment }) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [error, setError] = useState('')
  const [checklist, setChecklist] = useState(issue?.checklist ?? [])
  const [subtaskTitle, setSubtaskTitle] = useState('')
  const [subtaskError, setSubtaskError] = useState('')
  const [copied, setCopied] = useState(false)
  const parent = issues.find((item) => item.id === issue?.parentId)
  const subtasks = issues.filter((item) => item.parentId === issue?.id && issue?.id)
  if (confirmDelete) return (
    <Modal title={`Delete ${issueKey(issue, projectKey)}?`} onClose={onClose} busy={busy}>
      <div className="dialog-body"><p className="muted">{subtasks.length ? "Remove this issue's subtasks before deleting it." : `${issue.title} will be permanently removed from this workspace.`}</p>{error && <p className="field-error" role="alert">{error}</p>}</div>
      <footer className="dialog-footer"><button type="button" className="button secondary" disabled={busy} onClick={() => { setError(''); setConfirmDelete(false) }}><ArrowLeft size={16} /> Back</button><button type="button" className="button danger" disabled={locked || subtasks.length > 0} onClick={async () => { const problem = await onDelete(issue.id); if (problem) setError(problem) }}>{busy ? 'Deleting...' : 'Delete issue'}</button></footer>
    </Modal>
  )
  return (
    <Modal title={!issue ? 'Create issue' : locked && !busy ? 'Issue details' : 'Edit issue'} kicker={issue && issueKey(issue, projectKey)} onClose={onClose} busy={busy} wide={Boolean(issue)}>
      <div className={issue ? 'issue-dialog-layout' : undefined}>
      <div className="issue-dialog-main">
      <form id="issue-edit-form" onSubmit={async (event) => {
        event.preventDefault()
        if (locked) return
        const fields = Object.fromEntries(new FormData(event.currentTarget))
        const title = fields.title.trim()
        if (!title) { setError('Enter an issue title.'); return }
        const steps = checklist.map((item) => ({ ...item, text: item.text.trim() }))
        if (steps.some((item) => !item.text)) { setError('Enter text for every checklist item.'); return }
        const problem = await onSave({ ...fields, title, label: fields.label.trim(), checklist: steps }, issue?.id)
        if (problem) setError(problem)
      }}>
        {parent && <button type="button" className="issue-parent-link" onClick={() => onOpenRelated(parent.id)}><CornerDownRight size={16} /> Subtask of {issueKey(parent, projectKey)}: {parent.title}</button>}
        <fieldset className="dialog-body form-grid" disabled={locked}>
          <label className="field wide">Title<input name="title" required maxLength={140} defaultValue={issue?.title} autoFocus placeholder="What needs to be done?" /></label>
          <label className="field wide">Description<textarea name="description" rows={3} maxLength={3000} defaultValue={issue?.description} placeholder="Add details" /></label>
          <label className="field">Status<select name="columnId" defaultValue={issue?.columnId || columnId || columns[0]?.id}>{columns.map((column) => <option key={column.id} value={column.id}>{column.name}</option>)}</select></label>
          <label className="field">Sprint<select name="sprintId" defaultValue={issue?.sprintId || sprintId || ''}><option value="">Backlog</option>{sprints.filter((sprint) => sprint.state !== 'completed' || sprint.id === issue?.sprintId).map((sprint) => <option key={sprint.id} value={sprint.id}>{sprint.name}</option>)}</select></label>
          <label className="field">Assignee<select name="assignee" defaultValue={people.some((person) => person.id === issue?.assignee) ? issue.assignee : ''}><option value="">Unassigned</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
          <label className="field">Issue type<select name="type" defaultValue={issue?.type || 'Task'}>{types.map((type) => <option key={type}>{type}</option>)}</select></label>
          <label className="field">Priority<select name="priority" defaultValue={issue?.priority || 'Medium'}>{priorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label>
          <label className="field">Label<input name="label" maxLength={30} defaultValue={issue?.label} placeholder="Add a label" /></label>
          <label className="field">Due date<input name="dueDate" type="date" defaultValue={issue?.dueDate} /></label>
          <div className="issue-checklist wide">
            <div className="issue-section-heading"><h3><ListChecks size={17} /> Checklist</h3><span>{checklist.filter((item) => item.done).length}/{checklist.length}</span></div>
            {checklist.map((item, index) => <div className="checklist-row" key={item.id}>
              <input type="checkbox" aria-label={`Complete checklist item ${index + 1}`} checked={item.done} onChange={(event) => setChecklist((current) => current.map((step) => step.id === item.id ? { ...step, done: event.target.checked } : step))} />
              <input type="text" aria-label={`Checklist item ${index + 1}`} value={item.text} required maxLength={140} placeholder="Checklist item" onChange={(event) => setChecklist((current) => current.map((step) => step.id === item.id ? { ...step, text: event.target.value } : step))} />
              <button type="button" className="icon-button" aria-label={`Remove checklist item ${index + 1}`} title="Remove item" onClick={() => setChecklist((current) => current.filter((step) => step.id !== item.id))}><X size={16} /></button>
            </div>)}
            {checklist.length < 50 && <button type="button" className="text-button issue-add-step" onClick={() => setChecklist((current) => [...current, { id: `step-${crypto.randomUUID()}`, text: '', done: false }])}><Plus size={15} /> Add item</button>}
          </div>
          {error && <p className="field-error wide" role="alert">{error}</p>}
        </fieldset>
      </form>
      {issue && !issue.parentId && <section className="issue-subtasks">
        <div className="issue-section-heading"><h3><CornerDownRight size={17} /> Subtasks</h3><span>{subtasks.length}</span></div>
        {subtasks.map((subtask) => <button type="button" className="subtask-link" key={subtask.id} onClick={() => onOpenRelated(subtask.id)}><span>{issueKey(subtask, projectKey)}</span><strong>{subtask.title}</strong><span>{columns.find((column) => column.id === subtask.columnId)?.name}</span></button>)}
        {!locked && <form className="subtask-create" onSubmit={async (event) => {
          event.preventDefault()
          setSubtaskError('')
          const problem = await onCreateSubtask(issue.id, subtaskTitle)
          if (problem) setSubtaskError(problem)
          else setSubtaskTitle('')
        }}><input value={subtaskTitle} maxLength={140} required placeholder="Subtask title" aria-label="Subtask title" onChange={(event) => setSubtaskTitle(event.target.value)} disabled={busy} /><button type="submit" className="button secondary" disabled={busy || !subtaskTitle.trim()}><Plus size={16} /> Add</button></form>}
        {subtaskError && <p className="field-error" role="alert">{subtaskError}</p>}
      </section>}
      <footer className="dialog-footer">
        {issue && onDelete && <button type="button" className="icon-button danger-text delete-issue" aria-label="Delete issue" title="Delete issue" disabled={locked} onClick={() => { setError(''); setConfirmDelete(true) }}><Trash2 size={17} /></button>}
        {issue && <button type="button" className="icon-button" aria-label={copied ? 'Issue link copied' : 'Copy issue link'} title={copied ? 'Link copied' : 'Copy issue link'} onClick={async () => {
          const link = new URL(location.href)
          link.searchParams.set('project', projectId)
          link.searchParams.set('issue', issue.id)
          try { await navigator.clipboard.writeText(link.toString()); setCopied(true) }
          catch { setError('Could not copy the issue link.') }
        }}>{copied ? <Check size={17} /> : <Link2 size={17} />}</button>}
        {copied && <span className="copy-feedback" role="status">Link copied</span>}
        <button type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancel</button>
        {(!locked || busy) && <button type="submit" form="issue-edit-form" className="button primary" disabled={locked}>{busy ? 'Saving...' : issue ? 'Save changes' : 'Create issue'}</button>}
      </footer>
      </div>
      {issue && <aside className="issue-dialog-side" aria-label="Issue attachments and activity">
        <IssueAttachments projectId={projectId} issueId={issue.id} canEdit={!locked} commentRevision={commentRevision} />
        <IssueActivity projectId={projectId} issueId={issue.id} commentRevision={commentRevision} boardRevision={boardRevision} canComment={canComment} people={people} userId={userId} />
      </aside>}
      </div>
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

export function ColumnDialog({ column, suggestedTone, onClose, onSave, busy, locked }) {
  const [name, setName] = useState(column?.name ?? '')
  const [tone, setTone] = useState(column?.tone ?? suggestedTone)
  const [completed, setCompleted] = useState(column ? isCompletedColumn(column) : false)
  const [error, setError] = useState('')
  return <Modal title={column ? 'Edit column' : 'Add column'} onClose={onClose} busy={busy}>
    <form onSubmit={async (event) => {
      event.preventDefault()
      if (locked) return
      const problem = await onSave({ name: name.trim(), tone, completed })
      if (problem) setError(problem)
    }}>
      <div className="dialog-body column-dialog-body">
        <label className="field">Column name<input required autoFocus maxLength={42} value={name} disabled={locked} onChange={(event) => { setName(event.target.value); setError('') }} aria-invalid={Boolean(error)} /></label>
        <fieldset className="column-tone-fieldset" disabled={locked}>
          <legend>Color</legend>
          <div className="column-tone-options">
            {columnTones.map((option) => <label key={option.id} className="column-tone-option" title={option.label}>
              <input type="radio" name="tone" value={option.id} aria-label={option.label} checked={tone === option.id} onChange={() => { setTone(option.id); setError('') }} />
              <span className="column-tone-swatch" style={{ backgroundColor: `var(--status-${option.id})` }} aria-hidden="true">{tone === option.id && <Check size={17} />}</span>
            </label>)}
          </div>
        </fieldset>
        <label className="column-completed-option"><input type="checkbox" checked={completed} disabled={locked} onChange={(event) => setCompleted(event.target.checked)} /> Count as completed</label>
        {error && <p className="field-error" role="alert">{error}</p>}
      </div>
      <footer className="dialog-footer"><button type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="submit" className="button primary" disabled={locked}>{busy ? 'Saving...' : column ? 'Save changes' : 'Add column'}</button></footer>
    </form>
  </Modal>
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

export function ProjectArchiveDialog({ name, archived, onClose, onConfirm }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const action = archived ? 'Restore' : 'Archive'
  return <Modal title={`${action} project`} onClose={onClose} busy={busy}>
    <div className="dialog-body"><p>{archived ? `${name} will become editable for its members again.` : `${name} will become read-only for everyone. An admin can restore it later.`}</p>{error && <p className="field-error" role="alert">{error}</p>}</div>
    <footer className="dialog-footer"><button type="button" className="button secondary" disabled={busy} onClick={onClose}>Cancel</button><button type="button" className="button primary" disabled={busy} onClick={async () => {
      setBusy(true)
      setError('')
      const problem = await onConfirm(!archived)
      if (problem) setError(problem)
      setBusy(false)
    }}>{archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}{busy ? 'Saving...' : `${action} project`}</button></footer>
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
