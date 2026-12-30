import Database from 'libsql'
import {mkdtempSync} from 'node:fs'
const out=[];let n=0
const M='SELECT count(*) c FROM sqlite_master'
const run=(name,o,f)=>{const db=new Database(mkdtempSync('/tmp/x-')+'/r.db',{syncUrl:process.env.TURSO_DATABASE_URL,...o});const seq=[];const p='v'+(n++)+'_'
 try{db.sync();f(db,p,x=>seq.push(typeof x==='object'?JSON.stringify(x):x))}catch(e){seq.push('ERR '+e.message)}
 out.push(name+' | '+seq.join(' , '));(globalThis.k||=[]).push(db)}
const cnt=(db,p)=>db.prepare(`SELECT count(*) c FROM sqlite_master WHERE name LIKE '${p}%'`).all()[0].c
const loop=(between,sync=true,o={})=>[o,(db,p,L)=>{for(let i=0;i<5;i++){between(db,p,i);db.exec(`CREATE TABLE ${p}${i}(x)`);const s=sync&&db.sync();L(cnt(db,p)+(s?'@'+s.frame_no+'/'+s.frames_synced:''))}}]
run('exec+sync',...loop(()=>{}))
run('exec only',...loop(()=>{},false))
run('exec only, no ryw',...loop(()=>{},false,{readYourWrites:false}))
run('exec+sync, no ryw',...loop(()=>{},true,{readYourWrites:false}))
run('fk pragma first',...loop((db,p,i)=>{if(!i)db.pragma('foreign_keys = ON')}))
run('table_info between',...loop((db,p,i)=>db.pragma(`table_info(${p}0)`)))
run('get miss between',...loop((db,p,i)=>db.prepare('SELECT 1 FROM sqlite_master WHERE name=?').get('zz')))
run('get hit between',...loop((db,p,i)=>db.prepare('SELECT 1 FROM sqlite_master WHERE name=?').get(p+'0')))
run('all hit between',...loop((db,p,i)=>db.prepare('SELECT 1 FROM sqlite_master WHERE name=?').all(p+'0')))
run('reused exists get',{},(db,p,L)=>{const e=db.prepare('SELECT 1 FROM sqlite_master WHERE name=?');for(let i=0;i<4;i++){L([!!e.get(p+i)]);db.exec(`CREATE TABLE ${p}${i}(x)`);db.sync();L([!!e.get(p+i),cnt(db,p)])}})
run('reused exists all',{},(db,p,L)=>{const e=db.prepare('SELECT 1 FROM sqlite_master WHERE name=?');for(let i=0;i<4;i++){L([e.all(p+i).length]);db.exec(`CREATE TABLE ${p}${i}(x)`);db.sync();L([e.all(p+i).length,cnt(db,p)])}})
run('failed exec between',...loop((db,p,i)=>{try{db.exec('ALTER TABLE nope ADD COLUMN x')}catch{}}))
run('insert run',{},(db,p,L)=>{db.exec(`CREATE TABLE ${p}t(x)`);db.sync();for(let i=0;i<4;i++){db.prepare(`INSERT INTO ${p}t VALUES(?)`).run(i);L(db.prepare(`SELECT count(*) c FROM ${p}t`).all()[0].c)}})
run('insert run, get',{},(db,p,L)=>{db.exec(`CREATE TABLE ${p}t(x)`);db.sync();for(let i=0;i<4;i++){db.prepare(`INSERT INTO ${p}t VALUES(?)`).run(i);L(db.prepare(`SELECT count(*) c FROM ${p}t`).get().c)}})
run('insert run, get hit',{},(db,p,L)=>{db.exec(`CREATE TABLE ${p}t(x)`);db.sync();for(let i=0;i<4;i++){db.prepare(`INSERT INTO ${p}t VALUES(?)`).run(i);L(db.prepare(`SELECT x FROM ${p}t WHERE x=?`).get(i)?.x??'miss')}})
for(const s of [false,true])run('tx sync='+s,{},(db,p,L)=>{db.exec(`CREATE TABLE ${p}t(x)`);db.sync();for(let i=0;i<4;i++){db.transaction(()=>{db.prepare(`INSERT INTO ${p}t VALUES(?)`).run(i);L('in'+db.prepare(`SELECT count(*) c FROM ${p}t`).all()[0].c)})();if(s)db.sync();L(db.prepare(`SELECT count(*) c FROM ${p}t`).all()[0].c)}})
console.log('::notice::'+out.join('%0A'));process.exit(0)
