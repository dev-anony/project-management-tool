import { useEffect, useState } from 'react'
import { UserMinus, UserPlus, X } from 'lucide-react'
import { apiRequest, presentPerson, roleLabels } from '../services/projectApi.js'

function RoleOptions() {
  return Object.entries(roleLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)
}

export default function ProjectPeople({ projectId, userId, disabled, onChange, onAccessChanged }) {
  const [directory, setDirectory] = useState(null)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [addedEmail, setAddedEmail] = useState('')
  const [confirm, setConfirm] = useState(null)
  const [reload, setReload] = useState(0)
  const peoplePath = `projects/${projectId}/people`
  useEffect(() => {
    const controller = new AbortController()
    apiRequest(peoplePath, { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setDirectory(data)
    }).catch((problem) => {
      if (controller.signal.aborted) return
      if ([401, 403].includes(problem.status)) onAccessChanged()
      else setError(problem.message)
    })
    return () => controller.abort()
  }, [peoplePath, reload, onAccessChanged])

  async function change(path, method, body) {
    setBusy(true)
    setError('')
    setAddedEmail('')
    try {
      const data = await apiRequest(`${peoplePath}${path}`, { method, body })
      setReload((value) => value + 1)
      onChange()
      return { ok: true, data }
    } catch (problem) {
      if ([401, 403].includes(problem.status)) onAccessChanged()
      else setError(problem.message)
      return { ok: false }
    } finally { setBusy(false) }
  }

  return <section className="people-view" aria-labelledby="people-title">
    <div className="people-heading"><h2 id="people-title">Project people</h2><span className="view-count">{directory?.members.length ?? 0} members</span></div>
    <form className="people-add" onSubmit={async (event) => {
      event.preventDefault()
      const form = event.currentTarget
      const fields = Object.fromEntries(new FormData(form))
      const result = await change('', 'POST', fields)
      if (!result.ok) return
      form.reset()
      setAddedEmail(result.data.email)
    }}>
      <label className="field">Email address<input name="email" type="email" maxLength={254} required placeholder="name@example.com" disabled={busy || disabled} /></label>
      <label className="field">Role<select name="role" defaultValue="member" disabled={busy || disabled}><RoleOptions /></select></label>
      <button className="button primary" type="submit" disabled={busy || disabled}><UserPlus size={16} /> Add person</button>
    </form>
    {error && <div role="alert" className="field-error">{error} <button className="text-button" onClick={() => { setError(''); setReload((value) => value + 1) }}>Refresh</button></div>}
    {addedEmail && <div className="people-status" role="status">
      <div><strong>Project access granted</strong><p>{addedEmail}</p></div>
      <button className="icon-button" onClick={() => setAddedEmail('')} type="button" aria-label="Dismiss notification"><X size={16} /></button>
    </div>}
    {!directory && !error && <p className="muted" role="status">Loading project people...</p>}
    {directory?.members.map((entry) => {
      const person = presentPerson(entry)
      return <div className="person-row" key={person.id}>
        <div className="person-details"><span className={`avatar ${person.tone}`}>{person.initials}</span><div><strong>{person.name}{person.id === userId ? ' (you)' : ''}</strong><span>{person.email}</span></div></div>
        {person.id === userId ? <span className="person-role">{roleLabels[person.role]}</span> : <>
          <label className="field"><select aria-label={`Role for ${person.name}`} value={person.role} disabled={busy || disabled} onChange={(event) => change(`/${person.id}`, 'PATCH', { role: event.target.value })}><RoleOptions /></select></label>
          {confirm === person.id ? <><button type="button" className="button danger" disabled={busy || disabled} onClick={async () => { if ((await change(`/${person.id}`, 'DELETE')).ok) setConfirm(null) }}>Remove access</button><button className="icon-button" disabled={busy} aria-label="Cancel removal" onClick={() => setConfirm(null)}><X size={16} /></button></> : <button className="icon-button" disabled={busy || disabled} title="Remove access" aria-label={`Remove ${person.name}`} onClick={() => setConfirm(person.id)}><UserMinus size={16} /></button>}
        </>}
      </div>
    })}
    {directory?.invites.length > 0 && <div className="pending-people"><h3>Pending invitations</h3>{directory.invites.map((invitation) => <div className="person-row" key={invitation.email}>
      <div className="person-details"><div><strong>{invitation.email}</strong><span>{roleLabels[invitation.role]} · Expires {new Date(invitation.expiresAt).toLocaleDateString()}</span></div></div>
      <button type="button" className="button secondary" disabled={busy || disabled} onClick={() => change('/invite', 'DELETE', { email: invitation.email })}>Revoke</button>
    </div>)}</div>}
  </section>
}
