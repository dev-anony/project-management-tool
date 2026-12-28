import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { arrayMove } from '@dnd-kit/sortable'
import { Archive, ArchiveRestore, ChartNoAxesColumnIncreasing, Check, ChevronDown, ChevronRight, CircleAlert, Command, Ellipsis, Kanban, LayoutGrid, List, ListTodo, LoaderCircle, LogOut, Menu, Palette, Plus, Search, SlidersHorizontal, Sparkles, Users, X } from 'lucide-react'
import WorkspaceBoard, { IssueList, WorkspaceInsights } from '../components/WorkspaceBoard.jsx'
import { BackgroundDialog, ColumnDialog, CreateProjectDialog, IssueDialog, NameDialog, ProjectArchiveDialog } from '../components/WorkspaceDialogs.jsx'
import ProjectPeople from '../components/ProjectPeople.jsx'
import ProjectBacklog from '../components/ProjectBacklog.jsx'
import SavedViews from '../components/SavedViews.jsx'
import MyWork from '../components/MyWork.jsx'
import NotificationInbox from '../components/NotificationInbox.jsx'
import ThemeToggle from '../components/ThemeToggle.jsx'
import { fetchWorkspace, issueKey, moveIssue, priorities, putWorkspace, rebaseIssueMove, types } from '../services/workspaceStore.js'
import { apiRequest, presentPerson, roleLabels } from '../services/projectApi.js'
import { projectBackground } from '../services/projectBackground.js'
import { columnTones } from '../services/columnTones.js'

const tabs = [
  { name: 'Board', Icon: Kanban },
  { name: 'Backlog', Icon: ListTodo },
  { name: 'List', Icon: List },
  { name: 'Insights', Icon: ChartNoAxesColumnIncreasing },
  { name: 'People', Icon: Users },
]

function ProjectMark() {
  return <span className="project-mark" aria-hidden="true"><LayoutGrid size={19} strokeWidth={2.1} /></span>
}

const emptyColumns = []
const emptyIssues = []
const emptySprints = []

