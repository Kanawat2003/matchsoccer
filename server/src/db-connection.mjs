import {mkdirSync, mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {fileURLToPath} from 'node:url'
import path from 'node:path'

const tursoUrl = String(process.env.TURSO_DATABASE_URL || '').trim()
const tursoToken = String(process.env.TURSO_AUTH_TOKEN || '').trim()

// Render's free disk is wiped on every restart, so refuse to start there without Turso
// instead of quietly losing accounts and bookings again.
if (process.env.RENDER === 'true' && !tursoUrl) {
 throw new Error('TURSO_DATABASE_URL and TURSO_AUTH_TOKEN must be set in the Render dashboard')
}

const openLocal = async () => {
 const {default: Database} = await import('better-sqlite3')
 const file = fileURLToPath(new URL('../data/porsball.db', import.meta.url))
 mkdirSync(path.dirname(file), {recursive: true})
 const db = new Database(file)
 db.pragma('journal_mode = WAL')
 db.pragma('foreign_keys = ON')
 return db
}

// Reads come from a copy on this machine and writes go to Turso. A direct remote
// connection is not an option: Turso drops it after a few idle seconds and libsql
// does not reconnect. Each process needs its own copy, hence the temporary folder.
const openTurso = async () => {
 const {default: Database} = await import('libsql')
 const file = path.join(mkdtempSync(path.join(tmpdir(), 'matchsoccer-')), 'replica.db')
 const raw = new Database(file, {syncUrl: tursoUrl, authToken: tursoToken})
 raw.sync()
 raw.pragma('foreign_keys = ON')

 // libsql's get() leaves the query open. That freezes the local copy at an old state, and
 // calling get() again on the same statement can return the previous row. It also adds a
 // _metadata field to the row. all() reads to the end and has none of these problems.
 const prepare = raw.prepare.bind(raw)
 raw.prepare = (sql) => {
  const statement = prepare(sql)
  statement.get = (...params) => statement.all(...params)[0]
  return statement
 }

 // The local copy picks up single writes by itself, but not exec() or a transaction.
 const exec = raw.exec.bind(raw)
 raw.transaction = (fn) => (...params) => {
  let result
  exec('BEGIN IMMEDIATE')
  try {
   result = fn(...params)
   exec('COMMIT')
  } catch (error) {
   // The database may already have ended it, and the first error is the useful one.
   try { exec('ROLLBACK') } catch {}
   throw error
  }
  raw.sync()
  return result
 }

 // db.js replays every migration at startup. Skip the ones already applied, using the
 // local copy, so that waking up does not cost a round trip for each of them.
 const exists = raw.prepare('SELECT 1 FROM sqlite_master WHERE name=?')
 raw.exec = (sql) => {
  const statements = sql.split(';').map(x => x.trim()).filter(Boolean)
  const applied = statements.every((statement) => {
   const column = /^ALTER TABLE (\w+) ADD COLUMN (\w+)/i.exec(statement)
   if (column) return raw.pragma(`table_info(${column[1]})`).some(x => x.name === column[2])
   const created = /^CREATE (?:UNIQUE )?(?:TABLE|INDEX) IF NOT EXISTS (\w+)/i.exec(statement)
   return Boolean(created && exists.get(created[1]))
  })
  if (applied) return
  exec(sql)
  raw.sync()
 }
 return raw
}

export default tursoUrl ? await openTurso() : await openLocal()
