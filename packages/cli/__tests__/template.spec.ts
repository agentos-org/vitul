// Copyright 2019-2024 Tauri Programme within The Commons Conservancy
// SPDX-License-Identifier: Apache-2.0
// SPDX-License-Identifier: MIT

import { resolve } from 'node:path'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { beforeAll, describe, expect, it } from 'vitest'

// Build CLI before tests, for local usage only.
// CI builds the CLI on different platforms and architectures
if (!process.env.CI) {
  beforeAll(
    () => {
      const cliDir = resolve(__dirname, '..')
      exec('pnpm', ['build:debug'], { cwd: cliDir })
    },
    15 * 60 * 1000
  )
}

const cliVersion = JSON.parse(
  readFileSync(resolve(__dirname, '../package.json'), 'utf8')
).version

describe('[CLI] @litevar/vitul-cli', () => {
  it.each(['--version', '-V'])('reports the npm CLI version via %s', (flag) => {
    const result = spawnSync(
      process.execPath,
      [resolve(__dirname, '../vitul.js'), flag],
      { encoding: 'utf8' }
    )
    expect(result.status).toBe(0)
    expect(result.stdout.trim()).toBe(`vitul ${cliVersion}`)
  })

  it.each(['mp-agentos', 'mp-wechat'])(
    'uses the current CLI and shared SDK in the %s template',
    async (target) => {
      const root = mkdtempSync(resolve(tmpdir(), 'vitul-mp-test-'))
      try {
        const cli = await import('../main.js')
        await cli.runVitul(['create', root, '--template', target])
        const manifest = JSON.parse(
          readFileSync(resolve(root, 'package.json'), 'utf8')
        )
        const sdk = JSON.parse(
          readFileSync(resolve(__dirname, '../../mp/package.json'), 'utf8')
        )
        expect(manifest.dependencies[sdk.name]).toBe(`^${sdk.version}`)
        expect(manifest.devDependencies['@litevar/vitul-cli']).toBe(
          `^${cliVersion}`
        )
      } finally {
        rmSync(root, { recursive: true, force: true })
      }
    }
  )

  it(
    'creates an OpenTool-first project with the preset React and pnpm stack',
    { timeout: 15 * 60 * 1000 },
    async () => {
      const cwd = process.cwd()
      const testRoot = mkdtempSync(resolve(tmpdir(), 'vitul-cli-test-'))
      try {
        process.chdir(testRoot)

        const cli = await import('../main.js')
        await cli.runVitul([
          'create',
          '.',
          '--yes',
          '--identifier',
          'com.litevar.agentos.timeMemo',
          '--product-name',
          'Time Memo',
          '--window-title',
          'Time Memo Desktop'
        ])

        const projectRoot = testRoot
        expect(existsSync(resolve(projectRoot, 'src/host-context.ts'))).toBe(
          true
        )
        expect(existsSync(resolve(projectRoot, 'src/messages.ts'))).toBe(true)
        const projectConfig = JSON.parse(
          readFileSync(resolve(projectRoot, 'vitul.conf.json'), 'utf8')
        )
        const packageJson = JSON.parse(
          readFileSync(resolve(projectRoot, 'package.json'), 'utf8')
        )
        const cargoToml = readFileSync(
          resolve(projectRoot, 'src-vitul/Cargo.toml'),
          'utf8'
        )
        const runtimeBuildRs = readFileSync(
          resolve(projectRoot, 'src-vitul/build.rs'),
          'utf8'
        )
        const runtimeLibRs = readFileSync(
          resolve(projectRoot, 'src-vitul/src/lib.rs'),
          'utf8'
        )
        const backendMain = readFileSync(
          resolve(projectRoot, 'backend/src/main.rs'),
          'utf8'
        )

        const viteConfig = readFileSync(
          resolve(projectRoot, 'vite.config.ts'),
          'utf8'
        )
        expect(projectConfig.build.devUrl).toBe('http://localhost:1520')
        expect(viteConfig).toMatch(/server:\s*\{\s*port:\s*1520\b/)
        expect(viteConfig).toContain('strictPort: true')
        expect(viteConfig).toMatch(/hmr:\s*host\s*\?\s*\{[^}]*port:\s*1521\b/)
        expect(projectConfig.schemaVersion).toBe(2)
        expect(projectConfig.identifier).toBe('com.litevar.agentos.timeMemo')
        expect(projectConfig.productName).toBe('Time Memo')
        expect(projectConfig.app.windows[0].title).toBe('Time Memo Desktop')
        expect(projectConfig.backend.manifest).toBe('backend/Cargo.toml')
        expect(projectConfig.agentos.targets).toContain('agentos/arm64')
        expect(packageJson.name).not.toBe('vitul-app')
        expect(packageJson.name).toMatch(/^[a-z][a-z0-9_-]*$/)
        expect(packageJson.dependencies['agentos-sdk-ts']).toBe('^6.1.0')
        expect(packageJson.devDependencies['@litevar/vitul-cli']).toBe(
          `^${cliVersion}`
        )
        expect(packageJson.dependencies.react).toBe('^19.1.0')
        expect(packageJson.devDependencies['@vitejs/plugin-react']).toBe(
          '^6.0.2'
        )
        expect(packageJson.devDependencies.tailwindcss).toBe('^4.3.3')
        expect(packageJson.packageManager).toBe('pnpm@12.4.2')
        expect(packageJson.scripts.vitul).toBe('vitul')
        expect(existsSync(resolve(projectRoot, 'src/App.tsx'))).toBe(true)
        expect(existsSync(resolve(projectRoot, 'src/harmonyos.ts'))).toBe(true)
        // Exercise the native binding downloaded by the release job. The
        // wrapper can report the new version even if its binding is stale.
        const harmony = spawnSync(
          process.execPath,
          [resolve(__dirname, '../vitul.js'), 'harmonyos', 'init'],
          { cwd: projectRoot, encoding: 'utf8' }
        )
        if (harmony.error) throw harmony.error
        expect(harmony.status, harmony.stderr).toBe(0)
        const harmonyRoot = resolve(projectRoot, 'src-vitul/gen/harmonyos')
        for (const file of [
          'entry/src/main/module.json5',
          'entry/src/main/ets/pages/Index.ets',
          'entry/src/main/cpp/bridge.cpp',
          'rust/src/mobile.rs'
        ]) {
          expect(existsSync(resolve(harmonyRoot, file)), file).toBe(true)
        }
        expect(cargoToml).toContain(`name = "${packageJson.name}"`)
        expect(existsSync(resolve(projectRoot, 'backend/Cargo.toml'))).toBe(
          true
        )
        expect(existsSync(resolve(projectRoot, 'src-vitul/src/lib.rs'))).toBe(
          true
        )
        expect(
          existsSync(resolve(projectRoot, 'src-vitul/vitul.conf.json'))
        ).toBe(false)
        expect(
          existsSync(resolve(projectRoot, 'src-vitul/tauri.conf.json'))
        ).toBe(false)
        expect(runtimeBuildRs).toContain(
          'fs::copy(vitul_config, desktop_config)'
        )
        expect(runtimeBuildRs).toContain('vitul_build::build()')
        expect(cargoToml).toContain('vitul-build = { package = "tauri-build"')
        expect(runtimeBuildRs).toContain(
          'failed to prepare the generated Vitul runtime config'
        )
        expect(runtimeLibRs).toContain('error while building Vitul application')
        expect(backendMain).toContain(
          'Box<dyn std::error::Error + Send + Sync>'
        )
        expect(backendMain).not.toContain('serde_json::{json, Value}')
        expect(backendMain).toContain('VITUL_DEV_ORIGIN')
        expect(backendMain).toContain('#[cfg(debug_assertions)]')
        expect(backendMain).toContain(
          'development_opentool_rpc_and_cors_work_on_http'
        )

        // A fresh template includes an ICNS, but its macOS build must still
        // derive the managed icon from the editable master rather than keep
        // the old ICNS or select the first low-resolution bundle thumbnail.
        const master = readFileSync(resolve(projectRoot, 'app-icon.png'))
        const windowsIconPath = resolve(projectRoot, 'src-vitul/icons/icon.ico')
        const windowsIcon = readFileSync(windowsIconPath)
        // The desktop CLI's help handling exits its process, so run that
        // projection trigger in a child rather than the Vitest worker.
        const projection = spawnSync(
          process.execPath,
          [resolve(__dirname, '../vitul.js'), 'info', '--help'],
          { cwd: projectRoot, stdio: 'inherit' }
        )
        if (projection.error) throw projection.error
        expect(projection.status).toBe(0)
        const runtimeConfig = JSON.parse(
          readFileSync(
            resolve(projectRoot, 'src-vitul/vitul.conf.json'),
            'utf8'
          )
        )
        const iconMetadata = JSON.parse(
          readFileSync(
            resolve(projectRoot, 'src-vitul/icons/macos/icon.icns.vitul.json'),
            'utf8'
          )
        )
        expect(runtimeConfig.build.devUrl).toBe(projectConfig.build.devUrl)
        expect(runtimeConfig.bundle.icon).toContain('icons/macos/icon.icns')
        expect(runtimeConfig.bundle.icon).not.toContain('icons/icon.icns')
        expect(runtimeConfig.bundle.macosIcon).toBeUndefined()
        expect(iconMetadata.sourceSha256).toBe(
          createHash('sha256').update(master).digest('hex')
        )
        expect(readFileSync(windowsIconPath)).toEqual(windowsIcon)
      } finally {
        process.chdir(cwd)
        rmSync(testRoot, { recursive: true, force: true })
      }
    }
  )
})

function exec(
  bin: string,
  args?: string[],
  opts?: {
    cwd?: string
  }
) {
  const result =
    process.platform === 'win32'
      ? spawnSync('cmd', ['/c', bin, ...(args ?? [])], {
          cwd: opts?.cwd,
          stdio: 'inherit'
        })
      : spawnSync(bin, args, { cwd: opts?.cwd, stdio: 'inherit' })
  if (result.error) throw result.error
  if (result.status !== 0)
    throw new Error(`${bin} failed with status ${result.status}`)
}
