import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, SquareCheck, Trash2, X } from 'lucide-react'
import { issueKey, people, priorities, types } from '../services/workspaceStore.js'

function Modal({ title, kicker, onClose, children }) {
  const ref = useRef(null)
  useEffect(() => {
    const dialog = ref.current
    dialog.showModal()
    return () => dialog.close()
  }, [])
  return (
    <dialog ref={ref} className="workspace-dialog" aria-labelledby="dialog-title" onCancel={(event) => { event.preventDefault(); onClose() }} onClick={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <div className="dialog-inner">
        <header className="dialog-header">
          <div>{kicker && <div className="dialog-kicker"><SquareCheck size={15} /> {kicker}</div>}<h2 id="dialog-title">{title}</h2></div>
          <button type="button" className="icon-button" aria-label="Close dialog" title="Close dialog" onClick={onClose}><X size={19} /></button>
        </header>
        {children}
      </div>
    </dialog>
  )
}

export function IssueDialog({ issue, columnId, columns, onClose, onSave, onDelete }) {
  const [confirmDelete, setConfirmDelete] = useState(false)
  if (confirmDelete) return (
    <Modal title={`Delete ${issueKey(issue)}?`} onClose={onClose}>
      <div className="dialog-body"><p className="muted">{issue.title} will be permanently removed from this workspace.</p></div>
      <footer className="dialog-footer"><button type="button" className="button secondary" onClick={() => setConfirmDelete(false)}><ArrowLeft size={16} /> Back</button><button type="button" className="button danger" onClick={() => onDelete(issue.id)}>Delete issue</button></footer>
    </Modal>
  )
  return (
    <Modal title={issue ? 'Edit issue' : 'Create issue'} kicker={issue && issueKey(issue)} onClose={onClose}>
      <form onSubmit={(event) => {
        event.preventDefault()
        const fields = Object.fromEntries(new FormData(event.currentTarget))
        const title = fields.title.trim()
        if (title) onSave({ ...fields, title, label: fields.label.trim() }, issue?.id)
      }}>
        <div className="dialog-body form-grid">
          <label className="field wide">Title<input name="title" required maxLength={140} defaultValue={issue?.title} autoFocus placeholder="What needs to be done?" /></label>
          <label className="field wide">Description<textarea name="description" rows={3} maxLength={3000} defaultValue={issue?.description} placeholder="Add details" /></label>
          <label className="field">Status<select name="columnId" defaultValue={issue?.columnId || columnId || columns[0]?.id}>{columns.map((column) => <option key={column.id} value={column.id}>{column.name}</option>)}</select></label>
          <label className="field">Assignee<select name="assignee" defaultValue={issue?.assignee || ''}><option value="">Unassigned</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
          <label className="field">Issue type<select name="type" defaultValue={issue?.type || 'Task'}>{types.map((type) => <option key={type}>{type}</option>)}</select></label>
          <label className="field">Priority<select name="priority" defaultValue={issue?.priority || 'Medium'}>{priorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label>
          <label className="field">Label<input name="label" maxLength={30} defaultValue={issue?.label} placeholder="Add a label" /></label>
          <label className="field">Due date<input name="dueDate" type="date" defaultValue={issue?.dueDate} /></label>
        </div>
        <footer className="dialog-footer">
          {issue && <button type="button" className="icon-button danger-text delete-issue" aria-label="Delete issue" title="Delete issue" onClick={() => setConfirmDelete(true)}><Trash2 size={17} /></button>}
          <button type="button" className="button secondary" onClick={onClose}>Cancel</button>
          <button type="submit" className="button primary">{issue ? 'Save changes' : 'Create issue'}</button>
        </footer>
      </form>
    </Modal>
  )
}

export function NameDialog({ title, label, value, onClose, onSave }) {
  const [error, setError] = useState('')
  return (
    <Modal title={title} onClose={onClose}>
      <form onSubmit={(event) => {
        event.preventDefault()
        const name = String(new FormData(event.currentTarget).get('name')).trim()
        const problem = name ? onSave(name) : `Enter a ${label.toLowerCase()}.`
        if (problem) setError(problem)
      }}>
        <div className="dialog-body">
          <label className="field">{label}<input name="name" maxLength={42} required autoFocus defaultValue={value} onChange={() => setError('')} aria-invalid={Boolean(error)} aria-describedby={error ? 'name-error' : undefined} /></label>
          {error && <p className="field-error" id="name-error" role="alert">{error}</p>}
        </div>
        <footer className="dialog-footer"><button type="button" className="button secondary" onClick={onClose}>Cancel</button><button type="submit" className="button primary">{value ? 'Save changes' : 'Add column'}</button></footer>
      </form>
    </Modal>
  )
}