export default function Workspace({ user, project, projects, initialIssueId, onInitialIssueHandled, onProjectSelect, onProjectCreated, onProjectChanged, onAccessChanged, onSignOut, signingOut, sessionError }) {
  const [workspace, setWorkspace] = useState(null)
  const [people, setPeople] = useState([])
  const [connection, setConnection] = useState({ state: 'loading', message: '' })
  const [reloadKey, setReloadKey] = useState(0)
  const revision = useRef(null)
  const saving = useRef(false)
  const liveRequest = useRef(null)
  const [announcedRevision, setAnnouncedRevision] = useState(0)
  const [commentRevision, setCommentRevision] = useState(0)
  const [liveConnected, setLiveConnected] = useState(false)
  const [dragging, setDragging] = useState(false)
  const [view, setView] = useState('Board')
  const [boardScope, setBoardScope] = useState('all')
  const [query, setQuery] = useState('')
  const [filters, setFilters] = useState({ type: '', priority: '', assignee: '' })
  const [menu, setMenu] = useState(null)
  const [profileMembership, setProfileMembership] = useState(null)
  const [dialog, setDialog] = useState(null)
  const [mobileNav, setMobileNav] = useState(false)
  const searchRef = useRef(null)
  const { id: projectId, key: projectKey, role } = project ?? {}
  const name = workspace?.name ?? project?.name ?? 'Projects'
  const columns = workspace?.columns ?? emptyColumns
  const issues = workspace?.issues ?? emptyIssues
  const sprints = workspace?.sprints ?? emptySprints
  const activeSprint = sprints.find((sprint) => sprint.state === 'active')
  const busy = connection.state === 'saving'
  const canManage = role === 'admin'
  const archived = Boolean(project?.archived)
  const locked = archived || role === 'viewer' || signingOut || busy || connection.state === 'loading' || connection.state === 'offline' || connection.state === 'conflict'
  const filterCount = Object.values(filters).filter(Boolean).length
  const term = query.trim().toLowerCase()
  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people])
  const isPersonal = view === 'My Work'
  const profileProject = !isPersonal && profileMembership?.id === projectId ? profileMembership : null
  const profileRole = roleLabels[profileProject?.role]
  const isPeople = view === 'People' && canManage
  const visibleIssues = useMemo(() => issues.filter((issue) => {
    const matchesSearch = !term || [issueKey(issue, projectKey), issue.title, issue.label, issue.description, peopleById.get(issue.assignee)?.name].some((text) => text?.toLowerCase().includes(term))
    return matchesSearch && (!filters.type || filters.type === issue.type) && (!filters.priority || filters.priority === issue.priority) && (!filters.assignee || filters.assignee === (issue.assignee || 'unassigned'))
  }), [issues, term, projectKey, peopleById, filters.type, filters.priority, filters.assignee])
  const boardIssues = useMemo(() => boardScope === 'active' && activeSprint ? visibleIssues.filter((issue) => issue.sprintId === activeSprint.id) : visibleIssues, [boardScope, activeSprint, visibleIssues])

  const applySnapshot = useCallback((snapshot) => {
    revision.current = snapshot.revision
    setWorkspace(snapshot.workspace)
    setPeople(snapshot.people.map(presentPerson))
    onProjectChanged(projectId, snapshot.workspace.name, snapshot.role, snapshot.archived)
    if (snapshot.role !== 'admin') setView((current) => current === 'People' ? 'Board' : current)
  }, [projectId, onProjectChanged])

  const incomingIssue = initialIssueId && issues.find((issue) => issue.id === initialIssueId)
  const activeDialog = dialog ?? (incomingIssue ? { type: 'issue', id: incomingIssue.id } : null)
  const missingIssue = initialIssueId && connection.state === 'connected' && !incomingIssue

  useEffect(() => {
    if (!projectId) return
    const controller = new AbortController()
    fetchWorkspace(projectId, controller.signal).then((snapshot) => {
      if (controller.signal.aborted) return
      applySnapshot(snapshot)
      setConnection({ state: 'connected', message: '' })
    }).catch((error) => {
      if (controller.signal.aborted) return
      if ([401, 403].includes(error.status)) onAccessChanged()
      else setConnection({ state: 'offline', message: 'Could not load the server board.' })
    })
    return () => controller.abort()
  }, [projectId, reloadKey, applySnapshot, onAccessChanged])

  useEffect(() => {
    if (!projectId) return
    const stream = new EventSource(`/api/projects/${encodeURIComponent(projectId)}/events`)
    stream.addEventListener('workspace', (event) => {
      const next = Number(event.data)
      if (!Number.isSafeInteger(next) || next < 1) return
      setLiveConnected(true)
      setAnnouncedRevision((previous) => Math.max(previous, next))
    })
    stream.addEventListener('comments', (event) => {
      const next = Number(event.data)
      if (Number.isSafeInteger(next) && next > 0) setCommentRevision((previous) => Math.max(previous, next))
    })
    stream.addEventListener('access-changed', () => {
      stream.close()
      onAccessChanged()
    })
    stream.onerror = () => setLiveConnected(false)
    return () => stream.close()
  }, [projectId, onAccessChanged])

  // Keep a drag or open editor on its original revision so a stale save is rejected.
  const canSync = !activeDialog && !dragging && !signingOut && ['connected', 'error'].includes(connection.state)
  useEffect(() => {
    if (!projectId || !canSync || revision.current === null || announcedRevision <= revision.current) return
    const controller = new AbortController()
    liveRequest.current = controller
    let retry
    async function sync() {
      try {
        const snapshot = await fetchWorkspace(projectId, controller.signal)
        if (controller.signal.aborted || saving.current) return
        if (snapshot.revision > revision.current) applySnapshot(snapshot)
        if (snapshot.revision < announcedRevision) retry = setTimeout(sync, 3000)
      } catch (error) {
        if (controller.signal.aborted) return
        if ([401, 403].includes(error.status)) onAccessChanged()
        else retry = setTimeout(sync, 3000)
      }
    }
    sync()
    return () => {
      controller.abort()
      clearTimeout(retry)
      liveRequest.current = null
    }
  }, [projectId, canSync, announcedRevision, applySnapshot, onAccessChanged])

  useEffect(() => {
    if (menu !== 'profile' || !projectId || isPersonal) return
    const controller = new AbortController()
    apiRequest('projects', { signal: controller.signal }).then(({ projects: memberships }) => {
      if (!controller.signal.aborted) {
        setProfileMembership(memberships.find((entry) => entry.id === projectId) ?? null)
      }
    }).catch((error) => {
      if (!controller.signal.aborted && error.status === 401) onAccessChanged()
    })
    return () => controller.abort()
  }, [menu, projectId, isPersonal, onAccessChanged])

  useEffect(() => {
    function shortcuts(event) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !document.querySelector('dialog[open]')) {
        event.preventDefault()
        if (searchRef.current && !searchRef.current.closest('[hidden]')) searchRef.current.focus()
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
    liveRequest.current?.abort()
    revision.current = null
    setConnection({ state: 'loading', message: '' })
    setDialog(null)
    setReloadKey((key) => key + 1)
  }

  async function commit(next, { optimistic = false, rebase } = {}) {
    if (saving.current) return 'A save is already in progress.'
    if (revision.current === null) return 'Reload the server board before making changes.'
    liveRequest.current?.abort()
    saving.current = true
    const previous = workspace
    if (optimistic) setWorkspace(next)
    setConnection({ state: 'saving', message: '' })
    try {
      const snapshot = await putWorkspace(projectId, next, revision.current)
      revision.current = snapshot.revision
      setWorkspace(snapshot.workspace)
      if (snapshot.workspace.name !== name) onProjectChanged(projectId, snapshot.workspace.name, role)
      setConnection({ state: 'connected', message: '' })
      return ''
    } catch (error) {
      let problem = error
      const hadConflict = error.status === 409
      if (error.status === 409 && rebase) {
        try {
          const latest = await fetchWorkspace(projectId)
          const rebased = rebase(previous, latest.workspace)
          if (rebased) {
            const saved = await putWorkspace(projectId, rebased, latest.revision)
            revision.current = saved.revision
            setWorkspace(saved.workspace)
            setPeople(latest.people.map(presentPerson))
            onProjectChanged(projectId, saved.workspace.name, latest.role, latest.archived)
            setConnection({ state: 'connected', message: '' })
            return ''
          }
          applySnapshot(latest)
          setConnection({ state: 'error', message: 'This issue changed while you moved it. Review the latest board and try again.' })
          return 'This issue changed while you moved it.'
        } catch (retryError) {
          problem = retryError
        }
      }
      if (optimistic) setWorkspace(previous)
      if (problem.status === 401) onAccessChanged()
      const needsRefresh = hadConflict || [403, 409].includes(problem.status)
      if (needsRefresh) revision.current = null
      const message = problem.status ? problem.message : 'Could not save to the server. Try again.'
      setConnection({ state: needsRefresh ? 'conflict' : 'error', message })
      return message
    } finally {
      saving.current = false
    }
  }

  function navigate(next) {
    setDragging(false)
    if (next === 'Backlog') setFilters({ type: '', priority: '', assignee: '' })
    if (isPersonal !== (next === 'My Work')) {
      setFilters({ type: '', priority: '', assignee: '' })
      setQuery('')
    }
    setView(next)
    setMenu(null)
    setMobileNav(false)
  }

  function openDialog(next) {
    liveRequest.current?.abort()
    setMenu(null)
    setDialog(next)
  }

  function trackDrag(active) {
    if (active) liveRequest.current?.abort()
    setDragging(active)
  }

  const openIssue = (id) => openDialog({ type: 'issue', id })
  const createIssue = (columnId) => openDialog({ type: 'issue', columnId, sprintId: view === 'Board' && boardScope === 'active' ? activeSprint?.id : '' })
  const closeDialog = () => { setDialog(null); onInitialIssueHandled() }

  function openProjectIssue(id, issueId) {
    if (id === projectId && issues.some((issue) => issue.id === issueId)) {
      navigate('Board')
      openIssue(issueId)
    } else {
      if (id === projectId) navigate('Board')
      onProjectSelect(id, issueId)
      if (id === projectId) refresh()
    }
  }

  function toggleProfile() {
    setProfileMembership(null)
    setMenu(menu === 'profile' ? null : 'profile')
  }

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

  function createSubtask(parentId, title) {
    const parent = issues.find((issue) => issue.id === parentId && !issue.parentId)
    if (!parent) return 'This parent issue is no longer available.'
    if (!title.trim()) return 'Enter a subtask title.'
    const number = workspace.nextIssue
    const parentSprint = sprints.find((sprint) => sprint.id === parent.sprintId)
    const subtask = {
      id: `issue-${number}`, number, parentId, title: title.trim(), columnId: parent.columnId,
      sprintId: parentSprint?.state === 'completed' ? '' : parent.sprintId || '', type: 'Task', priority: 'Medium', description: '', assignee: '', label: '', dueDate: '', checklist: [],
    }
    return commit({ ...workspace, nextIssue: number + 1, issues: [...issues, subtask] })
  }

  function columnAction(action, id) {
    setMenu(null)
    if (action === 'edit') {
      openDialog({ type: 'editColumn', id })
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

  function moveBoardIssue(id, columnId, beforeId) {
    commit({ ...workspace, issues: moveIssue(issues, id, columnId, beforeId) }, {
      optimistic: true,
      rebase: (previous, latest) => rebaseIssueMove(previous, latest, id, columnId, beforeId),
    })
  }

  function bulkUpdateIssues(ids, field, value) {
    if (!['columnId', 'priority', 'assignee'].includes(field)) return 'Choose a field to change.'
    const selected = new Set(ids)
    if (!selected.size) return 'Select at least one issue.'
    return commit({ ...workspace, issues: issues.map((issue) => selected.has(issue.id) ? { ...issue, [field]: value } : issue) }, { optimistic: true })
  }

  function reorderColumn(id, targetId) {
    const from = columns.findIndex((column) => column.id === id)
    const to = columns.findIndex((column) => column.id === targetId)
    if (from >= 0 && to >= 0 && from !== to) commit({ ...workspace, columns: arrayMove(columns, from, to) }, { optimistic: true })
  }

  function saveColumn({ name, tone, completed }) {
    if (!name) return 'Enter a column name.'
    if (!columnTones.some((option) => option.id === tone)) return 'Choose a column color.'
    if (columns.some((column) => column.id !== dialog.id && column.name.toLowerCase() === name.toLowerCase())) return 'A column with this name already exists.'
    const next = dialog.id
      ? columns.map((column) => column.id === dialog.id ? { ...column, name, tone, completed } : column)
      : [...columns, { id: `column-${crypto.randomUUID()}`, name, tone, completed }]
    return saveAndClose({ ...workspace, columns: next })
  }

  function createSprint({ name: draftName, startDate, endDate }) {
    const sprintName = draftName.trim()
    if (!sprintName || !startDate || !endDate || startDate > endDate) return 'Enter a sprint name and a valid date range.'
    if (sprints.some((sprint) => sprint.name.toLowerCase() === sprintName.toLowerCase())) return 'A sprint with this name already exists.'
    return commit({ ...workspace, sprints: [...sprints, { id: `sprint-${crypto.randomUUID()}`, name: sprintName, startDate, endDate, state: 'planned' }] })
  }

  function changeSprintState(id, state) {
    return commit({ ...workspace, sprints: sprints.map((sprint) => sprint.id === id ? { ...sprint, state } : sprint) })
  }

  function assignSprint(issueId, sprintId) {
    return commit({ ...workspace, issues: issues.map((issue) => issue.id === issueId ? { ...issue, sprintId } : issue) }, { optimistic: true })
  }

  async function changeArchiveState(value) {
    try {
      const result = await apiRequest(`projects/${projectId}/archive`, { method: 'PATCH', body: { archived: value } })
      onProjectChanged(projectId, name, role, result.archived)
      refresh()
      return ''
    } catch (problem) {
      if ([401, 403].includes(problem.status)) onAccessChanged()
      return problem.message
    }
  }

  return (
    <div className="workspace-shell">
      <header className="topbar">
        <div className="brand-block">
          <button type="button" className="icon-button mobile-menu" aria-label="Toggle navigation" aria-expanded={mobileNav} onClick={() => setMobileNav(!mobileNav)}><Menu size={20} /></button>
          <button type="button" className="wordmark" onClick={() => navigate('Board')} aria-label="Laneform home"><img src="/laneform.svg" width="32" height="32" alt="" />Laneform<span>.</span></button>
        </div>
        <div className="topbar-main">
          <div className="global-search" hidden={isPeople || (!isPersonal && !projectId)}>
            <Search size={17} aria-hidden="true" />
            <input ref={searchRef} type="search" aria-label="Search issues" placeholder="Search issues..." value={query} onChange={(event) => setQuery(event.target.value)} />
            {query ? <button type="button" className="icon-button search-clear" aria-label="Clear search" onClick={() => { setQuery(''); searchRef.current?.focus() }}><X size={14} /></button> : <span className="search-shortcut" aria-hidden="true"><Command size={12} /> K</span>}
          </div>
          <div className="topbar-actions">
            {projectId && role !== 'viewer' && <button type="button" className="button primary top-create" disabled={locked} onClick={() => createIssue()} aria-label="Create issue"><Plus size={17} /><span>Create</span></button>}
            <NotificationInbox open={menu === 'notifications'} onToggle={() => setMenu(menu === 'notifications' ? null : 'notifications')} onOpenIssue={openProjectIssue} disabled={busy || signingOut} />
            <ThemeToggle />
            <span className="top-divider" />
            <div className="popover-anchor">
              <button type="button" className={`avatar profile ${user.tone}`} title={user.name} aria-label={`Account: ${user.name}`} aria-expanded={menu === 'profile'} onClick={toggleProfile}>{user.initials}</button>
              {menu === 'profile' && <div className="popover profile-popover"><div><strong>{user.name}</strong><span>{profileRole ? `${profileRole} in ${profileProject.name}` : user.email}</span></div><button type="button" onClick={() => navigate('My Work')}><Sparkles size={16} /> My Work</button><button type="button" disabled={busy || signingOut} onClick={onSignOut}><LogOut size={16} /> Sign out</button></div>}
            </div>
          </div>
        </div>
      </header>

      {mobileNav && <button type="button" className="nav-scrim" aria-label="Close navigation" onClick={() => setMobileNav(false)} />}
      <aside className={`sidebar${mobileNav ? ' sidebar-open' : ''}`} aria-label="Workspace navigation">
        <div className="sidebar-main">
          <div className="sidebar-label">Workspace</div>
          <button type="button" className={`nav-item${isPersonal ? ' selected' : ''}`} aria-current={isPersonal ? 'page' : undefined} onClick={() => navigate('My Work')}><Sparkles size={17} /> My Work</button>
          <div className="sidebar-label projects-label"><span>Projects</span><button type="button" className="icon-button" aria-label="Create project" title="Create project" disabled={busy || signingOut} onClick={() => { setMobileNav(false); openDialog({ type: 'createProject' }) }}><Plus size={16} /></button></div>
          {projects.filter((entry) => !entry.archived).map((entry) => {
            const selected = entry.id === projectId && !isPersonal
            return <button type="button" key={entry.id} title={`${entry.name} (${entry.key})`} className={`nav-item project-nav${selected ? ' selected' : ''}`} aria-current={selected ? 'page' : undefined} disabled={busy || signingOut} onClick={() => { if (entry.id === projectId) navigate('Board'); else onProjectSelect(entry.id) }}><ProjectMark /><span>{entry.name}</span>{selected && <ChevronRight className="nav-chevron" size={15} />}</button>
          })}
          {projects.some((entry) => entry.archived) && <div className="sidebar-label archived-label">Archived</div>}
          {projects.filter((entry) => entry.archived).map((entry) => <button type="button" key={entry.id} title={`${entry.name} (${entry.key})`} className={`nav-item project-nav archived-nav${entry.id === projectId && !isPersonal ? ' selected' : ''}`} aria-current={entry.id === projectId && !isPersonal ? 'page' : undefined} onClick={() => { if (entry.id === projectId) navigate('Board'); else onProjectSelect(entry.id) }}><Archive size={16} /><span>{entry.name}</span></button>)}
        </div>
        <div className="sidebar-footer"><div className="local-mark" aria-hidden="true"><LayoutGrid size={15} /></div><div><strong>Studio workspace</strong><span>{!projectId ? 'No projects' : connection.state === 'saving' ? 'Saving...' : connection.state === 'loading' ? 'Connecting...' : connection.state === 'connected' ? (liveConnected ? 'Live updates on' : 'Live updates offline') : 'Not synced'}</span></div></div>
      </aside>

      <main className="workspace-main" data-project-background={projectId && !isPersonal ? projectBackground(projectId, workspace?.background) : undefined}>
        <div className="workspace-header">
          <div className="breadcrumbs"><span>Workspace</span><ChevronRight size={13} />{isPersonal ? <span>My Work</span> : <><span>Projects</span>{projectId && <><ChevronRight size={13} /><span>{name}</span></>}</>}</div>
          <div className="project-heading">
            {isPersonal ? <span className="project-mark"><Sparkles size={22} /></span> : <ProjectMark />}
            <div className="project-heading-text"><h1>{isPersonal ? 'My Work' : name}</h1>{!isPersonal && projectId && <p>Software project · {projectKey}</p>}</div>
            {!isPersonal && canManage && <div className="popover-anchor project-options">
              <button type="button" className="icon-button outlined" disabled={signingOut || busy || connection.state === 'loading' || connection.state === 'offline'} aria-label="Project actions" title="Project actions" aria-expanded={menu === 'project'} onClick={() => setMenu(menu === 'project' ? null : 'project')}><Ellipsis size={20} /></button>
              {menu === 'project' && <div className="popover">
                {!archived && <button type="button" onClick={() => openDialog({ type: 'renameProject' })}>Rename project</button>}
                {!archived && <button type="button" onClick={() => openDialog({ type: 'background' })}><Palette size={16} /> Project background</button>}
                <button type="button" onClick={() => openDialog({ type: 'archiveProject' })}>{archived ? <ArchiveRestore size={16} /> : <Archive size={16} />}{archived ? 'Restore project' : 'Archive project'}</button>
              </div>}
            </div>}
          </div>
        </div>
        {projectId && !isPersonal && <nav className="project-tabs" aria-label="Project views">{tabs.filter(({ name }) => name !== 'People' || canManage).map((tab) => <button type="button" key={tab.name} className={view === tab.name ? 'tab active' : 'tab'} aria-current={view === tab.name ? 'page' : undefined} onClick={() => navigate(tab.name)}><tab.Icon size={17} />{tab.name}</button>)}</nav>}
        {projectId && !isPersonal && !isPeople && view !== 'Backlog' && <SavedViews key={projectId} projectId={projectId} current={{ view, query, filters, boardScope }} canSave={!archived && !signingOut && !busy} onAccessChanged={onAccessChanged} onApply={(saved) => { setView(saved.view); setQuery(saved.query); setFilters(saved.filters); setBoardScope(saved.boardScope); setMenu(null) }} />}

        {archived && !isPersonal && <div className="archive-banner" role="status"><Archive size={16} /> Archived project - read-only</div>}
        {sessionError && <div className="storage-warning" role="alert">{sessionError}</div>}
        {missingIssue && <div className="storage-warning" role="status">This issue is no longer available. <button className="text-button" type="button" onClick={onInitialIssueHandled}>Dismiss</button></div>}
        {isPersonal ? <MyWork query={query} onOpen={openProjectIssue} onAccessChanged={onAccessChanged} disabled={busy || signingOut} /> : !projectId ? <div className="empty-view"><LayoutGrid size={24} /><h2>No projects yet</h2><button type="button" className="button primary" onClick={() => openDialog({ type: 'createProject' })}><Plus size={16} /> Create project</button></div> : isPeople ? <ProjectPeople projectId={projectId} userId={user.id} disabled={locked} onChange={refresh} onAccessChanged={onAccessChanged} /> : <div className="view-content">
          {view !== 'Backlog' && <div className="view-toolbar">
            <div className="view-heading"><h2>{view === 'Board' ? 'Project board' : view === 'List' ? 'All issues' : 'Board insights'}</h2>{workspace && <span className="view-count">{view === 'Board' ? boardIssues.length : visibleIssues.length} {(view === 'Board' ? boardIssues.length : visibleIssues.length) === 1 ? 'issue' : 'issues'}</span>}{busy ? <span className="save-state" role="status"><LoaderCircle size={14} className="save-spinner" />Saving</span> : ['error', 'offline', 'conflict'].includes(connection.state) ? <span className="save-state failed" role="status"><CircleAlert size={14} />Not saved</span> : null}</div>
            <div className="toolbar-actions">
              {view === 'Board' && activeSprint && <select className="board-scope" aria-label="Board scope" value={boardScope} onChange={(event) => setBoardScope(event.target.value)}><option value="all">All issues</option><option value="active">{activeSprint.name}</option></select>}
              <div className="team-avatars" aria-label="Project team">{people.slice(0, 5).map((person) => <button key={person.id} type="button" className={`avatar ${person.tone}`} title={`Filter by ${person.name}`} aria-label={`Filter by ${person.name}`} aria-pressed={filters.assignee === person.id} onClick={() => setFilters({ ...filters, assignee: filters.assignee === person.id ? '' : person.id })}>{person.initials}</button>)}</div>
              <div className="popover-anchor">
                <button type="button" className={`button secondary filter-button${filterCount ? ' filtering' : ''}`} aria-expanded={menu === 'filters'} onClick={() => setMenu(menu === 'filters' ? null : 'filters')}><SlidersHorizontal size={16} /> Filter{filterCount ? <span className="filter-count">{filterCount}</span> : <ChevronDown size={13} />}</button>
                {menu === 'filters' && <div className="popover filter-popover">
                  <div className="filter-header"><strong>Filters</strong><button type="button" className="text-button" disabled={!filterCount} onClick={() => setFilters({ type: '', priority: '', assignee: '' })}>Clear all</button></div>
                  <label className="field">Issue type<select value={filters.type} onChange={(event) => setFilters({ ...filters, type: event.target.value })}><option value="">Any type</option>{types.map((type) => <option key={type}>{type}</option>)}</select></label>
                  <label className="field">Priority<select value={filters.priority} onChange={(event) => setFilters({ ...filters, priority: event.target.value })}><option value="">Any priority</option>{priorities.map((priority) => <option key={priority}>{priority}</option>)}</select></label>
                  <label className="field">Assignee<select value={filters.assignee} onChange={(event) => setFilters({ ...filters, assignee: event.target.value })}><option value="">Anyone</option><option value="unassigned">Unassigned</option>{people.map((person) => <option key={person.id} value={person.id}>{person.name}</option>)}</select></label>
                  <button type="button" className="button primary filter-done" onClick={() => setMenu(null)}><Check size={15} /> Done</button>
                </div>}
              </div>
            </div>
          </div>}
          {connection.message && <div className="storage-warning" role="alert">{connection.message} {['offline', 'conflict'].includes(connection.state) && <button type="button" className="text-button" onClick={refresh}>Reload server board</button>}</div>}
          {!workspace && connection.state === 'loading' && <div className="board-skeleton" role="status" aria-label="Loading project"><span className="visually-hidden">Loading project...</span>{[0, 1, 2, 3].map((column) => <div className="skeleton-column" key={column}><span className="skeleton-heading" /><span className="skeleton-card" /><span className="skeleton-card" /><span className="skeleton-card" /></div>)}</div>}
          {workspace && (view === 'Board' ? <WorkspaceBoard columns={columns} issues={boardIssues} allIssues={issues} projectKey={projectKey} people={people} canManage={canManage} locked={locked} onOpen={openIssue} onCreate={role === 'viewer' ? undefined : createIssue} onMove={moveBoardIssue} onReorderColumn={reorderColumn} onDragChange={trackDrag} onAdd={() => openDialog({ type: 'addColumn' })} onColumnAction={columnAction} menu={menu} setMenu={setMenu} /> : view === 'Backlog' ? <ProjectBacklog issues={visibleIssues} sprints={sprints} columns={columns} projectKey={projectKey} canManage={canManage} locked={locked} onOpen={openIssue} onAssign={assignSprint} onCreateSprint={createSprint} onChangeSprint={changeSprintState} /> : view === 'Insights' ? <WorkspaceInsights columns={columns} issues={visibleIssues} people={people} projectKey={projectKey} onOpen={openIssue} /> : <IssueList key={`${query}:${filters.type}:${filters.priority}:${filters.assignee}`} columns={columns} issues={visibleIssues} projectKey={projectKey} people={people} locked={locked} onBulkUpdate={role !== 'viewer' && !archived ? bulkUpdateIssues : undefined} onOpen={openIssue} />)}
        </div>}
      </main>
      {dialog?.type === 'createProject' && <CreateProjectDialog onClose={closeDialog} onCreated={onProjectCreated} onAccessChanged={onAccessChanged} />}
      {activeDialog?.type === 'issue' && <IssueDialog key={activeDialog.id ?? 'new'} issue={issues.find((issue) => issue.id === activeDialog.id)} issues={issues} projectId={projectId} projectKey={projectKey} columnId={activeDialog.columnId} sprintId={activeDialog.sprintId} columns={columns} sprints={sprints} people={people} userId={user.id} busy={busy} locked={locked} commentRevision={commentRevision} boardRevision={announcedRevision} canComment={!archived && (role === 'admin' || role === 'member')} onClose={closeDialog} onSave={saveIssue} onCreateSubtask={createSubtask} onOpenRelated={openIssue} onDelete={canManage ? (id) => saveAndClose({ ...workspace, issues: issues.filter((issue) => issue.id !== id) }) : undefined} />}
      {(dialog?.type === 'addColumn' || dialog?.type === 'editColumn') && <ColumnDialog column={columns.find((column) => column.id === dialog.id)} suggestedTone={columnTones.find((option) => !columns.some((column) => column.tone === option.id))?.id ?? columnTones[columns.length % columnTones.length].id} busy={busy} locked={locked} onClose={closeDialog} onSave={saveColumn} />}
      {dialog?.type === 'renameProject' && <NameDialog title="Rename project" label="Project name" value={name} busy={busy} locked={locked} onClose={closeDialog} onSave={(value) => saveAndClose({ ...workspace, name: value })} />}
      {dialog?.type === 'background' && <BackgroundDialog projectId={projectId} value={workspace?.background ?? 'auto'} busy={busy} locked={locked} onClose={closeDialog} onSave={(background) => saveAndClose({ ...workspace, background })} />}
      {dialog?.type === 'archiveProject' && <ProjectArchiveDialog name={name} archived={archived} onClose={closeDialog} onConfirm={changeArchiveState} />}
    </div>
  )
}
