import Database from 'libsql'
const url=process.env.TURSO_DATABASE_URL
const lines=[]
const out=(k,f)=>{const t=Date.now();let r;try{r=JSON.stringify(f())}catch(e){r='ERR '+e.code+' '+e.message}lines.push(`${k} | ${r} | ${Date.now()-t}ms`)}
const sleep=s=>new Promise(r=>setTimeout(r,s*1000))
for(const mode of [process.argv[2]]){
 const p=mode+'_'
 const db=mode==='remote'?new Database(url,{}):new Database('/tmp/r.db',{syncUrl:url})
 const L=(k,f)=>out(mode+' '+k,f)
 if(mode==='replica')L('sync',()=>db.sync())
 L('fk default',()=>db.pragma('foreign_keys'))
 L('wal',()=>db.pragma('journal_mode = WAL'))
 L('fk on',()=>db.pragma('foreign_keys = ON'))
 L('fk now',()=>db.pragma('foreign_keys'))
 L('create',()=>db.exec(`CREATE TABLE IF NOT EXISTS ${p}a(id INTEGER PRIMARY KEY AUTOINCREMENT,n TEXT UNIQUE); CREATE TABLE IF NOT EXISTS ${p}b(id INTEGER PRIMARY KEY,a INTEGER REFERENCES ${p}a(id) ON DELETE CASCADE);`))
 L('insert',()=>db.prepare(`INSERT INTO ${p}a(n) VALUES(?)`).run('x'))
 L('dup',()=>db.prepare(`INSERT INTO ${p}a(n) VALUES(?)`).run('x'))
 L('read own write',()=>db.prepare(`SELECT * FROM ${p}a WHERE n=?`).get('x'))
 L('get miss',()=>db.prepare(`SELECT * FROM ${p}a WHERE n=?`).get('zz')===undefined)
 L('tx',()=>db.transaction(()=>{const r=db.prepare(`INSERT INTO ${p}a(n) VALUES(?)`).run('y');db.prepare(`INSERT INTO ${p}b(a) VALUES(?)`).run(r.lastInsertRowid);return db.prepare(`SELECT COUNT(*) c FROM ${p}a`).get()})())
 L('tx rollback',()=>db.transaction(()=>{db.prepare(`INSERT INTO ${p}a(n) VALUES(?)`).run('rb');throw Error('boom')})())
 L('after rollback',()=>db.prepare(`SELECT COUNT(*) c FROM ${p}a`).get())
 L('fk violation',()=>db.prepare(`INSERT INTO ${p}b(a) VALUES(999)`).run())
 L('cascade',()=>{db.prepare(`DELETE FROM ${p}a WHERE n='y'`).run();return db.prepare(`SELECT * FROM ${p}b`).all()})
 L('alter dup',()=>db.exec(`ALTER TABLE ${p}a ADD COLUMN n TEXT`))
 const st=db.prepare(`INSERT INTO ${p}a(n) VALUES(?)`)
 await sleep(12)
 L('idle: reused stmt',()=>st.run('i1'))
 L('idle: fk',()=>db.pragma('foreign_keys'))
 L('idle: new stmt',()=>db.prepare(`INSERT INTO ${p}a(n) VALUES(?)`).run('i2'))
 L('idle: fk violation',()=>db.prepare(`INSERT INTO ${p}b(a) VALUES(998)`).run())
 L('idle: tx',()=>db.transaction(()=>db.prepare(`SELECT COUNT(*) c FROM ${p}a`).get())())
 L('big',()=>{db.prepare(`INSERT INTO ${p}a(n) VALUES(?)`).run('z'.repeat(900000));return db.prepare(`SELECT length(n) l FROM ${p}a ORDER BY id DESC LIMIT 1`).get()})
}
console.log('::notice::'+lines.join('%0A'))
process.exit(0)
