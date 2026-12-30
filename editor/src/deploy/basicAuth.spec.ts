// @vitest-environment node
import { execFileSync } from 'node:child_process'
import { existsSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const editorRoot = resolve(__dirname, '../..')
const read = (path: string) => readFileSync(join(editorRoot, path), 'utf8')

const vcapServices = JSON.stringify({
  'user-provided': [
    {
      name: 'datagov-inventory-secrets',
      credentials: { PROXY_USER: 'tester', PROXY_PASSWORD: 'correct horse' },
    },
  ],
})

function runProfile(env: Record<string, string>) {
  const home = mkdtempSync(join(tmpdir(), 'profile-'))
  const profileRunner = join(home, 'run-profile.sh')
  writeFileSync(profileRunner, `#!/usr/bin/env bash
source ${join(editorRoot, 'cf/.profile')}
echo startup-continued
`)
  const output = execFileSync('bash', [profileRunner], {
    env: { PATH: process.env.PATH ?? '', HOME: home, ...env },
    encoding: 'utf8',
  })
  return { htpasswd: join(home, '.htpasswd'), output }
}

describe('cf/.profile', () => {
  it('writes an apr1 htpasswd entry for the proxy credentials', () => {
    const { htpasswd } = runProfile({ VCAP_SERVICES: vcapServices, BASIC_AUTH_ENABLED: 'true' })
    const [user, hash] = readFileSync(htpasswd, 'utf8').trim().split(':')
    const salt = hash.split('$')[2]
    expect(user).toBe('tester')
    expect(hash).toBe(
      execFileSync('openssl', ['passwd', '-apr1', '-salt', salt, 'correct horse'], {
        encoding: 'utf8',
      }).trim(),
    )
  })

  it('does not write the password in plain text', () => {
    const { htpasswd } = runProfile({ VCAP_SERVICES: vcapServices, BASIC_AUTH_ENABLED: 'true' })
    expect(readFileSync(htpasswd, 'utf8')).not.toContain('correct horse')
  })

  it.each([
    ['the service is not bound', '{}'],
    ['PROXY_USER is missing', JSON.stringify({ 'user-provided': [{ name: 'datagov-inventory-secrets', credentials: { PROXY_PASSWORD: 'x' } }] })],
    ['PROXY_PASSWORD is empty', JSON.stringify({ 'user-provided': [{ name: 'datagov-inventory-secrets', credentials: { PROXY_USER: 'tester', PROXY_PASSWORD: '' } }] })],
  ])('fails the push when %s', (_case, services) => {
    expect(() => runProfile({ VCAP_SERVICES: services, BASIC_AUTH_ENABLED: 'true' })).toThrow()
  })

  it('writes nothing when basic auth is disabled', () => {
    const { htpasswd } = runProfile({ VCAP_SERVICES: '{}', BASIC_AUTH_ENABLED: 'false' })
    expect(existsSync(htpasswd)).toBe(false)
  })

  it.each(['false', 'true'])('lets the shell continue to the start command when BASIC_AUTH_ENABLED is %s', (enabled) => {
    const { output } = runProfile({ VCAP_SERVICES: vcapServices, BASIC_AUTH_ENABLED: enabled })
    expect(output).toContain('startup-continued')
  })
})

describe('nginx.conf', () => {
  const nginx = read('cf/nginx.conf')

  it('requires basic auth against the generated htpasswd file', () => {
    expect(nginx).toMatch(/auth_basic\s+\$basic_auth_realm;/)
    expect(nginx).toContain('auth_basic_user_file /home/vcap/app/.htpasswd;')
  })

  it('turns auth off only when BASIC_AUTH_ENABLED is exactly false', () => {
    expect(nginx).toMatch(/default\s+"[^"]+";/)
    expect(nginx).toMatch(/"false"\s+off;/)
  })
})

describe('cloud.gov configuration', () => {
  const manifest = read('manifest.yml')
  const vars = (space: string) => read(`vars.${space}.yml`)

  it('uses a port health check so a gated / does not fail deploys', () => {
    expect(manifest).toContain('health-check-type: port')
    expect(manifest).not.toContain('health-check-http-endpoint')
  })

  it('takes services and the auth switch from the vars file', () => {
    expect(manifest).toMatch(/services:\s*\(\(services\)\)/)
    expect(manifest).toMatch(/BASIC_AUTH_ENABLED:\s*\(\(basic_auth_enabled\)\)/)
  })

  it.each(['development', 'staging'])('locks %s behind basic auth', (space) => {
    expect(vars(space)).toContain('datagov-inventory-secrets')
    expect(vars(space)).toMatch(/basic_auth_enabled:\s*"true"/)
  })

  it('keeps prod public and unbound from the secrets service', () => {
    expect(vars('prod')).not.toContain('datagov-inventory-secrets')
    expect(vars('prod')).toMatch(/basic_auth_enabled:\s*"false"/)
  })
})
