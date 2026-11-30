import { networkInterfaces } from 'node:os'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'
import type { Plugin } from 'vite'

/**
 * Prints every non-internal IPv4 address the dev server can be reached on.
 * Vite itself only prints a Network URL when host is set; this makes the list
 * explicit (including multiple interfaces).
 */
function networkInfoPlugin(): Plugin {
  return {
    name: 'network-info',
    configureServer(server) {
      const httpServer = server.httpServer
      if (!httpServer) return
      httpServer.once('listening', () => {
        const address = httpServer.address()
        const port =
          address && typeof address === 'object'
            ? address.port
            : (server.config.server.port ?? 5173)
        const urls: string[] = []
        for (const [name, interfaces] of Object.entries(networkInterfaces())) {
          for (const iface of interfaces ?? []) {
            if (iface.family === 'IPv4' && !iface.internal) {
              urls.push(`  ${name}: http://${iface.address}:${port}/`)
            }
          }
        }
        if (urls.length > 0) {
          server.config.logger.info('\n  Available on the network:')
          for (const url of urls) server.config.logger.info(url)
        } else {
          server.config.logger.warn('  No external IPv4 network interfaces detected.')
        }
      })
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), networkInfoPlugin()],
  server: {
    host: '0.0.0.0',
  },
})
