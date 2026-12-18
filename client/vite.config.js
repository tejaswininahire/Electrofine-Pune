import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import react from '@vitejs/plugin-react'
import { defineConfig } from 'vite'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const GALLERY_ROOT = path.resolve(__dirname, 'public', 'gallery')
const GALLERY_FOLDERS = [
  'five-years-of-excellence',
  'industrial-visits-awareness',
  'workshops-seminars',
]
const GALLERY_EXTENSIONS = new Set(['.webp'])
const GALLERY_VIRTUAL_ID = 'virtual:gallery-manifest'
const GALLERY_RESOLVED_ID = `\0${GALLERY_VIRTUAL_ID}`

function isRegularFile(filePath) {
  try {
    return fs.statSync(filePath).isFile()
  } catch {
    return false
  }
}

function readGalleryManifest() {
  const manifest = {}
  for (const folder of GALLERY_FOLDERS) {
    const folderDir = path.join(GALLERY_ROOT, folder)
    if (!fs.existsSync(folderDir)) {
      manifest[folder] = []
      continue
    }
    const files = fs
      .readdirSync(folderDir)
      .filter(
        (name) =>
          GALLERY_EXTENSIONS.has(path.extname(name).toLowerCase()) &&
          isRegularFile(path.join(folderDir, name))
      )
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }))

    manifest[folder] = files.map((file) => `/gallery/${folder}/${encodeURIComponent(file)}`)
  }
  return manifest
}

function galleryManifestPlugin() {
  return {
    name: 'electrofine-gallery-manifest',
    resolveId(id) {
      if (id === GALLERY_VIRTUAL_ID) return GALLERY_RESOLVED_ID
      return null
    },
    load(id) {
      if (id === GALLERY_RESOLVED_ID) {
        return `export default ${JSON.stringify(readGalleryManifest())};`
      }
      return null
    },
    generateBundle() {
      this.emitFile({
        type: 'asset',
        fileName: 'gallery-manifest.json',
        source: JSON.stringify(readGalleryManifest()),
      })
    },
    configureServer(server) {
      server.middlewares.use('/gallery-manifest.json', (req, res, next) => {
        if (req.method !== 'GET' && req.method !== 'HEAD') return next()
        res.setHeader('Content-Type', 'application/json')
        res.setHeader('Cache-Control', 'no-store')
        res.end(JSON.stringify(readGalleryManifest()))
      })

      server.watcher.add(GALLERY_ROOT)
      const refreshIfGalleryChanged = (changedPath) => {
        const normalizedChanged = path.resolve(changedPath).toLowerCase()
        const normalizedRoot = GALLERY_ROOT.toLowerCase()
        if (!normalizedChanged.startsWith(normalizedRoot)) return
        const mod = server.moduleGraph.getModuleById(GALLERY_RESOLVED_ID)
        if (mod) {
          server.moduleGraph.invalidateModule(mod)
        }
        server.ws.send({ type: 'full-reload' })
      }
      server.watcher.on('add', refreshIfGalleryChanged)
      server.watcher.on('unlink', refreshIfGalleryChanged)
    },
  }
}

// https://vite.dev/config/
export default defineConfig({
  plugins: [react(), galleryManifestPlugin()],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('firebase')) {
            return 'firebase-vendor'
          }
          if (id.includes('node_modules')) {
            return 'vendor'
          }
          return undefined
        },
      },
    },
  },
})
