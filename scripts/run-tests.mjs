/**
 * tests/*.test.ts を実行する（npm test）。追加ライブラリは使わない。
 * アプリのソースは拡張子なしの import を使っていて Node.js では直接読めないため、
 * Vite でテストごとに1ファイルへまとめてから、Node.js 標準のテストランナーで実行する。
 */
import { spawnSync } from 'node:child_process'
import { readdirSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { build } from 'vite'

const root = resolve(import.meta.dirname, '..')
const outDir = join(root, 'node_modules', '.tmp', 'tests')
const tests = readdirSync(join(root, 'tests')).filter((name) => name.endsWith('.test.ts'))

rmSync(outDir, { recursive: true, force: true })
const outputs = []
for (const name of tests) {
  const out = name.replace(/\.ts$/, '.mjs')
  await build({
    configFile: false,
    logLevel: 'error',
    build: {
      ssr: join(root, 'tests', name),
      outDir,
      emptyOutDir: false,
      rollupOptions: { output: { entryFileNames: out } },
    },
  })
  outputs.push(join(outDir, out))
}

const result = spawnSync(process.execPath, ['--test', ...outputs], { stdio: 'inherit' })
process.exit(result.status ?? 1)
