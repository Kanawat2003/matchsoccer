// Runs the main flows against a server started by this script, restarts it with an empty
// disk, and checks that the data is still there. Point TURSO_DATABASE_URL at a throwaway
// database: this creates accounts, bookings and an admin. Without it, local SQLite is used.
import {spawn, spawnSync} from 'node:child_process'
import assert from 'node:assert/strict'

const port = 4977, base = `http://127.0.0.1:${port}/api`
const report = [], stamp = Date.now()
const env = {...process.env, PORT: String(port), HOST: '127.0.0.1', JWT_SECRET: 'test-only-secret'}
const sleep = (ms) => new Promise(r => setTimeout(r, ms))
let server, output = ''

const start = async () => {
 const began = Date.now()
 server = spawn(process.execPath, ['src/index.js'], {env, stdio: ['ignore', 'pipe', 'pipe']})
 for (const stream of [server.stdout, server.stderr]) stream.on('data', x => { output = (output + x).slice(-3000) })
 for (;;) {
  if (server.exitCode !== null) throw new Error('server exited ' + server.exitCode)
  try { if ((await fetch(base + '/venues')).ok) break } catch {}
  if (Date.now() - began > 80000) throw new Error('server did not start')
  await sleep(100)
 }
 report.push(`start: ${Date.now() - began}ms`)
}
const stop = async () => { const gone = new Promise(r => server.once('exit', r)); server.kill('SIGKILL'); await gone }
const api = async (label, status, method, path, token, body) => {
 const began = Date.now()
 const res = await fetch(base + path, {method, headers: {'Content-Type': 'application/json', ...(token && {Authorization: 'Bearer ' + token})}, body: body && JSON.stringify(body)})
 const text = await res.text()
 report.push(`${label}: ${res.status} ${Date.now() - began}ms`)
 assert.equal(res.status, status, label + ' ' + text)
 assert.ok(!text.includes('_metadata'), label + ' leaks _metadata')
 return JSON.parse(text)
}
const person = (name) => ({name, email: `${name}-${stamp}@example.test`, password: 'Test-pass-123', phone: '0800000000', address: 'Bangkok', birthDate: '2000-01-01'})
const day = (n) => new Date(Date.now() + n * 86400000).toLocaleDateString('en-CA', {timeZone: 'Asia/Bangkok'})
const slot = (n, h) => ({venueId: 1, bookingDate: day(n), startTime: `${h}:00`, endTime: `${h + 1}:00`, totalPrice: 1200})

const finish = () => {
 server?.kill('SIGKILL')
 if (process.exitCode) report.push(...output.split('\n').slice(-25))
 console.log(report.join('\n'))
 if (process.env.GITHUB_ACTIONS) console.log(`::${process.exitCode ? 'error' : 'notice'}::` + report.join('%0A'))
}
setTimeout(() => { report.push('FAILED: over 100 seconds'); process.exitCode = 1; finish(); process.exit() }, 100000).unref()

try {
 await start()
 const a = person('host'), b = person('guest')
 const host = (await api('register', 201, 'POST', '/auth/register', null, a)).token
 const guest = (await api('register 2', 201, 'POST', '/auth/register', null, b)).token
 await api('duplicate email', 409, 'POST', '/auth/register', null, a)
 const booking = await api('book', 201, 'POST', '/bookings', host, slot(2, 18))
 await api('book taken slot', 409, 'POST', '/bookings', guest, slot(2, 18))
 const match = await api('create match', 201, 'POST', '/matches', host, {bookingId: booking.id, title: 'Test', fee: 100, maxPlayers: 4})
 await api('join match', 200, 'POST', `/matches/${match.id}/join`, guest)
 assert.equal((await api('players', 200, 'GET', `/matches/${match.id}/players`, guest)).players.length, 2)
 await api('store order', 201, 'POST', '/store/orders', guest, {venueId: 1, fulfillment: 'pickup', items: [{productId: 1, quantity: 2}]})
 assert.equal((await api('my orders', 200, 'GET', '/store/orders/me', guest))[0].items.length, 1)

 const admin = {email: `admin-${stamp}@example.test`, password: 'Test-pass-123'}
 const made = spawnSync(process.execPath, ['admin-bootstrap.mjs'], {env: {...env, ADMIN_EMAIL: admin.email, ADMIN_PASSWORD: admin.password}, encoding: 'utf8'})
 assert.match(made.stdout, /ADMIN_CREATED/, made.stderr)
 await api('book, refreshes the copy', 201, 'POST', '/bookings', guest, slot(3, 18))
 const boss = (await api('admin login', 200, 'POST', '/auth/login', null, admin)).token
 for (const size of [2, 5, 128]) {
  const teams = Array.from({length: size}, (_, i) => 'T' + (i + 1))
  await api(`tournament ${size}`, 201, 'POST', '/tournaments', boss, {name: 'Cup' + size, teamLimit: size, playersPerSide: 7, teams})
 }
 const cups = await api('tournaments', 200, 'GET', '/tournaments', boss)
 assert.deepEqual(cups.map(c => c.matches.length), [127, 7, 1])
 assert.deepEqual(cups[1].matches.map(m => [m.round_no, m.team_a, m.team_b, m.winner_team]), [
  [1, 'T1', null, 'T1'], [1, 'T2', null, 'T2'], [1, 'T3', null, 'T3'], [1, 'T4', 'T5', null],
  [2, 'T1', 'T2', null], [2, 'T3', null, null], [3, null, null, null]])
 await api('match result', 200, 'POST', `/tournaments/${cups[1].id}/matches/${cups[1].matches[3].id}/result`, boss, {winner: 'b'})
 const after = await api('tournaments again', 200, 'GET', '/tournaments', boss)
 assert.equal(after[1].matches[5].team_b, 'T5')

 await sleep(12000)
 await api('book after idle', 201, 'POST', '/bookings', guest, slot(4, 18))
 if (process.env.RESTART_DB) {
  spawnSync('bash', ['-c', process.env.RESTART_DB], {stdio: 'inherit'})
  const statuses = []
  for (let i = 0; i < 5; i++) {
   const res = await fetch(base + '/bookings', {method: 'POST', headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + guest}, body: JSON.stringify(slot(5 + i, 18))})
   statuses.push(res.status)
  }
  report.push('book while the database restarts: ' + statuses)
  assert.equal(statuses.at(-1), 201)
 }

 await stop()
 await start()
 const again = (await api('login after restart', 200, 'POST', '/auth/login', null, a)).token
 assert.ok((await api('bookings after restart', 200, 'GET', '/bookings/me', again)).some(x => x.id === booking.id))
 report.push('ALL PASSED')
} catch (error) {
 report.push('FAILED ' + error.message)
 process.exitCode = 1
} finally {
 finish()
}
