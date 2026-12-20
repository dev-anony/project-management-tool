import { useEffect, useState } from 'react'
import { ArrowUpRight, Bell, CheckCheck } from 'lucide-react'
import { apiRequest } from '../services/projectApi.js'
import { issueKey } from '../services/workspaceStore.js'

const dateTime = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })

export default function NotificationInbox({ open, onToggle, onOpenIssue, disabled }) {
  const [inbox, setInbox] = useState(null)
  const [error, setError] = useState('')
  const [updating, setUpdating] = useState(false)
  const [reload, setReload] = useState(0)

  useEffect(() => {
    if (updating) return
    const controller = new AbortController()
    let pending = false
    async function refresh() {
      if (pending || document.hidden) return
      pending = true
      try {
        const next = await apiRequest('notifications', { signal: controller.signal })
        if (controller.signal.aborted) return
        setInbox(next)
        setError('')
      } catch (problem) {
        if (!controller.signal.aborted) setError(problem.message)
      } finally {
        pending = false
      }
    }
    refresh()
    const interval = setInterval(refresh, open ? 10000 : 30000)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      controller.abort()
      clearInterval(interval)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [open, reload, updating])

  async function markRead(item) {
    setError('')
    setUpdating(true)
    try {
      const path = item ? `${item.project.id}/${item.id}/read` : 'read-all'
      await apiRequest(`notifications/${path}`, { method: 'POST' })
      setInbox((current) => current && ({
        unread: item ? Math.max(0, current.unread - 1) : 0,
        items: current.items.map((entry) => (!item || entry.id === item.id) ? { ...entry, read: true } : entry),
      }))
      return true
    } catch (problem) {
      setError(problem.status === 404 ? 'This notification is no longer available.' : problem.message)
      return false
    } finally {
      setUpdating(false)
    }
  }

  const unread = inbox?.unread ?? 0
  return <div className="popover-anchor">
    <button type="button" className="icon-button notification-button" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'} title="Notifications" aria-expanded={open} onClick={onToggle}>
      <Bell size={18} />{!!unread && <span aria-hidden="true" className="notification-count">{unread > 99 ? '99+' : unread}</span>}
    </button>
    {open && <section className="popover notification-inbox" aria-label="Notifications">
      <header><h2>Notifications</h2><button type="button" className="icon-button" aria-label="Mark all as read" title="Mark all as read" disabled={!unread || updating} onClick={() => markRead()}><CheckCheck size={17} /></button></header>
      {error && <p role="alert" className="notification-state field-error">{error} <button type="button" className="text-button" onClick={() => setReload((value) => value + 1)}>Retry</button></p>}
      {!inbox && !error && <p role="status" className="notification-state muted">Loading notifications...</p>}
      {inbox && !inbox.items.length && <p className="notification-state muted">No notifications yet</p>}
      {!!inbox?.items.length && <ul className="notification-list">
        {inbox.items.map((item) => <li key={item.id}>
          <button type="button" className={`notification-row${item.read ? '' : ' notification-unread'}`} disabled={disabled || updating}
            onClick={async () => {
              if (item.read || await markRead(item)) onOpenIssue(item.project.id, item.issue.id)
            }}>
            <span className="notification-dot" aria-label={item.read ? 'Read' : 'Unread'} />
            <span className="notification-details">
              <strong>{item.authorName} {item.kind === 'assignment' ? 'assigned you a ticket' : 'mentioned you in a comment'}</strong>
              <span>{issueKey(item.issue, item.project.key)}: {item.issue.title}</span>
              <time dateTime={item.createdAt}>{dateTime.format(new Date(item.createdAt))}</time>
            </span>
            <ArrowUpRight size={14} aria-hidden="true" />
          </button>
        </li>)}
      </ul>}
    </section>}
  </div>
}
