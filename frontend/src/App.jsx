import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { ArrowRight, LockKeyhole, LogOut } from 'lucide-react'
import './App.css'
import Workspace from './pages/Workspace.jsx'
import { apiRequest, presentPerson } from './services/projectApi.js'

function subscribeToInvite(callback) {
  window.addEventListener('hashchange', callback)
  return () => window.removeEventListener('hashchange', callback)
}

function getInvite() {
  return new URLSearchParams(location.hash.slice(1)).get('invite')
}

function AccessPanel({ title, children }) {
  return <main className="access-page"><section className="access-panel">
    <div className="wordmark"><img src="/laneform.svg" width="34" height="34" alt="" />Laneform<span>.</span></div>
    <h1>{title}</h1>{children}
  </section></main>
}

function SignIn({ invite, onSuccess, onCancel }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  return <AccessPanel title={invite ? 'Set up your account' : 'Sign in to Laneform'}>
    <form className="access-form" onSubmit={async (event) => {
      event.preventDefault()
      const fields = Object.fromEntries(new FormData(event.currentTarget))
      setBusy(true)
      setError('')
      try {
        await apiRequest(invite ? 'auth/accept-invite' : 'auth/login', { method: 'POST', body: invite ? { ...fields, token: invite } : fields })
        onSuccess()
      } catch (problem) { setError(problem.message) }
      finally { setBusy(false) }
    }}>
      <label className="field">{invite ? 'Full name' : 'Email address'}<input name={invite ? 'name' : 'email'} type={invite ? 'text' : 'email'} autoComplete={invite ? 'name' : 'username'} maxLength={invite ? 80 : 254} required autoFocus disabled={busy} /></label>
      <label className="field">Password<input name="password" type="password" autoComplete={invite ? 'new-password' : 'current-password'} aria-describedby={invite ? 'password-requirement' : undefined} minLength={invite ? 12 : undefined} maxLength={72} required disabled={busy} /></label>
      {invite && <p className="muted" id="password-requirement">Use at least 12 characters.</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="button primary" type="submit" disabled={busy}>{busy ? 'Please wait...' : invite ? 'Create account' : 'Sign in'} <ArrowRight size={16} /></button>
      {invite && <button type="button" className="text-button" disabled={busy} onClick={onCancel}>Back to sign in</button>}
    </form>
  </AccessPanel>
}

function App() {
  const [session, setSession] = useState(undefined)
  const [error, setError] = useState('')
  const [activeProjectId, setActiveProjectId] = useState(() => new URLSearchParams(location.search).get('project'))
  const invite = useSyncExternalStore(subscribeToInvite, getInvite)
  const [load, setLoad] = useState(0)
  const [signingOut, setSigningOut] = useState(false)
  const refreshSession = useCallback(() => { setSession(undefined); setError(''); setLoad((value) => value + 1) }, [])
  useEffect(() => {
    const controller = new AbortController()
    apiRequest('auth/me', { signal: controller.signal }).then((data) => {
      if (!controller.signal.aborted) setSession(data)
    }).catch((problem) => {
      if (controller.signal.aborted) return
      if (problem.status !== 401) setError(problem.message)
      setSession(null)
    })
    return () => controller.abort()
  }, [load])

  function clearInvite() {
    if (!getInvite()) return
    history.replaceState(history.state, '', location.pathname + location.search)
    window.dispatchEvent(new Event('hashchange'))
  }

  function selectProject(id) {
    const url = new URL(location.href)
    url.searchParams.set('project', id)
    history.replaceState(history.state, '', url)
    setActiveProjectId(id)
  }

  function projectCreated(project) {
    setSession((current) => ({ ...current, projects: [...current.projects, project] }))
    selectProject(project.id)
  }

  const projectChanged = useCallback((id, name, role) => {
    setSession((current) => current && ({ ...current, projects: current.projects.map((project) => project.id === id ? { ...project, name, role } : project) }))
  }, [])

  async function signOut() {
    setSigningOut(true)
    try {
      await apiRequest('auth/logout', { method: 'POST' })
      clearInvite()
      setSession(null)
      setError('')
    } catch (problem) { setError(problem.message) }
    finally { setSigningOut(false) }
  }

  if (invite) return <SignIn key={invite} invite={invite} onCancel={clearInvite} onSuccess={() => { clearInvite(); refreshSession() }} />
  if (session === undefined) return <AccessPanel title="Connecting to Laneform"><p className="muted" role="status">Checking your session...</p></AccessPanel>
  if (!session && error) return <AccessPanel title="Unable to connect"><p role="alert" className="field-error">{error}</p><button className="button secondary" onClick={refreshSession}>Try again</button></AccessPanel>
  if (!session) return <SignIn key="login" onSuccess={refreshSession} />
  if (!session.projects.length && !session.canCreateProjects) return <AccessPanel title="No project access">
    <p className="muted"><LockKeyhole size={16} /> Signed in as {session.user.email}. Ask a project admin to add you.</p>
    {error && <p role="alert" className="field-error">{error}</p>}
    <button className="button primary" onClick={refreshSession}>Check access</button>
    <button className="button secondary" disabled={signingOut} onClick={signOut}><LogOut size={16} /> Sign out</button>
  </AccessPanel>
  const project = session.projects.find((entry) => entry.id === activeProjectId) ?? session.projects[0]
  return <Workspace key={`${session.user.id}:${project?.id ?? ''}`} user={presentPerson(session.user)} project={project} projects={session.projects} canCreateProjects={session.canCreateProjects} onProjectSelect={selectProject} onProjectCreated={projectCreated} onProjectChanged={projectChanged} onAccessChanged={refreshSession} onSignOut={signOut} signingOut={signingOut} sessionError={error} />
}

export default App
