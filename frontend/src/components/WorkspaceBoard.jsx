import { useMemo, useRef, useState } from 'react'
import { closestCenter, DndContext, DragOverlay, KeyboardSensor, MouseSensor, pointerWithin, TouchSensor, useSensor, useSensors } from '@dnd-kit/core'
import { horizontalListSortingStrategy, SortableContext, sortableKeyboardCoordinates, useSortable, verticalListSortingStrategy } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { ArrowDown, ArrowDownUp, ArrowUp, Bookmark, Bug, CalendarDays, ChevronLeft, ChevronRight, CornerDownRight, Equal, Ellipsis, GripVertical, Plus, SquareCheck, UserRound } from 'lucide-react'
import { groupIssuesByColumn, issueKey, sortIssues } from '../services/workspaceStore.js'
import { localDateKey, summarizeBoard } from '../services/boardInsights.js'
import { isCompletedColumn } from '../services/columnTones.js'

function Avatar({ person }) {
  return person
    ? <span className={`avatar ${person.tone}`} title={person.name} aria-label={person.name}>{person.initials}</span>
    : <span className="avatar unassigned" title="Unassigned" aria-label="Unassigned"><UserRound size={13} /></span>
}

function IssueType({ type }) {
  const Glyph = { Story: Bookmark, Task: SquareCheck, Bug }[type] || SquareCheck
  return <span className={`issue-type ${type.toLowerCase()}`} title={type} aria-label={type}><Glyph size={13} strokeWidth={2.4} /></span>
}

function Priority({ priority }) {
  const Glyph = { High: ArrowUp, Medium: Equal, Low: ArrowDown }[priority] || Equal
  return <span className={`priority ${priority.toLowerCase()}`} title={`${priority} priority`} aria-label={`${priority} priority`}><Glyph size={16} strokeWidth={2.1} /></span>
}

const dueFormatter = new Intl.DateTimeFormat('en', { month: 'short', day: 'numeric' })

function IssueCard({ issue, projectKey, person, completed, onOpen, handle }) {
  const dueLabel = issue.dueDate ? dueFormatter.format(new Date(`${issue.dueDate}T00:00:00`)) : ''
  const overdue = issue.dueDate && !completed && issue.dueDate < localDateKey(new Date())
  return (
    <article className="issue-card">
      <button type="button" className="issue-open" onClick={() => onOpen(issue.id)} aria-label={`${issueKey(issue, projectKey)}: ${issue.title}`}>
        <span className="issue-title">{issue.title}</span>
        {issue.parentId && <span className="issue-subtask-mark"><CornerDownRight size={12} /> Subtask</span>}
        {issue.label && <span className="issue-label">{issue.label}</span>}
        <span className="issue-meta">
          <span className="issue-identity"><IssueType type={issue.type} />{issueKey(issue, projectKey)}</span>
          {dueLabel && <span className={`issue-due${overdue ? ' overdue' : ''}`} aria-label={`${overdue ? 'Overdue' : 'Due'} ${issue.dueDate}`} title={`${overdue ? 'Overdue' : 'Due'} ${issue.dueDate}`}><CalendarDays size={12} />{dueLabel}</span>}
          <span className="issue-people"><Priority priority={issue.priority} /><Avatar person={person} /></span>
        </span>
      </button>
      {handle}
    </article>
  )
}

function SortableIssue({ issue, projectKey, person, completed, onOpen, locked }) {
  const { setNodeRef, setActivatorNodeRef, transform, transition, isDragging, attributes, listeners } = useSortable({
    id: issue.id,
    data: { kind: 'issue', columnId: issue.columnId },
    disabled: locked,
  })
  return (
    <div ref={setNodeRef} className={`draggable-issue${isDragging ? ' sorting-issue' : ''}`} style={{ transform: CSS.Transform.toString(transform), transition }} onMouseDown={listeners?.onMouseDown} onTouchStart={listeners?.onTouchStart}>
      <IssueCard issue={issue} projectKey={projectKey} person={person} completed={completed} onOpen={onOpen} handle={!locked && (
        <button ref={setActivatorNodeRef} type="button" className="issue-grip" title="Drag to move issue" {...attributes} {...listeners} aria-label={`Move ${issueKey(issue, projectKey)}`}>
          <GripVertical size={15} />
        </button>
      )} />
    </div>
  )
}

