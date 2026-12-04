const { randomBytes, scryptSync } = require('node:crypto')
let password = ''
process.stdin.setEncoding('utf8')
process.stdin.on('data', chunk => { password += chunk })
process.stdin.on('end', () => {
  password = password.replace(/\r?\n$/, '')
  if (password.length < 8 || password.length > 1024) {
    console.error('Password must contain 8–1024 characters; provide it through stdin.')
    process.exitCode = 1
    return
  }
  const salt = randomBytes(16).toString('hex')
  console.log(`scrypt:${salt}:${scryptSync(password, salt, 64).toString('hex')}`)
})
