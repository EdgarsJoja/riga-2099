import { defineConfig, type ViteDevServer } from 'vite'
// @ts-ignore plain JavaScript
import { attachCoop } from './server/coop.mjs'

// Relative paths, so the built demo can be hosted in any folder. The co-op world also runs inside the dev server.
export default defineConfig({ base: './', build: { chunkSizeWarningLimit: 900 }, plugins: [{ name: 'coop', configureServer(s: ViteDevServer) { if (s.httpServer) attachCoop(s.httpServer) } }] })
