import { useEffect, useState } from 'react'
import { MessageSquare, Send } from 'lucide-react'
import { apiRequest } from '../services/projectApi.js'

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' })
const pageSize = 30

function showChange({ field, from, to }) {
  if (field === 'Created issue') return 'Created this issue'
  if (from === undefined && to === undefined) return `Updated ${field.toLowerCase()}`
  return `${field}: ${from || 'None'} → ${to || 'None'}`
}

export default function IssueActivity({ projectId, issueId, commentRevision, boardRevision, canComment }) {
  const [activity, setActivity] = useState(null)
  const [loadError, setLoadError] = useState('')
  const [retry, setRetry] = useState(0)
  const [limit, setLimit] = useState(pageSize)
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')
  const path = `projects/${projectId}/issues/${issueId}`

  useEffect(() => {
    const controller = new AbortController()
    apiRequest(`${path}/activity?limit=${limit}`, { signal: controller.signal }).then((data) => {
      if (controller.signal.aborted) return
      setActivity(data)
      setLoadError('')
    }).catch((problem) => {
      if (!controller.signal.aborted) setLoadError(problem.message)
    })
    return () => controller.abort()
  }, [path, limit, commentRevision, boardRevision, retry])

  async function postComment(event) {
    event.preventDefault()
    const body = draft.trim()
    if (sending || !body) return
    setSending(true)
    setSendError('')
    try {
      await apiRequest(`${path}/comments`, { method: 'POST', body: { body } })
      setDraft('')
      setRetry((value) => value + 1)
    } catch (problem) {
      setSendError(problem.message)
    } finally {
      setSending(false)
    }
  }

  return <section className="issue-activity" aria-labelledby="issue-activity-heading">
    <h3 id="issue-activity-heading"><MessageSquare size={16} aria-hidden="true" /> Activity</h3>
    {canComment && <form className="issue-comment-form" onSubmit={postComment}>
      <label className="field">Comment<textarea rows={2} maxLength={2000} value={draft} onChange={(event) => setDraft(event.target.value)} disabled={sending} /></label>
      {sendError && <p className="field-error" role="alert">{sendError}</p>}
      <button className="button secondary" disabled={sending || !draft.trim()} type="submit"><Send size={14} /> {sending ? 'Posting...' : 'Post comment'}</button>
    </form>}
    {loadError && <p className="field-error" role="alert">{loadError} <button className="text-button" type="button" onClick={() => setRetry((value) => value + 1)}>Try again</button></p>}
    {!activity && !loadError && <p className="muted" role="status">Loading activity...</p>}
    {activity && !activity.entries.length && <p className="muted">No comments or activity yet.</p>}
    {!!activity?.entries.length && <ol className="issue-activity-list">
      {activity.entries.map((entry) => <li key={entry.id}>
        <div className="issue-activity-meta"><strong>{entry.authorName}</strong><time dateTime={entry.createdAt}>{dateTime.format(new Date(entry.createdAt))}</time></div>
        {entry.body ? <p className="issue-comment-text">{entry.body}</p> : <ul>{entry.changes.map((change) => <li key={change.field}>{showChange(change)}</li>)}</ul>}
      </li>)}
    </ol>}
    {activity?.hasMore && <button type="button" className="text-button" onClick={() => setLimit((value) => value + pageSize)}>Show older activity</button>}
  </section>
}