function BoardColumn({ column, issues, allIssues, projectKey, peopleById, menu, setMenu, onColumnAction, onOpen, onCreate, position, last, activeKind, locked, canManage }) {
  const { setNodeRef, setActivatorNodeRef, isOver, isDragging, transform, transition, attributes, listeners } = useSortable({ id: column.id, data: { kind: 'column', columnId: column.id }, disabled: { draggable: locked || !canManage, droppable: locked } })
  return (
    <section ref={setNodeRef} className={`board-column${isOver && activeKind === 'issue' ? ' is-over' : ''}${isDragging ? ' sorting-column' : ''}`} data-tone={column.tone} style={activeKind === 'column' ? { transform: CSS.Translate.toString(transform), transition } : undefined} aria-label={column.name}>
      <header className="column-header">
        <div className="column-drag-surface" onMouseDown={listeners?.onMouseDown} onTouchStart={listeners?.onTouchStart}>
          <span className={`status-dot ${column.tone}`} />
          <h3 title={column.name}>{column.name}</h3>
          <span className="column-count">{issues.length}</span>
          {!locked && canManage && <button ref={setActivatorNodeRef} type="button" className="column-grip" title="Drag to move column" {...attributes} {...listeners} aria-label={`Move ${column.name} column`}><GripVertical size={15} /></button>}
        </div>
        {canManage && <div className="popover-anchor column-options">
          <button type="button" className="icon-button" disabled={locked} title="Column actions" aria-label={`${column.name} actions`} aria-expanded={menu === column.id} onClick={() => setMenu(menu === column.id ? null : column.id)}><Ellipsis size={18} /></button>
          {menu === column.id && (
            <div className="popover column-popover">
              <button type="button" onClick={() => onColumnAction('edit', column.id)}>Edit column</button>
              <button type="button" disabled={position === 0} onClick={() => onColumnAction('left', column.id)}><ChevronLeft size={15} /> Move left</button>
              <button type="button" disabled={last} onClick={() => onColumnAction('right', column.id)}><ChevronRight size={15} /> Move right</button>
              <button type="button" className="danger-text" title={allIssues.length ? 'Move issues out before deleting' : undefined} disabled={allIssues.length > 0 || (position === 0 && last)} onClick={() => onColumnAction('delete', column.id)}>Delete column</button>
            </div>
          )}
        </div>}
      </header>
      <div className="column-issues">
        <SortableContext items={issues.map((issue) => issue.id)} strategy={verticalListSortingStrategy}>
          {issues.map((issue) => <SortableIssue key={issue.id} issue={issue} projectKey={projectKey} person={peopleById.get(issue.assignee)} completed={isCompletedColumn(column)} onOpen={onOpen} locked={locked} />)}
        </SortableContext>
        {!issues.length && <div className="empty-column">{allIssues.length ? 'No matching issues' : 'No issues yet'}</div>}
      </div>
      {onCreate && <button type="button" className="column-create" disabled={locked} onClick={() => onCreate(column.id)}><Plus size={16} /> Create issue</button>}
    </section>
  )
}

function collisions(args) {
  const kind = args.active.data.current?.kind
  const candidates = args.droppableContainers.filter((item) => kind !== 'column' || item.data.current?.kind === 'column')
  if (!args.pointerCoordinates) return closestCenter({ ...args, droppableContainers: candidates })

  const hits = pointerWithin({ ...args, droppableContainers: candidates })
  const issueHit = kind === 'issue' && hits.find((hit) => hit.data?.droppableContainer.data.current?.kind === 'issue')
  if (!issueHit) return hits
  const rect = args.droppableRects.get(issueHit.id)
  const insertAfter = args.pointerCoordinates.y > rect.top + rect.height / 2
  return [{ ...issueHit, data: { ...issueHit.data, insertAfter } }]
}

function boardKeyboardCoordinates(event, args) {
  const { active, over, droppableContainers } = args.context
  const kind = active?.data.current?.kind
  const horizontal = event.code === 'ArrowLeft' || event.code === 'ArrowRight'
  const columnId = over?.data.current?.columnId ?? active?.data.current?.columnId
  const enabled = droppableContainers.getEnabled().filter(({ data }) => {
    const target = data.current
    if (kind === 'column') return horizontal && target?.kind === 'column'
    return horizontal ? target?.columnId !== columnId : target?.kind === 'issue' && target.columnId === columnId
  })
  return sortableKeyboardCoordinates(event, {
    ...args,
    context: {
      ...args.context,
      droppableContainers: { get: (id) => droppableContainers.get(id), getEnabled: () => enabled },
    },
  })
}

