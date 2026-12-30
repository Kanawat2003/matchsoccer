// Run with: node --test rate-limit-test.mjs (no database or running server needed)
import test from 'node:test'
import assert from 'node:assert/strict'
import express from 'express'
import {applySecurityHardening} from './src/security-hardening.mjs'

const start = async (t, render) => {
 const before = process.env.RENDER
 if (render) process.env.RENDER = 'true'; else delete process.env.RENDER
 const logs = [], warn = console.warn
 console.warn = (line) => logs.push(line)
 const app = express()
 applySecurityHardening(app)
 app.use((req,res) => res.json({ok:true}))
 const server = app.listen(0,'127.0.0.1')
 await new Promise(resolve => server.once('listening',resolve))
 t.after(() => {
  console.warn = warn
  if (before === undefined) delete process.env.RENDER; else process.env.RENDER = before
  server.closeAllConnections(); server.close()
 })
 const send = (path, ip) => fetch('http://127.0.0.1:' + server.address().port + path, {method:'POST', headers: ip ? {'cf-connecting-ip':ip} : {}})
 return {send, logs}
}

test('on Render each visitor has a separate limit', async (t) => {
 const {send, logs} = await start(t, true)
 for (let i=1;i<=12;i++) assert.equal((await send('/api/auth/login','203.0.113.'+i)).status, 200)
 assert.equal(logs.length, 0)
})

test('one visitor is still limited, and the 429 is logged without the address', async (t) => {
 const {send, logs} = await start(t, true)
 for (let i=0;i<10;i++) assert.equal((await send('/api/auth/login','198.51.100.7')).status, 200)
 const res = await send('/api/auth/login?email=secret','198.51.100.7')
 assert.equal(res.status, 429)
 assert.ok(Number(res.headers.get('retry-after')) > 0)
 assert.equal(logs.length, 1)
 assert.match(logs[0], /"label":"login".*"source":"cf-connecting-ip"/)
 assert.ok(!logs[0].includes('198.51.100.7') && !logs[0].includes('secret'))
})

test('outside Render, and for malformed values, the header is ignored', async (t) => {
 const local = await start(t, false)
 const statuses = []
 for (let i=1;i<=6;i++) statuses.push((await local.send('/api/auth/register','192.0.2.'+i)).status)
 assert.deepEqual(statuses, [200,200,200,200,200,429])
 process.env.RENDER = 'true'
 assert.equal((await local.send('/api/auth/register','not-an-ip')).status, 429)
})
