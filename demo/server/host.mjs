// Serves the built game and the co-op world to your local network. Run: npm run coop
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { networkInterfaces } from 'node:os'
import { attachCoop } from './coop.mjs'

const ROOT = fileURLToPath(new URL('../dist', import.meta.url)), PORT = Number(process.env.PORT ?? 5200), HOST = process.env.HOST ?? '0.0.0.0'
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.json': 'application/json', '.css': 'text/css' }
const http = createServer(async (req, res) => {
  try {
    const path = normalize(join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname))), file = path.endsWith(sep) ? join(path, 'index.html') : path
    if (!file.startsWith(ROOT + sep)) throw 0
    const body = await readFile(file); res.writeHead(200, { 'content-type': TYPES[extname(file)] ?? 'application/octet-stream' }); res.end(body)
  } catch { res.writeHead(404); res.end('Not found') }
})
attachCoop(http)
http.listen(PORT, HOST, () => {
  console.log(`Riga 2099 co-op\n  You:     http://localhost:${PORT}/`)
  if (HOST === '0.0.0.0') for (const a of Object.values(networkInterfaces()).flat()) if (a.family === 'IPv4' && !a.internal) console.log(`  Friends: http://${a.address}:${PORT}/`)
})
