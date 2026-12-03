import { createHash } from 'node:crypto'
import { readdir, readFile, writeFile } from 'node:fs/promises'
import { join, relative, resolve, sep } from 'node:path'
import { defineConfig } from 'vite'
import type { Plugin, ResolvedConfig } from 'vite'
import react from '@vitejs/plugin-react'

function offlineBundle(): Plugin {
  let config: ResolvedConfig
  const digest = (bytes: Uint8Array | string) => createHash('sha256').update(bytes).digest('hex')
  async function filesIn(directory: string): Promise<string[]> {
    const entries = await readdir(directory, { withFileTypes: true })
    const nested = await Promise.all(
      entries.map((entry) =>
        entry.isDirectory() ? filesIn(join(directory, entry.name)) : [join(directory, entry.name)],
      ),
    )
    return nested.flat()
  }
  return {
    name: 'pixel-beads-offline-bundle',
    apply: 'build',
    configResolved(value) {
      config = value
    },
    async closeBundle() {
      const output = resolve(config.root, config.build.outDir)
      const template = await readFile(resolve(config.publicDir, 'sw.js'), 'utf8')
      // Walk the final directory, including separate Worker and dynamic chunks.
      const files = (await filesIn(output))
        .filter((file) => !['sw.js', 'precache-manifest.json'].includes(relative(output, file)))
        .sort()
      const assets = await Promise.all(
        files.map(async (file) => ({
          url: `./${relative(output, file).split(sep).join('/')}`,
          revision: digest(await readFile(file)),
        })),
      )
      const version = digest(template + JSON.stringify(assets)).slice(0, 20)
      const source = template
        .replace('"__BUILD_VERSION__"', JSON.stringify(version))
        .replace('/* __PRECACHE_ASSETS__ */ []', JSON.stringify(assets))
      if (source.includes('__PRECACHE_ASSETS__') || source.includes('__BUILD_VERSION__'))
        throw new Error('Offline worker placeholders were not replaced.')
      await writeFile(join(output, 'sw.js'), source)
      await writeFile(
        join(output, 'precache-manifest.json'),
        JSON.stringify({ version, assets }, null, 2),
      )
    },
  }
}

export default defineConfig({
  plugins: [react(), offlineBundle()],
  base: './',
  server: {
    watch: { ignored: ['**/test-results*/**', '**/playwright-report/**', '**/releases/**'] },
  },
  build: { target: 'es2022' },
})
