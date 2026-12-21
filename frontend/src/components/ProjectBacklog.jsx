import { useState } from 'react'
import { CalendarRange, Check, ListTodo, Play, Plus } from 'lucide-react'
import { issueKey } from '../services/workspaceStore.js'

export default function ProjectBacklog({ issues, sprints, columns, projectKey, canManage, locked, onOpen, onAssign, onCreateSprint, onChangeSprint }) {
  const [creating, setCreating] = useState(false)
  const [error, setError] = useState('')
  const active = sprints.find((sprint) => sprint.state === 'active')
  const available = sprints.filter((sprint) => sprint.state !== 'completed')
  const groups = [...sprints.filter((sprint) => sprint.state === 'active'), ...sprints.filter((sprint) => sprint.state === 'planned'),
    ...sprints.filter((sprint) => sprint.state === 'completed'), { id: '', name: 'Backlog', state: 'backlog' }]

  async function act(operation) {
    setError('')
    const problem = await operation()
    if (problem) setError(problem)
    return !problem
  }

  return <div className="backlog-view">
    <header className="backlog-header"><div><h2>Backlog and sprints</h2><span className="view-count">{issues.length} issues</span></div>{canManage && !locked && <button type="button" className="button secondary" onClick={() => setCreating(!creating)}><Plus size={16} /> New sprint</button>}</header>
    {creating && <form className="sprint-create" onSubmit={async (event) => {
      event.preventDefault()
      const form = event.currentTarget
      const fields = Object.fromEntries(new FormData(form))
      if (await act(() => onCreateSprint(fields))) setCreating(false)
    }}>
      <label className="field">Sprint name<input name="name" required maxLength={60} autoFocus /></label>
      <label className="field">Starts<input name="startDate" type="date" required /></label>
      <label className="field">Ends<input name="endDate" type="date" required /></label>
      <button type="submit" className="button primary">Create sprint</button>
    </form>}
    {error && <p role="alert" className="field-error">{error}</p>}
    {groups.map((group) => {
      const groupIssues = issues.filter((issue) => (issue.sprintId || '') === group.id)
      return <section className="backlog-group" key={group.id || 'backlog'}>
        <header className="backlog-group-header"><span className="backlog-group-icon">{group.id ? <CalendarRange size={17} /> : <ListTodo size={17} />}</span><div><h3>{group.name}</h3>{group.id && <span>{group.startDate} to {group.endDate}</span>}</div><span className={`sprint-state ${group.state}`}>{group.state}</span><strong>{groupIssues.length}</strong>
          {canManage && !locked && group.state === 'planned' && <button type="button" className="button secondary" disabled={Boolean(active)} title={active ? 'Complete the active sprint first' : undefined} onClick={() => act(() => onChangeSprint(group.id, 'active'))}><Play size={14} /> Start</button>}
          {canManage && !locked && group.state === 'active' && <button type="button" className="button secondary" onClick={() => act(() => onChangeSprint(group.id, 'completed'))}><Check size={14} /> Complete</button>}
        </header>
        <div className="backlog-issues">{groupIssues.map((issue) => <div className="backlog-issue" key={issue.id}>
          <button type="button" className="backlog-issue-open" onClick={() => onOpen(issue.id)}><span className="table-key">{issueKey(issue, projectKey)}</span><strong>{issue.title}</strong><span className="muted">{columns.find((column) => column.id === issue.columnId)?.name}</span></button>
          {!locked && <select aria-label={`Sprint for ${issueKey(issue, projectKey)}`} value={issue.sprintId || ''} onChange={(event) => act(() => onAssign(issue.id, event.target.value))}>
            <option value="">Backlog</option>{available.map((sprint) => <option key={sprint.id} value={sprint.id}>{sprint.name}</option>)}
            {group.state === 'completed' && <option value={group.id}>{group.name}</option>}
          </select>}
        </div>)}{!groupIssues.length && <p className="muted backlog-empty">No issues here.</p>}</div>
      </section>
    })}
  </div>
}
