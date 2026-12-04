const cds = require('@sap/cds')
const express = require('express')
const { randomBytes, scrypt, scryptSync, timingSafeEqual, createHash } = require('node:crypto')
const { promisify } = require('node:util')

const deriveKey = promisify(scrypt)
const production = cds.env.profiles.includes('production')
const cookieName = production ? '__Host-runway_session' : 'runway_session'
const sessionLifetime = 8 * 60 * 60 * 1000
const failureWindow = 15 * 60 * 1000
const sessions = new Map()
const failures = new Map()
const allowedOrigins = new Set(
  [
    ...(production ? [] : ['http://localhost:5173', 'http://127.0.0.1:5173']),
    ...(process.env.RUNWAY_FRONTEND_ORIGINS || '').split(',').map(value => value.trim()).filter(Boolean),
  ],
)
const cookieOptions = { httpOnly: true, secure: production, sameSite: 'lax', path: '/' }

function hashPassword(password) {
  const salt = randomBytes(16).toString('hex')
  return `scrypt:${salt}:${scryptSync(password, salt, 64).toString('hex')}`
}

function loadAccounts() {
  const configured = process.env.RUNWAY_AUTH_USERS
  if (!configured && production) throw new Error('Configure RUNWAY_AUTH_USERS before starting in production.')
  const entries = configured ? JSON.parse(configured) : [
    { id: 'user', name: 'User', role: 'User', passwordHash: hashPassword('User123!') },
    { id: 'admin', name: 'Admin', role: 'Admin', passwordHash: hashPassword('Admin123!') },
  ]
  if (!Array.isArray(entries) || !entries.length) throw new Error('RUNWAY_AUTH_USERS must be a non-empty array.')
  const accounts = new Map()
  for (const account of entries) {
    if (!account || typeof account.id !== 'string' || !/^[\w.@-]{1,80}$/.test(account.id)
      || !['User', 'Admin'].includes(account.role)
      || !/^scrypt:[a-f0-9]{32}:[a-f0-9]{128}$/.test(account.passwordHash)
      || accounts.has(account.id)) throw new Error('Invalid or duplicate account in RUNWAY_AUTH_USERS.')
    accounts.set(account.id, { ...account, name: String(account.name || account.id).slice(0, 100) })
  }
  return accounts
}

const accounts = loadAccounts()
const dummyHash = hashPassword(randomBytes(32).toString('hex'))
const tokenKey = token => createHash('sha256').update(token).digest('hex')

function readToken(req) {
  const value = req.headers.cookie?.split(';').map(part => part.trim())
    .find(part => part.startsWith(cookieName + '='))?.slice(cookieName.length + 1)
  return value && /^[a-f0-9]{64}$/.test(value) ? value : undefined
}

function getAccount(req) {
  const token = readToken(req)
  const session = token && sessions.get(tokenKey(token))
  if (!session) return null
  if (session.expiresAt <= Date.now()) {
    sessions.delete(tokenKey(token))
    return null
  }
  return accounts.get(session.accountId) || null
}

function revokeSession(req) {
  const token = readToken(req)
  if (token) sessions.delete(tokenKey(token))
}

const publicUser = account => ({ id: account.id, name: account.name, role: account.role })

function mountAuth(app) {
  // Auth routes run before CAP, including its CORS middleware.
  app.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    const origin = req.headers.origin
    if (origin) {
      const sameOrigin = origin === `${req.protocol}://${req.get('host')}`
      if (!sameOrigin && !allowedOrigins.has(origin)) return res.status(403).json({ error: 'Origin is not allowed.' })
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
  })
  const router = express.Router()
  router.use((req, res, next) => {
    res.set('Cache-Control', 'no-store')
    if (req.method === 'POST' && (!req.is('application/json') || req.get('X-Runway-Client') !== 'web')) {
      return res.status(403).json({ error: 'Invalid authentication request.' })
    }
    next()
  })
  router.use(express.json({ limit: '4kb' }))
  router.get('/me', (req, res) => {
    const account = getAccount(req)
    res.json({ user: account ? publicUser(account) : null })
  })
  router.post('/login', async (req, res, next) => {
    try {
      const now = Date.now()
      const key = req.ip
      const previous = failures.get(key)
      const attempts = previous?.until > now ? previous : { count: 0, until: now + failureWindow }
      if (attempts.count >= 10) {
        res.set('Retry-After', String(Math.ceil((attempts.until - now) / 1000)))
        return res.status(429).json({ error: 'Too many failed sign-in attempts. Please try again later.' })
      }
      attempts.count++
      failures.set(key, attempts)
      const { username, password } = req.body || {}
      if (typeof username !== 'string' || typeof password !== 'string' || username.length > 80 || password.length > 1024) {
        return res.status(400).json({ error: 'Please enter a valid username and password.' })
      }
      const account = accounts.get(username)
      const [, salt, hash] = (account?.passwordHash || dummyHash).split(':')
      const derived = await deriveKey(password, salt, 64)
      if (!timingSafeEqual(derived, Buffer.from(hash, 'hex')) || !account) {
        return res.status(401).json({ error: 'Incorrect username or password.' })
      }
      failures.delete(key)
      revokeSession(req)
      const token = randomBytes(32).toString('hex')
      sessions.set(tokenKey(token), { accountId: account.id, expiresAt: now + sessionLifetime })
      res.cookie(cookieName, token, { ...cookieOptions, maxAge: sessionLifetime })
      res.json({ user: publicUser(account) })
    } catch (error) { next(error) }
  })
  router.post('/logout', (req, res) => {
    revokeSession(req)
    res.clearCookie(cookieName, cookieOptions)
    res.json({ user: null })
  })
  app.use('/auth', router)
}

setInterval(() => {
  const now = Date.now()
  for (const [key, session] of sessions) if (session.expiresAt <= now) sessions.delete(key)
  for (const [key, attempt] of failures) if (attempt.until <= now) failures.delete(key)
}, 60_000).unref()

module.exports = { mountAuth, getAccount }
