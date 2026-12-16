import process from 'node:process'
import { defineConfig, loadEnv } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['FRONTEND_', 'WORKSPACE_API_TARGET'])
  const rawPort = env.FRONTEND_PORT || '5174'
  const port = Number(rawPort)
  if (!/^\d+$/.test(rawPort) || port < 1 || port > 65535) throw new Error('FRONTEND_PORT must be an integer between 1 and 65535.')

  return {
    server: {
      host: env.FRONTEND_HOST || '127.0.0.1',
      port,
      strictPort: true,
      proxy: { '/api': env.WORKSPACE_API_TARGET || 'http://127.0.0.1:5000' },
    },
    plugins: [
      react({ babel: { plugins: [['babel-plugin-react-compiler']] } }),
      tailwindcss(),
    ],
  }
})

