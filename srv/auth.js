const cds = require('@sap/cds')
const express = require('express')
const { randomBytes, scrypt, scryptSync, timingSafeEqual, createHash } = require('node:crypto')
const { promisify } = require('node:util')

const ROLE = Object.freeze({ USER: 'User', ADMIN: 'Admin' })
const PASSWORD = Object.freeze({ ALGORITHM: 'scrypt', SALT_BYTES: 16, KEY_BYTES: 64 })
const TOKEN = Object.freeze({ BYTES: 32, HASH_ALGORITHM: 'sha256' })
const INPUT_LIMIT = Object.freeze({ ACCOUNT_ID: 80, PASSWORD: 1024, DISPLAY_NAME: 100 })
const ACCOUNT_ID_PATTERN = /^[\w.@-]+$/
const PASSWORD_HASH_PATTERN = /^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/
const SESSION_TOKEN_PATTERN = /^[a-f0-9]{64}$/
const MILLISECONDS_PER_SECOND = 1000
const deriveKey = promisify(scrypt)

const config = loadConfiguration()
const accounts = loadAccounts(process.env.RUNWAY_AUTH_USERS)
const sessions = new Map()
const loginAttempts = new Map()
const dummyPasswordHash = createPasswordHash(randomBytes(TOKEN.BYTES).toString('hex'))

function loadConfiguration() {
  const defaults = cds.env.runway?.auth
  if (!defaults) {
    throw new Error('Configure runway.auth in .cdsrc.json before starting the server.')
  }

  const settings = { ...defaults }
  const numericSettings = {
    sessionTtlSeconds: 'RUNWAY_AUTH_SESSION_TTL_SECONDS',
    loginWindowSeconds: 'RUNWAY_AUTH_LOGIN_WINDOW_SECONDS',
    maxLoginAttempts: 'RUNWAY_AUTH_MAX_LOGIN_ATTEMPTS',
    cleanupIntervalSeconds: 'RUNWAY_AUTH_CLEANUP_INTERVAL_SECONDS',
    bodyLimitBytes: 'RUNWAY_AUTH_BODY_LIMIT_BYTES',
  }
  for (const [name, environmentKey] of Object.entries(numericSettings)) {
    const value = Number(process.env[environmentKey] ?? defaults[name])
    if (!Number.isSafeInteger(value) || value < 1 || value > Math.floor(Number.MAX_SAFE_INTEGER / MILLISECONDS_PER_SECOND)) {
      throw new Error(`${environmentKey} must be a positive safe integer.`)
    }
    settings[name] = value
  }

  const secure = cds.env.profiles.includes('production')
  const cookieName = process.env.RUNWAY_AUTH_COOKIE_NAME ?? settings.cookieName
  if (typeof cookieName !== 'string' || !/^[A-Za-z0-9_-]+$/.test(cookieName) || (secure && !cookieName.startsWith('__Host-'))) {
    throw new Error('Configure a valid cookie name; production requires the __Host- prefix.')
  }

  if (!Array.isArray(settings.allowedOrigins)) {
    throw new Error('runway.auth.allowedOrigins must be an array of origins.')
  }
  if (settings.allowedOrigins.some(origin => typeof origin !== 'string')) {
    throw new Error('runway.auth.allowedOrigins must contain strings.')
  }
  const origins = [...settings.allowedOrigins, ...(process.env.RUNWAY_FRONTEND_ORIGINS || '').split(',')]
    .map(origin => origin.trim()).filter(Boolean)

  return Object.freeze({
    ...settings,
    cookieName,
    allowedOrigins: new Set(origins),
    sessionTtlMs: settings.sessionTtlSeconds * MILLISECONDS_PER_SECOND,
    loginWindowMs: settings.loginWindowSeconds * MILLISECONDS_PER_SECOND,
    cleanupIntervalMs: settings.cleanupIntervalSeconds * MILLISECONDS_PER_SECOND,
    cookieOptions: Object.freeze({ httpOnly: true, secure, sameSite: 'lax', path: '/' }),
  })
}

function loadAccounts(serializedAccounts) {
  if (!serializedAccounts) {
    throw new Error('Configure RUNWAY_AUTH_USERS before starting the server.')
  }

  let entries
  try {
    entries = JSON.parse(serializedAccounts)
  } catch {
    throw new Error('RUNWAY_AUTH_USERS must contain valid JSON.')
  }
  if (!Array.isArray(entries) || !entries.length) {
    throw new Error('RUNWAY_AUTH_USERS must be a non-empty array.')
  }

  const result = new Map()
  for (const account of entries) {
    const validID = typeof account?.id === 'string' && account.id.length > 0 &&
      account.id.length <= INPUT_LIMIT.ACCOUNT_ID && ACCOUNT_ID_PATTERN.test(account.id)
    if (!validID || !Object.values(ROLE).includes(account.role) ||
        typeof account.passwordHash !== 'string' || !PASSWORD_HASH_PATTERN.test(account.passwordHash) || result.has(account.id)) {
      throw new Error('Invalid or duplicate account in RUNWAY_AUTH_USERS.')
    }

    result.set(account.id, {
      id: account.id,
      name: String(account.name || account.id).slice(0, INPUT_LIMIT.DISPLAY_NAME),
      role: account.role,
      passwordHash: account.passwordHash,
    })
  }

  return result
}

function createPasswordHash(password) {
  const salt = randomBytes(PASSWORD.SALT_BYTES).toString('hex')
  const hash = scryptSync(password, salt, PASSWORD.KEY_BYTES).toString('hex')
  return `${PASSWORD.ALGORITHM}:${salt}:${hash}`
}

