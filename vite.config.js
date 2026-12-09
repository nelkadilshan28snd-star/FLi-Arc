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
      if (!request.url?.startsWith('/api/auth/') && !request.url?.startsWith('/api/app-data')) {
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
