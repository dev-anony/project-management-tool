import { useState } from 'react'
import { Moon, Sun } from 'lucide-react'
import { readTheme, saveTheme } from '../services/theme.js'

export default function ThemeToggle() {
  const [dark, setDark] = useState(() => readTheme() === 'dark')
  const title = dark ? 'Switch to light mode' : 'Switch to dark mode'
  return <button type="button" className="icon-button theme-toggle" aria-label="Dark mode" aria-pressed={dark} title={title}
    onClick={() => { saveTheme(dark ? 'light' : 'dark'); setDark(!dark) }}>
    {dark ? <Sun size={17} aria-hidden="true" /> : <Moon size={17} aria-hidden="true" />}
  </button>
}
