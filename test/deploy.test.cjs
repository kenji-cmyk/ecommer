const { test } = require('node:test')
const assert = require('node:assert/strict')
const { spawnSync } = require('node:child_process')
const { existsSync, mkdtempSync, mkdirSync, writeFileSync, readFileSync, copyFileSync, rmSync } = require('node:fs')
const { tmpdir } = require('node:os')
const { join, resolve } = require('node:path')

const bash = process.platform === 'win32' ? 'C:/Program Files/Git/bin/bash.exe' : '/bin/bash'
const revision = 'a'.repeat(40)
const shellPath = path => path.replaceAll('\\', '/')

function deploy(t, scenario) {
  const directory = mkdtempSync(join(tmpdir(), 'runway-deploy-test-'))
  t.after(() => rmSync(directory, { recursive: true, force: true }))
  const app = join(directory, 'app')
  const release = join(directory, 'release')
  mkdirSync(app)
  mkdirSync(release)
  writeFileSync(join(app, '.env'), 'RUNWAY_FRONTEND_ORIGINS=https://fptu.tech\n')
  writeFileSync(join(app, '.env.auth'), 'RUNWAY_AUTH_USERS=server-only-value\n')
  writeFileSync(join(app, 'compose.yaml'), 'services: {}\n')
  copyFileSync(resolve('scripts/deploy.sh'), join(release, 'deploy.sh'))
  copyFileSync(resolve('compose.deploy.yaml'), join(release, 'compose.deploy.yaml'))
  writeFileSync(join(release, 'runway-image.tar.gz'), '')
  const log = join(directory, 'commands.log')
  const driver = join(directory, 'driver.sh')
  writeFileSync(driver, `#!/usr/bin/env bash
set -euo pipefail
docker() {
  printf '%s | %s\\n' "\${RUNWAY_IMAGE:-none}" "$*" >> "$MOCK_LOG"
  if [[ "$1" == inspect ]]; then
    case "$3" in
      *'.Config.Labels'*) echo existing-project ;;
      *'.Mounts'*) if [[ "$MOCK_SCENARIO" != missing-volume ]]; then echo existing-sqlite-volume; fi ;;
      *) echo sha256:previous-image ;;
    esac
  elif [[ "$1" == compose ]]; then
    case "$*" in
      *' ps --all --quiet runway') if [[ "$MOCK_SCENARIO" != missing-container ]]; then echo existing-container; fi ;;
      *' run --rm --no-deps -T --entrypoint node runway '*) [[ "$MOCK_SCENARIO" != invalid-accounts ]] ;;
      *' up -d '*)
        if [[ "$MOCK_SCENARIO" == unhealthy && "$RUNWAY_IMAGE" != *rollback* ]]; then return 1; fi
        ;;
    esac
  fi
}
export -f docker
bash "$MOCK_SCRIPT" "$MOCK_APP" "$MOCK_REVISION"
`)
  const result = spawnSync(bash, [shellPath(driver)], {
    encoding: 'utf8', timeout: 10_000,
    env: {
      ...process.env, MOCK_SCENARIO: scenario, MOCK_LOG: shellPath(log),
      MOCK_SCRIPT: shellPath(join(release, 'deploy.sh')), MOCK_APP: shellPath(app), MOCK_REVISION: revision,
    },
  })
  return { result, app, release, commands: existsSync(log) ? readFileSync(log, 'utf8') : '' }
}

test('deployment keeps the real volume, project and server authentication configuration', { skip: !existsSync(bash) }, t => {
  const { result, app, release, commands } = deploy(t, 'success')
  assert.equal(result.status, 0, result.stderr + result.stdout)
  const state = readFileSync(join(app, '.deploy/current.env'), 'utf8')
  assert.match(state, /COMPOSE_PROJECT_NAME=existing-project/)
  assert.match(state, /RUNWAY_DATA_VOLUME=existing-sqlite-volume/)
  assert.match(state, new RegExp('RUNWAY_IMAGE=runway-catalog:' + revision))
  assert.match(commands, /--env-file .*\.env\.auth/)
  assert.match(commands, /--project-name existing-project/)
  assert.doesNotMatch(commands, / down|volume rm|db:init/)
  assert.equal(readFileSync(join(app, '.env.auth'), 'utf8'), 'RUNWAY_AUTH_USERS=server-only-value\n')
  assert.equal(existsSync(join(release, 'runway-image.tar.gz')), false)
})

test('an unhealthy release restores the previous image and reports a failed deployment', { skip: !existsSync(bash) }, t => {
  const { result, app, commands } = deploy(t, 'unhealthy')
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Previous image restored/)
  assert.match(commands, new RegExp('runway-catalog:rollback-' + revision + ' \\| .* up -d'))
  assert.equal(existsSync(join(app, '.deploy/current.env')), false)
})

test('invalid accounts are rejected before replacing the production container', { skip: !existsSync(bash) }, t => {
  const { result, commands } = deploy(t, 'invalid-accounts')
  assert.notEqual(result.status, 0)
  assert.doesNotMatch(commands, / up -d /)
})

for (const scenario of ['missing-container', 'missing-volume']) {
  test(`deployment refuses ${scenario} instead of creating a fresh database`, { skip: !existsSync(bash) }, t => {
    const { result, commands } = deploy(t, scenario)
    assert.notEqual(result.status, 0)
    assert.doesNotMatch(commands, /image load| up -d /)
  })
}