async function passwordMatches(password, account) {
  // Unknown users perform the same derivation to avoid disclosing account existence through timing.
  const [, salt, hash] = (account?.passwordHash || dummyPasswordHash).split(':')
  const derived = await deriveKey(password, salt, PASSWORD.KEY_BYTES)
  return timingSafeEqual(derived, Buffer.from(hash, 'hex')) && Boolean(account)
}

function tokenKey(token) {
  return createHash(TOKEN.HASH_ALGORITHM).update(token).digest('hex')
}

function readToken(req) {
  const prefix = `${config.cookieName}=`
  const token = req.headers.cookie?.split(';').map(part => part.trim())
    .find(part => part.startsWith(prefix))?.slice(prefix.length)
  return token && SESSION_TOKEN_PATTERN.test(token) ? token : undefined
}

function getAccount(req) {
  const token = readToken(req)
  const session = token && sessions.get(tokenKey(token))
  if (!session) {
    return null
  }
  if (session.expiresAt <= Date.now()) {
    sessions.delete(tokenKey(token))
    return null
  }
  return accounts.get(session.accountId) || null
}

function revokeSession(req) {
  const token = readToken(req)
  if (token) {
    sessions.delete(tokenKey(token))
  }
}

function createSession(req, res, account, now) {
  revokeSession(req)
  const token = randomBytes(TOKEN.BYTES).toString('hex')
  sessions.set(tokenKey(token), { accountId: account.id, expiresAt: now + config.sessionTtlMs })
  res.cookie(config.cookieName, token, { ...config.cookieOptions, maxAge: config.sessionTtlMs })
}

function publicUser(account) {
  return { id: account.id, name: account.name, role: account.role }
}

function sessionAuth(req, res, next) {
  const account = getAccount(req)
  cds.context.user = account
    ? new cds.User({ id: account.id, roles: account.role === ROLE.ADMIN ? [ROLE.USER, ROLE.ADMIN] : [ROLE.USER] })
    : new cds.User.Anonymous()
  next()
}

function allowOrigin(req, res, next) {
  res.set('Cache-Control', 'no-store')
  const origin = req.headers.origin
  if (origin) {
    const sameOrigin = origin === `${req.protocol}://${req.get('host')}`
    if (!sameOrigin && !config.allowedOrigins.has(origin)) {
      return res.status(403).json({ error: 'Origin is not allowed.' })
    }
    res.set('Access-Control-Allow-Origin', origin)
    res.set('Access-Control-Allow-Credentials', 'true')
    res.vary('Origin')
  }
  if (req.method === 'OPTIONS') {
    res.set('Access-Control-Allow-Methods', 'GET,HEAD,POST,OPTIONS')
    res.set('Access-Control-Allow-Headers', 'Content-Type,X-Runway-Client')
    return res.sendStatus(204)
  }
  next()
}

function validateAuthRequest(req, res, next) {
  res.set('Cache-Control', 'no-store')
  if (req.method === 'POST' && (!req.is('application/json') || req.get('X-Runway-Client') !== 'web')) {
    return res.status(403).json({ error: 'Invalid authentication request.' })
  }
  next()
}

function recordLoginAttempt(ip, now) {
  const previous = loginAttempts.get(ip)
  const attempts = previous?.until > now ? previous : { count: 0, until: now + config.loginWindowMs }
  if (attempts.count >= config.maxLoginAttempts) {
    return Math.ceil((attempts.until - now) / MILLISECONDS_PER_SECOND)
  }
  attempts.count++
  loginAttempts.set(ip, attempts)
  return null
}

function currentUser(req, res) {
  const account = getAccount(req)
  res.json({ user: account ? publicUser(account) : null })
}

async function login(req, res, next) {
  try {
    const now = Date.now()
    const retryAfter = recordLoginAttempt(req.ip, now)
    if (retryAfter !== null) {
      res.set('Retry-After', String(retryAfter))
      return res.status(429).json({ error: 'Too many failed sign-in attempts. Please try again later.' })
    }

    const { username, password } = req.body || {}
    if (typeof username !== 'string' || typeof password !== 'string' ||
        username.length > INPUT_LIMIT.ACCOUNT_ID || password.length > INPUT_LIMIT.PASSWORD) {
      return res.status(400).json({ error: 'Please enter a valid username and password.' })
    }

    const account = accounts.get(username)
    if (!await passwordMatches(password, account)) {
      return res.status(401).json({ error: 'Incorrect username or password.' })
    }

    loginAttempts.delete(req.ip)
    createSession(req, res, account, now)
    res.json({ user: publicUser(account) })
  } catch (error) {
    next(error)
  }
}

function logout(req, res) {
  revokeSession(req)
  res.clearCookie(config.cookieName, config.cookieOptions)
  res.json({ user: null })
}

function mountAuth(app) {
  // These checks also protect CAP routes and must run before CAP's CORS middleware.
  app.use(allowOrigin)
  const router = express.Router()
  router.use(validateAuthRequest)
  router.use(express.json({ limit: config.bodyLimitBytes }))
  router.get('/me', currentUser)
  router.post('/login', login)
  router.post('/logout', logout)
  app.use('/auth', router)
}

function removeExpiredEntries() {
  const now = Date.now()
  for (const [key, session] of sessions) {
    if (session.expiresAt <= now) {
      sessions.delete(key)
    }
  }
  for (const [key, attempt] of loginAttempts) {
    if (attempt.until <= now) {
      loginAttempts.delete(key)
    }
  }
}

setInterval(removeExpiredEntries, config.cleanupIntervalMs).unref()

module.exports = Object.assign(sessionAuth, { mountAuth, getAccount })
