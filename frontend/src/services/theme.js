const themeKey = 'laneform-theme'

export function readTheme() {
  try {
    return localStorage.getItem(themeKey) === 'dark' ? 'dark' : 'light'
  } catch {
    return document.documentElement.dataset.theme === 'dark' ? 'dark' : 'light'
  }
}

export function applyTheme(theme) {
  document.documentElement.dataset.theme = theme
}

export function saveTheme(theme) {
  applyTheme(theme)
  try {
    localStorage.setItem(themeKey, theme)
  } catch {
    // The current page can still switch themes without storage.
  }
}
