import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import tailwindcss from '@tailwindcss/vite'
import path from 'node:path'
import { createAppDatabase } from './server/app-database.mjs'

const appDatabasePlugin = {
  name: 'fli-app-database',
  async configureServer(server) {
    const appDatabase = await createAppDatabase({
      databasePath: path.join(process.cwd(), 'data', 'pinnacle.sqlite')
    })
    server.middlewares.use((request, response, next) => {
      const pathname = new URL(request.url || '/', 'http://localhost').pathname
      const isAppDatabaseRoute =
        pathname.startsWith('/api/auth/') ||
        pathname === '/api/app-data' ||
        pathname === '/api/leaves' ||
        /^\/api\/leaves\/[^/]+\/action$/.test(pathname) ||
        pathname === '/api/calendar-events' ||
        pathname === '/api/profile' ||
        pathname === '/api/notifications' ||
        /^\/api\/notifications\/[^/]+\/read$/.test(pathname)
      if (!isAppDatabaseRoute) {
        next()
        return
      }
      const requestUrl = new URL(request.url, 'http://localhost')
      void appDatabase.handleRequest(request, response, requestUrl)
        .then(handled => {
          if (!handled) next()
        })
    })
    server.httpServer?.once('close', () => appDatabase.close())
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), appDatabasePlugin],
})
