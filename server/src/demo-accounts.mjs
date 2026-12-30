import crypto from 'node:crypto'
import bcrypt from 'bcryptjs'

const DEMO_ACCOUNTS = [
 {key:'ADMIN', role:'admin', name:'Demo Admin', email:'demo-admin@matchsoccer.test'},
 {key:'OWNER', role:'owner', name:'Demo Owner', email:'demo-owner@matchsoccer.test'},
 {key:'PLAYER', role:'player', name:'Demo Player', email:'demo-player@matchsoccer.test'}
]
const MIN_PASSWORD_LENGTH = 12

// A session token stores the user id and auth_version. When the database is wiped, ids start
// again from 1, so a fixed starting version would let an old token open someone else's account.
export const newAuthVersion = () => crypto.randomInt(1, 2**47)

// Creates the demo accounts whose DEMO_<ROLE>_PASSWORD variable is set. Runs at every start, so
// the accounts come back after the host clears its disk.
export const ensureDemoAccounts = (db, env = process.env) => {
 for (const account of DEMO_ACCOUNTS) {
  const password = String(env[`DEMO_${account.key}_PASSWORD`] || '')
  if (!password) continue
  if (password.length < MIN_PASSWORD_LENGTH) {
   console.error(`[demo] DEMO_${account.key}_PASSWORD must have at least ${MIN_PASSWORD_LENGTH} characters; account skipped`)
   continue
  }
  const existing = db.prepare('SELECT id,role,password_hash FROM users WHERE email=?').get(account.email)
  if (existing) {
   if (existing.role !== account.role || !bcrypt.compareSync(password, existing.password_hash)) {
    db.prepare('UPDATE users SET role=?,password_hash=?,auth_version=? WHERE id=?').run(account.role, bcrypt.hashSync(password,10), newAuthVersion(), existing.id)
   }
   continue
  }
  db.transaction(() => {
   const id = Number(db.prepare('INSERT INTO users(name,email,password_hash,role,phone,address,birth_date,auth_version) VALUES(?,?,?,?,?,?,?,?)')
    .run(account.name, account.email, bcrypt.hashSync(password,10), account.role, '0000000000', 'Demo', '2000-01-01', newAuthVersion()).lastInsertRowid)
   if (account.role === 'owner') giveUnownedVenues(db, id)
  })()
  console.log(`[demo] created ${account.role} account`)
 }
}

const giveUnownedVenues = (db, ownerId) => {
 for (const venue of db.prepare('SELECT id,name,address FROM venues WHERE owner_id IS NULL AND facility_id IS NULL').all()) {
  const facility = db.prepare('INSERT INTO facilities(owner_id,name,address) VALUES(?,?,?)').run(ownerId, venue.name, venue.address)
  db.prepare('UPDATE venues SET owner_id=?,facility_id=? WHERE id=?').run(ownerId, Number(facility.lastInsertRowid), venue.id)
 }
}