export default function WorkspaceBoard({ columns, issues, allIssues, projectKey, people, locked, canManage, onOpen, onCreate, onMove, onReorderColumn, onDragChange, onColumnAction, onAdd, menu, setMenu }) {
  const [drag, setDrag] = useState(null)
  const [isPanning, setIsPanning] = useState(false)
  const pan = useRef(null)
  const activeIssue = drag?.kind === 'issue' && issues.find((issue) => issue.id === drag.id)
  const visibleByColumn = useMemo(() => groupIssuesByColumn(issues, columns), [issues, columns])
  const allByColumn = useMemo(() => groupIssuesByColumn(allIssues, columns), [allIssues, columns])
  const peopleById = useMemo(() => new Map(people.map((person) => [person.id, person])), [people])
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 5 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 200, tolerance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: boardKeyboardCoordinates }),
  )

  function resetDrag() {
    setDrag(null)
    onDragChange(false)
  }

  function finishDrop({ active, over, collisions: hits }) {
    resetDrag()
    if (!over || over.id === active.id) return
    if (active.data.current?.kind === 'column') {
      onReorderColumn(active.id, over.id)
      return
    }
    const columnId = over.data.current?.columnId
    if (!columnId) return
    const target = allIssues.filter((issue) => issue.columnId === columnId && issue.id !== active.id)
    const targetIndex = target.findIndex((issue) => issue.id === over.id)
    const sameColumn = active.data.current?.columnId === columnId
    const after = hits?.[0]?.data?.insertAfter ?? (sameColumn && issues.findIndex((issue) => issue.id === active.id) < issues.findIndex((issue) => issue.id === over.id))
    onMove(active.id, columnId, targetIndex >= 0 ? target[targetIndex + (after ? 1 : 0)]?.id : undefined)
  }

  function startPan(event) {
    const board = event.currentTarget
    if (event.pointerType !== 'mouse' || event.button !== 0 || drag || board.clientWidth >= board.scrollWidth) return
    if (event.target.closest('.issue-card, .column-header, button')) return
    if (event.target === board && event.clientY >= board.getBoundingClientRect().top + board.clientHeight) return
    event.preventDefault()
    board.setPointerCapture(event.pointerId)
    pan.current = { id: event.pointerId, x: event.clientX, scrollLeft: board.scrollLeft }
    setIsPanning(true)
  }

  function movePan(event) {
    if (pan.current?.id !== event.pointerId) return
    event.currentTarget.scrollLeft = pan.current.scrollLeft + pan.current.x - event.clientX
  }

  function stopPan(event) {
    if (pan.current?.id !== event.pointerId) return
    pan.current = null
    setIsPanning(false)
  }

  return (
    <DndContext sensors={sensors} collisionDetection={collisions} onDragStart={({ active }) => { setDrag({ id: active.id, kind: active.data.current?.kind }); onDragChange(true); setMenu(null) }} onDragEnd={finishDrop} onDragCancel={resetDrag}>
      <div className={`board-scroll${isPanning ? ' is-panning' : ''}${locked ? ' board-locked' : ''}${canManage ? '' : ' board-no-column-drag'}`} onPointerDown={startPan} onPointerMove={movePan} onLostPointerCapture={stopPan}>
        <div className="board-track">
          <SortableContext items={columns.map((column) => column.id)} strategy={horizontalListSortingStrategy}>
            {columns.map((column, index) => <BoardColumn key={column.id} column={column} issues={visibleByColumn.get(column.id)} allIssues={allByColumn.get(column.id)} projectKey={projectKey} peopleById={peopleById} position={index} last={index === columns.length - 1} activeKind={drag?.kind} locked={locked} canManage={canManage} menu={menu} setMenu={setMenu} onColumnAction={onColumnAction} onOpen={onOpen} onCreate={onCreate} />)}
          </SortableContext>
          {canManage && <button type="button" className="add-column" disabled={locked} onClick={onAdd} aria-label="Add column" title="Add column"><Plus size={19} /></button>}
        </div>
      </div>
      <DragOverlay dropAnimation={null}>{activeIssue && <div className="card-preview"><IssueCard issue={activeIssue} projectKey={projectKey} person={peopleById.get(activeIssue.assignee)} completed={isCompletedColumn(columns.find((column) => column.id === activeIssue.columnId))} onOpen={() => {}} /></div>}</DragOverlay>
    </DndContext>
  )
}

