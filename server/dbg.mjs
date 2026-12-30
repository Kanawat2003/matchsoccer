import db from './src/db-connection.mjs'
const out=[],t0=Date.now();const ex=db.exec
db.exec=(s)=>{const t=Date.now();let e='';try{ex(s)}catch(x){e=x.message}
 const n=(/(?:TABLE|INDEX)(?: IF NOT EXISTS)? (\w+)/i.exec(s)||[])[1];let seen;try{seen=db.prepare("SELECT count(*) c FROM sqlite_master").get().c}catch(x){seen=x.message}
 out.push(`${s.trim().slice(0,45).replace(/\s+/g,' ')} | ${n} | ${e.slice(0,110)} | master=${seen} | ${Date.now()-t}ms`);if(e)throw Error(e)}
try{await import('./src/db.js')}catch(e){out.push('IMPORT '+e.message)}
out.push('total '+(Date.now()-t0));console.log('::notice::'+out.join('%0A'));process.exit(0)
