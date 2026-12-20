import { useEffect, useState } from 'react'
import { ArrowUpRight, CalendarDays, ClipboardList, RefreshCw } from 'lucide-react'
import { apiRequest } from '../services/projectApi.js'
import { groupMyWork } from '../services/myWork.js'
import { issueKey } from '../services/workspaceStore.js'

const formatDate = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' })

export default function MyWork({ query, onOpen, onAccessChanged, disabled }) {
  const [items, setItems] = useState(null)
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(true)
  const [reload, setReload] = useState(0)
  const [projectFilter, setProjectFilter] = useState('')
  const [today, setToday] = useState(() => new Date().toLocaleDateString('sv-SE'))

  useEffect(() => {
    const controller = new AbortController()
    let pending = false
    async function refresh() {
      if (pending || document.hidden) return
      pending = true
      setLoading(true)
      try {
        const data = await apiRequest('projects/mine', { signal: controller.signal })
        if (controller.signal.aborted) return
        setItems(data.items)
        setToday(new Date().toLocaleDateString('sv-SE'))
        setError('')
      } catch (problem) {
        if (controller.signal.aborted) return
        if (problem.status === 401) onAccessChanged()
        else setError(problem.message)
      } finally {
        pending = false
        if (!controller.signal.aborted) setLoading(false)
      }
    }
    refresh()
    const interval = setInterval(refresh, 30000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [reload, onAccessChanged])

  const projects = [...new Map(items?.map(({ project }) => [project.id, project])).values()]
    .sort((a, b) => a.name.localeCompare(b.name))
  const selected = projects.some(({ id }) => id === projectFilter) ? projectFilter : ''
  const term = query.trim().toLowerCase()
  const visible = (items ?? []).filter((item) => (!selected || selected === item.project.id) &&
    (!term || [item.title, issueKey(item, item.project.key), item.project.name, item.status, item.priority].some((value) => value.toLowerCase().includes(term))))
  const groups = groupMyWork(visible, today)

  return <div className="my-work">
    <div className="view-toolbar">
      <div className="view-heading"><h2>Assigned to me</h2>{items && <span className="view-count">{visible.length} {visible.length === 1 ? 'issue' : 'issues'}</span>}</div>
      <div className="my-work-actions">
        {projects.length > 1 && <select aria-label="Filter by project" value={selected} onChange={(event) => setProjectFilter(event.target.value)}>
          <option value="">All projects</option>
          {projects.map((project) => <option key={project.id} value={project.id}>{project.name} ({project.key})</option>)}
        </select>}
        <button type="button" className="icon-button outlined" aria-label="Refresh My Work" title="Refresh My Work" disabled={loading} onClick={() => setReload((value) => value + 1)}><RefreshCw size={16} /></button>
      </div>
    </div>
    {error && <div role="alert" className="storage-warning">{error}</div>}
    {!items && loading && <div className="empty-view" role="status">Loading assigned issues...</div>}
    {items && !visible.length && <div className="empty-view"><ClipboardList size={25} aria-hidden="true" /><h3>{items.length ? 'No matching issues' : 'No issues assigned to you'}</h3></div>}
    {groups.filter(({ issues }) => issues.length).map(({ name, issues }) => <section className="my-work-group" key={name} aria-label={name}>
      <h3>{name} <span className="view-count">{issues.length}</span></h3>
      <ul>{issues.map((item) => <li key={`${item.project.id}:${item.id}`}>
        <button type="button" className="my-work-row" disabled={disabled} onClick={() => onOpen(item.project.id, item.id)}>
          <span className="my-work-issue"><span className="muted">{issueKey(item, item.project.key)}</span><strong>{item.title}</strong><span className="muted">{item.project.name}</span></span>
          <span className="my-work-status">{item.status}</span>
          <span className="my-work-priority">{item.priority}</span>
          <span className={`my-work-date${name === 'Overdue' ? ' danger-text' : ''}`}>{item.dueDate ? <><CalendarDays size={14} aria-hidden="true" /><time dateTime={item.dueDate}>{item.dueDate === today && !item.completed ? 'Today' : formatDate.format(new Date(item.dueDate))}</time></> : 'No due date'}</span>
          <ArrowUpRight size={15} aria-hidden="true" className="my-work-open" />
        </button>
      </li>)}</ul>
    </section>)}
  </div>
}