export function IssueList({ issues, columns, projectKey, people, onOpen, onBulkUpdate, locked }) {
  const [selected, setSelected] = useState(() => new Set())
  const [field, setField] = useState('columnId')
  const [sort, setSort] = useState({ field: '', direction: 'asc' })
  const [error, setError] = useState('')
  const orderedIssues = sortIssues(issues, sort, columns, people)
  const selectedCount = issues.filter((issue) => selected.has(issue.id)).length
  const allSelected = issues.length > 0 && selectedCount === issues.length
  const options = field === 'columnId' ? columns.map(({ id, name }) => ({ value: id, label: name }))
    : field === 'priority' ? ['High', 'Medium', 'Low'].map((value) => ({ value, label: value }))
      : [{ value: '', label: 'Unassigned' }, ...people.map(({ id, name }) => ({ value: id, label: name }))]
  function toggle(id) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }
  function changeSort(nextField) {
    setSort((current) => ({ field: nextField, direction: current.field === nextField && current.direction === 'asc' ? 'desc' : 'asc' }))
  }
  function sortHeader(label, sortField) {
    const active = sort.field === sortField
    return <th scope="col" aria-sort={active ? sort.direction === 'asc' ? 'ascending' : 'descending' : 'none'}><button type="button" className="table-sort" onClick={() => changeSort(sortField)}>{label}{active ? sort.direction === 'asc' ? <ArrowUp size={13} /> : <ArrowDown size={13} /> : <ArrowDownUp size={13} />}</button></th>
  }
  return issues.length ? (
    <div className="list-scroll">
      <div className="list-sort-mobile"><select aria-label="Sort issues" value={sort.field} onChange={(event) => setSort({ field: event.target.value, direction: 'asc' })}><option value="">Board order</option><option value="title">Issue title</option><option value="columnId">Status</option><option value="priority">Priority</option><option value="assignee">Assignee</option></select><button type="button" className="icon-button outlined" aria-label={sort.direction === 'asc' ? 'Sort descending' : 'Sort ascending'} title={sort.direction === 'asc' ? 'Sort descending' : 'Sort ascending'} disabled={!sort.field} onClick={() => setSort((current) => ({ ...current, direction: current.direction === 'asc' ? 'desc' : 'asc' }))}>{sort.direction === 'asc' ? <ArrowDown size={16} /> : <ArrowUp size={16} />}</button></div>
      {onBulkUpdate && selectedCount > 0 && <form className="bulk-toolbar" onSubmit={async (event) => {
        event.preventDefault()
        const values = new FormData(event.currentTarget)
        const problem = await onBulkUpdate(issues.filter((issue) => selected.has(issue.id)).map((issue) => issue.id), field, values.get('value'))
        if (problem) setError(problem)
        else { setSelected(new Set()); setError('') }
      }}>
        <strong>{selectedCount} selected</strong>
        <label>Change <select aria-label="Field to change" value={field} onChange={(event) => { setField(event.target.value); setError('') }} disabled={locked}><option value="columnId">Status</option><option value="priority">Priority</option><option value="assignee">Assignee</option></select></label>
        <select key={field} name="value" aria-label="New value" disabled={locked}>{options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select>
        <button type="submit" className="button primary" disabled={locked}>Apply</button>
        <button type="button" className="text-button" onClick={() => { setSelected(new Set()); setError('') }}>Clear</button>
        {error && <span className="field-error" role="alert">{error}</span>}
      </form>}
      <table className={`issue-table${onBulkUpdate ? ' issue-table-editable' : ''}`}>
        <thead><tr>{onBulkUpdate && <th className="bulk-select-cell" scope="col"><input type="checkbox" aria-label="Select all visible issues" checked={allSelected} disabled={locked} onChange={() => setSelected(allSelected ? new Set() : new Set(issues.map((issue) => issue.id)))} /></th>}{sortHeader('Issue', 'title')}{sortHeader('Status', 'columnId')}{sortHeader('Priority', 'priority')}{sortHeader('Assignee', 'assignee')}</tr></thead>
        <tbody>{orderedIssues.map((issue) => {
          const column = columns.find((item) => item.id === issue.columnId)
          const person = people.find((item) => item.id === issue.assignee)
          return <tr key={issue.id} className={selected.has(issue.id) ? 'selected-issue-row' : undefined}>
            {onBulkUpdate && <td className="bulk-select-cell"><input type="checkbox" aria-label={`Select ${issueKey(issue, projectKey)}`} checked={selected.has(issue.id)} disabled={locked} onChange={() => toggle(issue.id)} /></td>}
            <td className="issue-primary-cell"><button type="button" className="table-issue" onClick={() => onOpen(issue.id)}><IssueType type={issue.type} /><span className="table-key">{issueKey(issue, projectKey)}</span>{issue.parentId && <CornerDownRight size={14} aria-label="Subtask" />}<strong>{issue.title}</strong></button></td>
            <td><span className="table-status"><span className={`status-dot ${column?.tone}`} />{column?.name}</span></td>
            <td><span className="table-priority"><Priority priority={issue.priority} />{issue.priority}</span></td>
            <td><span className="table-person"><Avatar person={person} />{person?.name || 'Unassigned'}</span></td>
          </tr>
        })}</tbody>
      </table>
    </div>
  ) : <div className="empty-view"><SquareCheck size={24} /><h3>No matching issues</h3></div>
}

