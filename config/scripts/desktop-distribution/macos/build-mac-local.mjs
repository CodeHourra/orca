import { execFileSync } from 'node:child_process'
import { existsSync, lstatSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'

export function createLocalBuildVersion(baseVersion, timestamp, commit) {
  if (!/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/.test(baseVersion)) {
    throw new Error(`Package version is not valid semver: ${baseVersion}`)
  }
  if (!Number.isSafeInteger(timestamp) || timestamp <= 0) {
    throw new Error('Local build timestamp is invalid.')
  }
  const sanitizedCommit = commit.replace(/[^0-9A-Za-z-]/g, '').slice(0, 12)
  if (!sanitizedCommit) {
    throw new Error('Git commit identity is empty.')
  }
  const suffix = `local.${timestamp}.${sanitizedCommit}`
  return baseVersion.includes('-') ? `${baseVersion}.${suffix}` : `${baseVersion}-${suffix}`
}

export function getLocalBuildIdentity() {
  const packageJson = JSON.parse(readFileSync(resolve('package.json'), 'utf8'))
  const commit = execFileSync('git', ['rev-parse', '--short=12', 'HEAD'], {
    encoding: 'utf8'
  }).trim()
  return {
    commit,
    version: createLocalBuildVersion(packageJson.version, Date.now(), commit)
  }
}

export function buildMacLocalElectronBuilderArgs({
  env = process.env,
  hostArch = process.arch,
  extraArgs = []
} = {}) {
  const full = env.ORCA_LOCAL_MAC_FULL === '1'
  const arch = env.ORCA_LOCAL_MAC_ARCH || hostArch
  const hasExplicitArch = extraArgs.some(
    (arg) => arg === '--x64' || arg === '--arm64' || arg === '--universal'
  )
  const archFlag = arch === 'arm64' ? '--arm64' : arch === 'x64' ? '--x64' : null
  const args = [
    'exec',
    'electron-builder',
    '--config',
    'config/electron-builder.config.cjs',
    '--mac'
  ]
  if (!full && !hasExplicitArch) {
    if (!archFlag) throw new Error(`Unsupported local mac build architecture: ${arch}`)
    args.push('dmg', archFlag, '--publish', 'never')
  }
  const configuredBunAot = env.ORCA_BUNDLED_BUN_AOT_RUNTIME?.trim()
  // Restrict to host arch unless the configured path explicitly provides both macOS slices.
  // Explicit target names (`dmg zip`) prevent electron-builder from expanding `mac.target` back to both arches.
  if (!hasExplicitArch && configuredBunAot && !configuredBunAot.includes('${arch}')) {
    const resolved = resolve(configuredBunAot)
    const hasBothMacSlices =
      existsSync(resolved) &&
      lstatSync(resolved).isDirectory() &&
      existsSync(join(resolved, 'orca-runtime-darwin-x64')) &&
      existsSync(join(resolved, 'orca-runtime-darwin-arm64'))
    if (!hasBothMacSlices && (hostArch === 'x64' || hostArch === 'arm64')) {
      args.push('dmg', 'zip', `--${hostArch}`)
    }
  }
  args.push(...extraArgs)
  if (full && !args.includes('--publish')) args.push('--publish', 'never')
  return args
}

if (process.argv[1] && resolve(process.argv[1]) === resolve(import.meta.filename)) {
  const identity = getLocalBuildIdentity()
  const version = process.env.ORCA_LOCAL_BUILD_VERSION?.trim() || identity.version
  const skipSign = process.env.ORCA_LOCAL_MAC_SKIP_SIGN === '1'
  const full = process.env.ORCA_LOCAL_MAC_FULL === '1'
  const scope = full ? 'dmg+zip x64+arm64' : `dmg ${process.env.ORCA_LOCAL_MAC_ARCH || process.arch}`
  console.log(
    `[build:mac] local update version ${version} (productName=AgentIDE, ${scope}, ${skipSign ? 'unsigned' : 'signed'})`
  )
  execFileSync(
    process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm',
    buildMacLocalElectronBuilderArgs({ extraArgs: process.argv.slice(2) }),
    {
      env: {
        ...process.env,
        ORCA_BUILD_COMMIT: process.env.ORCA_BUILD_COMMIT?.trim() || identity.commit,
        ORCA_LOCAL_BUILD_VERSION: version,
        ...(skipSign
          ? {
              CSC_IDENTITY_AUTO_DISCOVERY: 'false',
              CSC_NAME: '-'
            }
          : {})
      },
      stdio: 'inherit'
    }
  )
}
