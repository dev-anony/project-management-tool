import { useEffect, useRef, useState } from 'react'
import { arrayMove } from '@dnd-kit/sortable'
import { ChartNoAxesColumnIncreasing, Check, ChevronDown, ChevronRight, Command, Ellipsis, Kanban, LayoutGrid, List, Menu, Plus, Search, SlidersHorizontal, Sparkles, X } from 'lucide-react'
import WorkspaceBoard, { IssueList, WorkspaceSummary } from '../components/WorkspaceBoard.jsx'
import { IssueDialog, NameDialog } from '../components/WorkspaceDialogs.jsx'
import { fetchWorkspace, issueKey, loadWorkspace, moveIssue, people, priorities, putWorkspace, saveWorkspace, types } from '../services/workspaceStore.js'

const tabs = [
  { name: 'Board', Icon: Kanban },
  { name: 'List', Icon: List },
  { name: 'Summary', Icon: ChartNoAxesColumnIncreasing },
]

function ProjectMark() {
  return <span className="project-mark" aria-hidden="true"><LayoutGrid size={19} strokeWidth={2.1} /></span>
}

export default function Workspace() {
  const [workspace, setWorkspace] = useState(loadWorkspace)
  const [connection, setConnection] = useState({ state: 'loading', message: '' })
  const [reloadKey, setReloadKey] = useState(0)
  const revision = useRef(null)
  const saving = useRef(false)
  const [view, setView] = useState('Board')
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState({ type: '', priority: '', assignee: '' })
  const [menu, setMenu] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [mobileNav, setMobileNav] = useState(false)
  const searchRef = useRef(null)
  const { name, columns, issues } = workspace
  const busy = connection.state === 'saving'
  const locked = busy || connection.state === 'loading' || connection.state === 'offline' || connection.state === 'conflict'
  const filterCount = Object.values(filters).filter(Boolean).length
  const term = query.trim().toLowerCase()
  const isPersonal = view === 'For you'
  const visibleIssues = issues.filter((issue) => {
    const matchesSearch = !term || [issueKey(issue), issue.title, issue.label, issue.description, people.find((person) => person.id === issue.assignee)?.name].some((text) => text?.toLowerCase().includes(term))
    return matchesSearch && (!filters.type || filters.type === issue.type) && (!filters.priority || filters.priority === issue.priority) && (!filters.assignee || filters.assignee === (issue.assignee || 'unassigned')) && (!isPersonal || issue.assignee === 'maya')
  })

  useEffect(() => {
    const controller = new AbortController()
    fetchWorkspace(controller.signal).then((snapshot) => {
      if (controller.signal.aborted) return
      revision.current = snapshot.revision
      setWorkspace(snapshot.workspace)
      saveWorkspace(snapshot.workspace)
      setConnection({ state: 'connected', message: '' })
    }).catch(() => {
      if (!controller.signal.aborted) setConnection({ state: 'offline', message: 'Could not load the server board. Showing a read-only copy.' })
    })
    return () => controller.abort()
  }, [reloadKey])

  useEffect(() => {
    function shortcuts(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
        event.preventDefault()
        searchRef.current?.focus()
      }
      if (event.key === 'Escape') {
        setMenu(null)
        setMobileNav(false)
      }
    }
    function dismiss(event) {
      if (!event.target.closest('.popover-anchor')) setMenu(null)
    }
    window.addEventListener('keydown', shortcuts)
    window.addEventListener('pointerdown', dismiss)
    return () => {
      window.removeEventListener('keydown', shortcuts)
      window.removeEventListener('pointerdown', dismiss)
    }
  }, [])

  function refresh() {
    revision.current = null
    setConnection({ state: 'loading', message: '' })
    setDialog(null)
    setReloadKey((key) => key + 1)
  }

  async function commit(next) {
    if (saving.current) return 'A save is already in progress.'
    if (revision.current === null) return 'Reload the server board before making changes.'
    saving.current = true
    setConnection({ state: 'saving', message: '' })
    try {
      const snapshot = await putWorkspace(next, revision.current)
      revision.current = snapshot.revision
      setWorkspace(snapshot.workspace)
      saveWorkspace(snapshot.workspace)
      setConnection({ state: 'connected', message: '' })
      return ''
    } catch (error) {
      const conflict = error.status === 409
      if (conflict) revision.current = null
      const message = error.status ? error.message : 'Could not save to the server. Try again.'
      setConnection({ state: conflict ? 'conflict' : 'error', message })
      return message
    } finally {
      saving.current = false
    }
  }

  function navigate(next) {
    if (isPersonal !== (next === 'For you')) {
      setFilters({ type: '', priority: '', assignee: '' })
      setQuery('')
    }
    setView(next)
    setMenu(null)
    setMobileNav(false)
  }

  function openDialog(next) {
    setMenu(null)
    setDialog(next)
  }

  const openIssue = (id) => openDialog({ type: 'issue', id })
  const createIssue = (columnId) => openDialog({ type: 'issue', columnId })
  const closeDialog = () => setDialog(null)

  async function saveAndClose(next) {
    const problem = await commit(next)
    if (!problem) closeDialog()
    return problem
  }

  function saveIssue(fields, id) {
    if (id) {
      const old = issues.find((issue) => issue.id === id)
      if (!old) return 'This issue no longer exists.'
      const updated = issues.map((issue) => issue.id === id ? { ...issue, ...fields } : issue)
      return saveAndClose({ ...workspace, issues: old.columnId === fields.columnId ? updated : moveIssue(updated, id, fields.columnId) })
    } else {
      const number = workspace.nextIssue
      return saveAndClose({ ...workspace, nextIssue: number + 1, issues: [...issues, { ...fields, number, id: `issue-${number}` }] })
    }
  }

  function columnAction(action, id) {
    setMenu(null)
    if (action === 'rename') {
      setDialog({ type: 'renameColumn', id })
      return
    }
    if (action === 'delete') {
      if (columns.length > 1 && !issues.some((issue) => issue.columnId === id)) commit({ ...workspace, columns: columns.filter((column) => column.id !== id) })
      return
    }
    const index = columns.findIndex((column) => column.id === id)
    const other = index + (action === 'left' ? -1 : 1)
    if (index < 0 || other < 0 || other >= columns.length) return
    reorderColumn(id, columns[other].id)
  }

  function reorderColumn(id, targetId) {
    const from = columns.findIndex((column) => column.id === id)
    const to = columns.findIndex((column) => column.id === targetId)
    if (from >= 0 && to >= 0 && from !== to) commit({ ...workspace, columns: arrayMove(columns, from, to) })
  }

  function saveColumn(value) {
    if (columns.some((column) => column.id !== dialog.id && column.name.toLowerCase() === value.toLowerCase())) return 'A column with this name already exists.'
    const next = dialog.id
      ? columns.map((column) => column.id === dialog.id ? { ...column, name: value } : column)
      : [...columns, { id: `column-${crypto.randomUUID()}`, name: value, tone: ['neutral', 'blue', 'violet', 'amber'][columns.length % 4] }]
    return saveAndClose({ ...workspace, columns: next })
  }

  return (
    <div className="workspace-shell">
      <header className="topbar">
        <div className="brand-block">
          <button type="button" className="icon-button mobile-menu" aria-label="Toggle navigation" aria-expanded={mobileNav} onClick={() => setMobileNav(!mobileNav)}><Menu size={20} /></button>
          <button type="button" className="wordmark" onClick={() => navigate('Board')} aria-label="Stride home"><img src="/stride.svg" width="32" height="32" alt="" />stride<span>.</span></button>
        </div>
        <div className="topbar-main">
          <div className="global-search">
            <Search size={17} aria-hidden="true" />
            <input ref={searchRef} type="search" aria-label="Search issues" placeholder="Search issues..." value={query} onChange={(event) => setQuery(event.target.value)} />
            {query ? <button type="button" className="icon-button search-clear" aria-label="Clear search" onClick={() => { setQuery(''); searchRef.current?.focus() }}><X size={14} /></button> : <span className="search-shortcut" aria-hidden="true"><Command size={12} /> K</span>}
          </div>
          <div className="topbar-actions">
            <button type="button" className="button primary top-create" disabled={locked} onClick={() => createIssue()} aria-label="Create issue"><Plus size={17} /><span>Create</span></button>
            <span className="top-divider" />
            <div className="popover-anchor">
              <button type="button" className="avatar profile lavender" title="Maya Chen" aria-label="Account: Maya Chen" aria-expanded={menu === 'profile'} onClick={() => setMenu(menu === 'profile' ? null : 'profile')}>MC</button>
              {menu === 'profile' && <div className="popover profile-popover"><div><strong>Maya Chen</strong><span>Demo profile</span></div><button type="button" onClick={() => navigate('For you')}><Sparkles size={16} /> My issues</button></div>}
            </div>
          </div>
        </div>
      </header>

      {mobileNav && <button type="button" className="nav-scrim" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
      <aside className={`sidebar${mobileNav ? ' sidebar-open' : ''}`} aria-label="Workspace navigation">
        <div className="sidebar-main">
          <div className="sidebar-label">Workspace</div>
          <button type="button" className={`nav-item${isPersonal ? ' selected' : ''}`} aria-current={isPersonal ? 'page' : undefined} onClick={() => navigate('For you')}><Sparkles size={17} /> For you</button>
          <div className="sidebar-label projects-label">Projects</div>
          <button type="button" className={`nav-item project-nav${!isPersonal ? ' selected' : ''}`} aria-current={!isPersonal ? 'page' : undefined} onClick={() => navigate('Board')}><ProjectMark /><span>{name}</span><ChevronRight className="nav-chevron" size={15} /></button>
        </div>
        <div className="sidebar-footer"><div className="local-mark" aria-hidden="true"><LayoutGrid size={15} /></div><div><strong>Studio workspace</strong><span>{connection.state === 'saving' ? 'Saving...' : connection.state === 'loading' ? 'Connecting...' : connection.state === 'connected' ? 'Server connected' : 'Not synced'}</span></div></div>
      </aside>

      <main className="workspace-main">
        <div className="workspace-header">
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={13} />{isPersonal ? <span>For you</span> : <><span>Projects</span><ChevronRight size={13} /><span>{name}</span></>}</div>
          <div className="project-heading">
            {isPersonal ? <span className="project-mark"><Sparkles size={22} /></span> : <ProjectMark />}
            <div className="project-heading-text"><h1>{isPersonal ? 'For you' : name}</h1><p>{isPersonal ? 'Maya Chen' : 'Software project'}</p></div>
            {!isPersonal && <div className="popover-anchor project-options">
              <button type="button" className="icon-button outlined" disabled={locked} aria-label="Project actions" title="Project actions" aria-expanded={menu === 'project'} onClick={() => setMenu(menu === 'project' ? null : 'project')}><Ellipsis size={20} /></button>
              {menu === 'project' && <div className="popover"><button type="button" onClick={() => openDialog({ type: 'renameProject' })}>Rename project</button></div>}
            </div>}
          </div>
        </div>
        {!isPersonal && <nav className="project-tabs" aria-label="Project views">{tabs.map((tab) => <button type="button" key={tab.name} className={view === tab.name ? 'tab active' : 'tab'} aria-current={view === tab.name ? 'page' : undefined} onClick={() => navigate(tab.name)}><tab.Icon size={17} />{tab.name}</button>)}</nav>}

        <div className="view-content">
          <div className="view-toolbar">
            <div className="view-heading"><h2>{isPersonal ? 'Assigned to me' : view === 'Board' ? 'Project board' : view === 'List' ? 'All issues' : 'Project summary'}</h2><span className="view-count">{visibleIssues.length} {visibleIssues.length === 1 ? 'issue' : 'issues'}</span></div>
            <div className="toolbar-actions">
              <div className="team-avatars" aria-label="Project team">{people.map((person) => <button key={person.id} type="button" className={`avatar ${person.tone}`} title={`Filter by ${person.name}`} aria-label={`Filter by ${person.name}`} aria-pressed={filters.assignee === person.id} onClick={() => setFilters({ ...filters, assignee: filters.assignee === person.id ? '' : person.id })} disabled={isPersonal && person.id !== 'maya'}>{person.initials}</button>)}</div>
              <div className="popover-anchor">
                <button type="button" className={`button secondary filter-button${filterCount ? ' filtering' : ''}`} aria-expanded={menu === 'filters'} onClick={() => setMenu(menu === 'filters' ? null : 'filters')}><SlidersHorizontal size={16} /> Filter{filterCount ? <span className="filter-count">{filterCount}</span> : <ChevronDown size={13} />}</button>
                {menu === 'filters' && <div className="popover filter-popover">
                  <div className="filter-header"><strong>Filters</strong><button type="button" className="text-button" disabled={!filterCount} onClick={() => setFilters({ type: '', priority: '', assignee: '' })}>Clear all</button></div>
                  <label className="field">Issue type<select value={filters.type} onChange={(event) => setFilters({ ...filters, type: event.target.value })}><option value="">Any type</option>{types.map((type) => <option key={type}>{type}</option>)}</select></label>
                  <label className="field">Priority<select value={filters.priority} onChange={(event) => setFilters({ ...filters, priority: event.target.value })}><option value="">Any priority</option>{priorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label>
                  {!isPersonal && <label className="field">Assignee<select value={filters.assignee} onChange={(event) => setFilters({ ...filters, assignee: event.target.value })}><option value="">Anyone</option><option value="unassigned">Unassigned</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>}
                  <button type="button" className="button primary filter-done" onClick={() => setMenu(null)}><Check size={15} /> Done</button>
                </div>}
              </div>
            </div>
          </div>
          {connection.message && <div className="storage-warning" role="status">{connection.message} {['offline', 'conflict'].includes(connection.state) && <button type="button" className="text-button" onClick={refresh}>Reload server board</button>}</div>}
          {view === 'Board' ? <WorkspaceBoard columns={columns} issues={visibleIssues} allIssues={issues} locked={locked} onOpen={openIssue} onCreate={createIssue} onMove={(id, columnId, beforeId) => commit({ ...workspace, issues: moveIssue(issues, id, columnId, beforeId) })} onReorderColumn={reorderColumn} onAdd={() => openDialog({ type: 'addColumn' })} onColumnAction={columnAction} menu={menu} setMenu={setMenu} /> : view === 'Summary' ? <WorkspaceSummary columns={columns} issues={visibleIssues} onOpen={openIssue} /> : <IssueList columns={columns} issues={visibleIssues} onOpen={openIssue} />}
        </div>
      </main>
      {dialog?.type === 'issue' && <IssueDialog issue={issues.find((issue) => issue.id === dialog.id)} columnId={dialog.columnId} columns={columns} busy={busy} locked={locked} onClose={closeDialog} onSave={saveIssue} onDelete={(id) => saveAndClose({ ...workspace, issues: issues.filter((issue) => issue.id !== id) })} />}
      {(dialog?.type === 'addColumn' || dialog?.type === 'renameColumn') && <NameDialog title={dialog.id ? 'Rename column' : 'Add column'} label="Column name" value={columns.find((column) => column.id === dialog.id)?.name} busy={busy} locked={locked} onClose={closeDialog} onSave={saveColumn} />}
      {dialog?.type === 'renameProject' && <NameDialog title="Rename project" label="Project name" value={name} busy={busy} locked={locked} onClose={closeDialog} onSave={(value) => saveAndClose({ ...workspace, name: value })} />}
    </div>
  )
}
