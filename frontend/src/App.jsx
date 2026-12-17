import { useCallback, useEffect, useState, useSyncExternalStore } from 'react'
import { ArrowRight } from 'lucide-react'
import './App.css'
import Workspace from './pages/Workspace.jsx'
import { apiRequest, presentPerson } from './services/projectApi.js'

function subscribeToSetupLink(callback) {
  window.addEventListener('hashchange', callback)
  return () => window.removeEventListener('hashchange', callback)
}

function getSetupHash() {
  return location.hash
}

function AccessPanel({ title, children }) {
  return <main className="access-page"><section className="access-panel">
    <div className="wordmark"><img src="/laneform.svg" width="34" height="34" alt="" />Laneform<span>.</span></div>
    <h1>{title}</h1>{children}
  </section></main>
}

function AccountForm({ mode, token, onSuccess, onSwitch }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [requested, setRequested] = useState(false)
  const signingIn = mode === 'login'
  const requesting = mode === 'signup'
  const completing = Boolean(token)
  if (requested) return <AccessPanel title="Check your email">
    <p role="status" className="muted">If the address is available, you’ll receive a link to finish creating your account. If you already have an account, sign in.</p>
    <button type="button" className="button primary" onClick={onSwitch}>Back to sign in</button>
    <button type="button" className="text-button" onClick={() => setRequested(false)}>Use a different email</button>
  </AccessPanel>

  return <AccessPanel title={signingIn ? 'Sign in to Laneform' : completing ? 'Set up your account' : 'Create a Laneform account'}>
    <form className="access-form" onSubmit={async (event) => {
      event.preventDefault()
      const fields = Object.fromEntries(new FormData(event.currentTarget))
      setBusy(true)
      setError('')
      try {
        await apiRequest(`auth/${mode}`, { method: 'POST', body: completing ? { ...fields, token } : fields })
        if (requesting) setRequested(true)
        else onSuccess()
      } catch (problem) { setError(problem.message) }
      finally { setBusy(false) }
    }}>
      <label className="field">{completing ? 'Full name' : 'Email address'}<input name={completing ? 'name' : 'email'} type={completing ? 'text' : 'email'} autoComplete={completing ? 'name' : 'username'} maxLength={completing ? 80 : 254} required autoFocus disabled={busy} /></label>
      {!requesting && <label className="field">Password<input name="password" type="password" autoComplete={completing ? 'new-password' : 'current-password'} aria-describedby={completing ? 'password-requirement' : undefined} minLength={completing ? 12 : undefined} maxLength={72} required disabled={busy} /></label>}
      {completing && <p className="muted" id="password-requirement">Use at least 12 characters.</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      <button className="button primary" type="submit" disabled={busy}>{busy ? 'Please wait...' : signingIn ? 'Sign in' : requesting ? 'Send setup link' : 'Create account'} <ArrowRight size={16} /></button>
      <button type="button" className="text-button" disabled={busy} onClick={onSwitch}>{signingIn ? 'Create an account' : 'Back to sign in'}</button>
    </form>
  </AccessPanel>
}

function App() {
  const [session, setSession] = useState(undefined)
  const [error, setError] = useState('')
  const [activeProjectId, setActiveProjectId] = useState(() => new URLSearchParams(location.search).get('project'))
  const [accountMode, setAccountMode] = useState('login')
  const setup = new URLSearchParams(useSyncExternalStore(subscribeToSetupLink, getSetupHash).slice(1))
  const signup = setup.get('signup')
  const invite = setup.get('invite')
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

  function clearSetupLink() {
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
      setAccountMode('login')
      setSession(null)
      setError('')
    } catch (problem) { setError(problem.message) }
    finally { setSigningOut(false) }
  }

  if (signup || invite) return <AccountForm key={signup || invite} mode={signup ? 'complete-signup' : 'accept-invite'} token={signup || invite} onSwitch={() => { clearSetupLink(); setAccountMode('login') }} onSuccess={() => { clearSetupLink(); refreshSession() }} />
  if (session === undefined) return <AccessPanel title="Connecting to Laneform"><p className="muted" role="status">Checking your session...</p></AccessPanel>
  if (!session && error) return <AccessPanel title="Unable to connect"><p role="alert" className="field-error">{error}</p><button className="button secondary" onClick={refreshSession}>Try again</button></AccessPanel>
  if (!session) return <AccountForm key={accountMode} mode={accountMode} onSuccess={refreshSession} onSwitch={() => setAccountMode((current) => current === 'login' ? 'signup' : 'login')} />
  const project = session.projects.find((entry) => entry.id === activeProjectId) ?? session.projects[0]
  return <Workspace key={`${session.user.id}:${project?.id ?? ''}`} user={presentPerson(session.user)} project={project} projects={session.projects} onProjectSelect={selectProject} onProjectCreated={projectCreated} onProjectChanged={projectChanged} onAccessChanged={refreshSession} onSignOut={signOut} signingOut={signingOut} sessionError={error} />
}

export default App