export function WorkspaceInsights({ issues, columns, people, projectKey, onOpen }) {
  const today = localDateKey(new Date())
  const insights = summarizeBoard(issues, columns, people, today)
  const metrics = [
    { label: 'Completion', value: `${insights.completionRate}%`, detail: `${insights.completed} of ${insights.total} issues` },
    { label: 'Open', value: insights.open, detail: 'Not in a done column' },
    { label: 'Overdue', value: insights.overdue, detail: 'Open issues' },
    { label: 'Due next 7 days', value: insights.dueSoon, detail: 'Open issues' },
    { label: 'Unassigned', value: insights.unassigned, detail: 'Open issues' },
  ]
  const maxWorkload = Math.max(1, ...insights.workload.map((person) => person.count))
  return (
    <div className="insights-layout">
      <div className="insight-metrics">{metrics.map((metric) => <div className="insight-metric" key={metric.label}>
        <span>{metric.label}</span><strong>{metric.value}</strong><small>{metric.detail}</small>
      </div>)}</div>
      <div className="summary-grid">
        <section className="summary-section">
          <div className="summary-heading"><h3>Status breakdown</h3><span>{insights.total} total</span></div>
          <div className="summary-meter" aria-label={`${insights.completed} of ${insights.total} issues complete`} role="img">
            {insights.status.map((column) => <span key={column.id} className={`status-dot ${column.tone}`} style={{ flexGrow: column.count }} />)}
          </div>
          <ul className="summary-statuses">{insights.status.map((column) => <li key={column.id}><span className={`status-dot ${column.tone}`} /><span>{column.name}</span><strong>{column.count}</strong></li>)}</ul>
        </section>
        <section className="summary-section">
          <div className="summary-heading"><h3>Needs attention</h3><span>{insights.attention.length} issues</span></div>
          <ul className="insight-attention">{insights.attention.slice(0, 8).map((issue) => {
            const label = issue.dueDate && issue.dueDate < today ? 'Overdue' : issue.dueDate && issue.dueDate <= insights.weekEnd ? 'Due soon' : 'High priority'
            return <li key={issue.id}><button type="button" onClick={() => onOpen(issue.id)}><span className="table-key">{issueKey(issue, projectKey)}</span><strong>{issue.title}</strong><span className={label === 'Overdue' ? 'danger-text' : 'muted'}>{label}</span></button></li>
          })}</ul>
          {!insights.attention.length && <p className="muted">No urgent issues.</p>}
        </section>
        <section className="summary-section">
          <div className="summary-heading"><h3>Open work by assignee</h3><span>{insights.open} open</span></div>
          <ul className="insight-workload">{insights.workload.map((person) => <li key={person.id || 'unassigned'}><span>{person.name}</span><span className="workload-meter"><span style={{ width: `${person.count / maxWorkload * 100}%` }} /></span><strong>{person.count}</strong></li>)}</ul>
        </section>
        <section className="summary-section">
          <div className="summary-heading"><h3>Latest issues</h3></div>
          <ul className="summary-issues">{[...issues].sort((a, b) => b.number - a.number).slice(0, 5).map((issue) => <li key={issue.id}><button type="button" onClick={() => onOpen(issue.id)}><IssueType type={issue.type} /><span>{issueKey(issue, projectKey)}</span><strong>{issue.title}</strong></button></li>)}</ul>
          {!issues.length && <p className="muted">No issues yet.</p>}
        </section>
      </div>
    </div>
  )
}
