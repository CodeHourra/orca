import { describe, expect, it } from 'vitest'
import { buildMacLocalElectronBuilderArgs, createLocalBuildVersion } from './build-mac-local.mjs'

describe('createLocalBuildVersion', () => {
  it('creates unique valid prerelease versions without changing the release base', () => {
    expect(createLocalBuildVersion('1.4.159-rc.0', 123456, 'abc123')).toBe(
      '1.4.159-rc.0.local.123456.abc123'
    )
    expect(createLocalBuildVersion('1.4.159', 123456, 'abc123')).toBe('1.4.159-local.123456.abc123')
  })

  it('sanitizes commit identifiers', () => {
    expect(createLocalBuildVersion('1.0.0', 1, 'abc/def')).toBe('1.0.0-local.1.abcdef')
  })
})

describe('buildMacLocalElectronBuilderArgs', () => {
  it('defaults to a host-arch DMG-only package for local verification', () => {
    expect(buildMacLocalElectronBuilderArgs({ hostArch: 'arm64' })).toEqual([
      'exec',
      'electron-builder',
      '--config',
      'config/electron-builder.config.cjs',
      '--mac',
      'dmg',
      '--arm64',
      '--publish',
      'never'
    ])
    expect(buildMacLocalElectronBuilderArgs({ hostArch: 'x64' })).toEqual([
      'exec',
      'electron-builder',
      '--config',
      'config/electron-builder.config.cjs',
      '--mac',
      'dmg',
      '--x64',
      '--publish',
      'never'
    ])
  })

  it('keeps the dual-arch dmg+zip path behind an explicit full flag', () => {
    expect(buildMacLocalElectronBuilderArgs({ env: { ORCA_LOCAL_MAC_FULL: '1' } })).toEqual([
      'exec',
      'electron-builder',
      '--config',
      'config/electron-builder.config.cjs',
      '--mac',
      '--publish',
      'never'
    ])
  })
})
