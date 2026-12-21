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
    <div className="access-heading"><div className="wordmark"><img src="/laneform.svg" width="34" height="34" alt="" />Laneform<span>.</span></div></div>
    <h1>{title}</h1>{children}
  </section></main>
}

function AccountForm({ mode, token, onSuccess, onSwitch, onReset }) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [requested, setRequested] = useState(false)
  const [canResend, setCanResend] = useState(false)
  const [notice, setNotice] = useState('')
  const signingIn = mode === 'login'
  const requesting = mode === 'signup'
  const resetting = mode === 'reset'
  const completing = Boolean(token)
  if (requested) return <AccessPanel title="Check your email">
    <p role="status" className="muted">{resetting ? 'If a Firebase account exists for this address, a password reset link is on its way. Follow the email, then sign in here.' : 'If the address is available, you’ll receive a verification link. Open it, then sign in with the password you chose. Already have an account? Sign in as usual.'}</p>
    <button type="button" className="button primary" onClick={onSwitch}>Back to sign in</button>
    <button type="button" className="text-button" onClick={() => setRequested(false)}>Use a different email</button>
  </AccessPanel>

  return <AccessPanel title={signingIn ? 'Sign in to Laneform' : resetting ? 'Reset your password' : completing ? 'Set up your account' : 'Create a Laneform account'}>
    <form className="access-form" onSubmit={async (event) => {
      event.preventDefault()
      const fields = Object.fromEntries(new FormData(event.currentTarget))
      const resend = event.nativeEvent.submitter?.value === 'resend-verification'
      setBusy(true)
      setError('')
      setNotice('')
      try {
        await apiRequest(`auth/${resend ? 'resend-verification' : resetting ? 'password-reset' : mode}`, { method: 'POST', body: completing ? { ...fields, token } : fields })
        if (resend) setNotice('Verification email sent. Check your inbox and spam folder, then sign in here.')
        else if (requesting || resetting) setRequested(true)
        else onSuccess()
      } catch (problem) {
        if (signingIn && !resend) setCanResend(problem.code === 'EMAIL_NOT_VERIFIED')
        setError(problem.message)
      }
      finally { setBusy(false) }
    }}>
      {!signingIn && !resetting && <label className="field">Full name<input name="name" autoComplete="name" maxLength={80} required autoFocus disabled={busy} /></label>}
      {!completing && <label className="field">Email address<input name="email" type="email" autoComplete="username" maxLength={254} required autoFocus={signingIn || resetting} disabled={busy} /></label>}
      {!resetting && <label className="field">Password<input name="password" type="password" autoComplete={signingIn ? 'current-password' : 'new-password'} aria-describedby={signingIn ? undefined : 'password-requirement'} minLength={signingIn ? undefined : 12} maxLength={72} required disabled={busy} /></label>}
      {!signingIn && !resetting && <p className="muted" id="password-requirement">Use at least 12 characters.</p>}
      {error && <p className="field-error" role="alert">{error}</p>}
      {notice && <p className="muted" role="status">{notice}</p>}
      <button className="button primary" type="submit" disabled={busy}>{busy ? 'Please wait...' : signingIn ? 'Sign in' : resetting ? 'Send reset link' : 'Create account'} <ArrowRight size={16} /></button>
      {canResend && <button type="submit" className="text-button" value="resend-verification" disabled={busy}>Resend verification email</button>}
      {signingIn && <button type="button" className="text-button" disabled={busy} onClick={onReset}>Forgot password?</button>}
      <button type="button" className="text-button" disabled={busy} onClick={onSwitch}>{signingIn ? 'Create an account' : 'Back to sign in'}</button>
    </form>
  </AccessPanel>
}

function App() {
  const [session, setSession] = useState(undefined)
  const [error, setError] = useState('')
  const [activeProjectId, setActiveProjectId] = useState(() => new URLSearchParams(location.search).get('project'))
  const [incomingIssue, setIncomingIssue] = useState(() => {
    const params = new URLSearchParams(location.search)
    return params.get('project') && params.get('issue') ? { projectId: params.get('project'), issueId: params.get('issue') } : null
  })
  const clearIncomingIssue = useCallback(() => {
    const url = new URL(location.href)
    url.searchParams.delete('issue')
    history.replaceState(history.state, '', url)
    setIncomingIssue(null)
  }, [])
  const [accountMode, setAccountMode] = useState('login')
  const setup = new URLSearchParams(useSyncExternalStore(subscribeToSetupLink, getSetupHash).slice(1))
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

  function selectProject(id, issueId) {
    const url = new URL(location.href)
    url.searchParams.set('project', id)
    if (issueId) url.searchParams.set('issue', issueId)
    else url.searchParams.delete('issue')
    history.replaceState(history.state, '', url)
    setIncomingIssue(issueId ? { projectId: id, issueId } : null)
    setActiveProjectId(id)
    if (issueId && !session.projects.some((entry) => entry.id === id)) refreshSession()
  }

  function projectCreated(project) {
    setSession((current) => ({ ...current, projects: [...current.projects, project] }))
    selectProject(project.id)
  }

  const projectChanged = useCallback((id, name, role, archived) => {
    setSession((current) => current && ({ ...current, projects: current.projects.map((project) => project.id === id ? { ...project, name, role, archived: archived ?? project.archived } : project) }))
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

  if (invite) return <AccountForm key={invite} mode="accept-invite" token={invite} onSwitch={() => { clearSetupLink(); setAccountMode('login') }} onSuccess={() => { clearSetupLink(); refreshSession() }} />
  if (setup.has('signup')) return <AccessPanel title="This setup link is no longer supported">
    <p className="muted">Start a new signup to receive a verification email.</p>
    <button type="button" className="button primary" onClick={() => { clearSetupLink(); setAccountMode('signup') }}>Create an account</button>
    <button type="button" className="text-button" onClick={() => { clearSetupLink(); setAccountMode('login') }}>Back to sign in</button>
  </AccessPanel>
  if (session === undefined) return <AccessPanel title="Connecting to Laneform"><p className="muted" role="status">Checking your session...</p></AccessPanel>
  if (!session && error) return <AccessPanel title="Unable to connect"><p role="alert" className="field-error">{error}</p><button className="button secondary" onClick={refreshSession}>Try again</button></AccessPanel>
  if (!session) return <AccountForm key={accountMode} mode={accountMode} onSuccess={refreshSession} onReset={() => setAccountMode('reset')} onSwitch={() => setAccountMode((current) => current === 'login' ? 'signup' : 'login')} />
  const project = session.projects.find((entry) => entry.id === activeProjectId) ?? session.projects.find((entry) => !entry.archived) ?? session.projects[0]
  return <Workspace key={`${session.user.id}:${project?.id ?? ''}`} user={presentPerson(session.user)} project={project} projects={session.projects} initialIssueId={incomingIssue?.projectId === project?.id ? incomingIssue?.issueId : undefined} onInitialIssueHandled={clearIncomingIssue} onProjectSelect={selectProject} onProjectCreated={projectCreated} onProjectChanged={projectChanged} onAccessChanged={refreshSession} onSignOut={signOut} signingOut={signingOut} sessionError={error} />
}

export default App
