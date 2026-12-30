import {useEffect,useState} from 'react'
import {api} from './api'
import './Tournament.css'

type Game={id:number;round_no:number;match_no:number;team_a:string|null;team_b:string|null;winner_team:string|null}
type EventItem={id:number;name:string;team_limit:number;players_per_side:number;status:string;champion:string|null;created_at:string;matches:Game[]}
export default function Tournament(){
 const [items,setItems]=useState<EventItem[]>([]),[name,setName]=useState(''),[limit,setLimit]=useState(8),[players,setPlayers]=useState(7),[teams,setTeams]=useState(''),[busy,setBusy]=useState(false),[error,setError]=useState(''),[notice,setNotice]=useState('')
 const teamNames=teams.split(/\r?\n/).map(x=>x.trim()).filter(Boolean)
 const bracketSize=2**Math.ceil(Math.log2(Math.max(2,limit)))
 const load=()=>api.tournaments().then(setItems).catch(e=>setError(e instanceof Error?e.message:'โหลดข้อมูลไม่สำเร็จ'))
 useEffect(()=>{void load()},[])
 const create=async()=>{
  setError('');setNotice('')
  if(!Number.isInteger(limit)||limit<2||limit>128){setError('จำนวนทีมต้องอยู่ระหว่าง 2 ถึง 128 ทีม');return}
  if(teamNames.length!==limit){setError('กรุณาระบุชื่อทีมให้ครบ '+limit+' ทีม (หนึ่งบรรทัดต่อหนึ่งทีม)');return}
  if(new Set(teamNames.map(x=>x.toLocaleLowerCase())).size!==teamNames.length){setError('พบชื่อทีมซ้ำกัน กรุณาตรวจสอบรายชื่อทีม');return}
  setBusy(true)
  try{await api.createTournament(name.trim(),limit,players,teamNames);setName('');setTeams('');setNotice('สร้างสายการแข่งขันเรียบร้อยแล้ว');await load()}
  catch(e){setError(e instanceof Error?e.message:'สร้างการแข่งขันไม่สำเร็จ')}
  finally{setBusy(false)}
 }
 const decide=async(eventId:number,matchId:number,winner:'a'|'b')=>{setError('');setNotice('');try{await api.tournamentResult(eventId,matchId,winner);setNotice('บันทึกผลและอัปเดตสายการแข่งขันแล้ว');await load()}catch(e){setError(e instanceof Error?e.message:'บันทึกผลไม่สำเร็จ')}}
 return <section className="page tournament-page">
  <div className="tournament-hero"><div><p className="eyebrow">MATCH SOCCER · TOURNAMENT</p><h1>โหมดแข่งขัน</h1><p>การแข่งขันแบบแพ้คัดออก ชนะแล้วผ่านเข้าสู่รอบถัดไป</p></div><span className="trophy">🏆</span></div>
  <div className="tournament-alert" role="note"><b>ข้อควรทราบสำหรับผู้จัดการแข่งขัน</b><p>ผู้จัดการแข่งขันต้องจัดหากรรมการสำหรับตัดสินการแข่งขันด้วยตนเอง ระบบนี้ไม่มีบริการจัดหากรรมการให้</p></div>
  <div className="panel tournament-create"><h2>สร้างการแข่งขันใหม่</h2><div className="tournament-form">
   <label>ชื่อการแข่งขัน<input value={name} onChange={e=>setName(e.target.value)} maxLength={100} placeholder="เช่น Porsball Cup 2026"/></label>
   <div className="tournament-options">
    <label>จำนวนทีม (กำหนดเอง)<input type="number" min={2} max={128} step={1} value={limit} onChange={e=>{const n=Number(e.target.value);setLimit(Number.isFinite(n)?n:2)}}/><small>เลือกได้ตั้งแต่ 2–128 ทีม · หากจำนวนทีมไม่เต็มสาย ระบบจะจัดทีมได้บายให้อัตโนมัติ</small></label>
    <label>ผู้เล่นต่อทีม<select value={players} onChange={e=>setPlayers(Number(e.target.value))}><option value={7}>ฟุตบอล 7 คน</option><option value={11}>ฟุตบอล 11 คน</option></select></label>
   </div>
   <label>รายชื่อทีม <small>กรอก {limit} ทีม โดยใส่ชื่อทีมละ 1 บรรทัด</small><textarea rows={Math.min(12,Math.max(5,limit/2))} value={teams} onChange={e=>setTeams(e.target.value)} placeholder={Array.from({length:Math.min(limit,12)},(_,i)=>'ทีม '+(i+1)).join('\n')}/></label>
   <div className="tournament-meta"><span>{teamNames.length}/{limit} ทีม</span><span>ทีมละ {players} คน</span><span>สายแข่งขัน {bracketSize} ช่อง</span><span>ระบบแพ้คัดออก</span></div>
   {error&&<div className="tournament-error" role="alert">{error}</div>}{notice&&<div className="tournament-notice" role="status">{notice}</div>}
   <button className="primary" type="button" disabled={busy||!name.trim()||limit<2||limit>128||teamNames.length!==limit} onClick={create}>{busy?'กำลังสร้าง...':'สร้างสายการแข่งขัน'}</button>
  </div></div>
  <div className="tournament-list-head"><div><p className="eyebrow">KNOCKOUT BRACKET</p><h2>รายการแข่งขัน</h2></div><button type="button" onClick={()=>void load()}>↻ รีเฟรช</button></div>
  {!items.length?<div className="panel tournament-empty">ยังไม่มีรายการแข่งขัน สร้างรายการแรกได้จากแบบฟอร์มด้านบน</div>:items.map(ev=>{
   const size=2**Math.ceil(Math.log2(Math.max(2,ev.team_limit))),total=Math.log2(size)
   return <article className="panel tournament-event" key={ev.id}><div className="tournament-event-head"><div><h3>{ev.name}</h3><p>{ev.team_limit} ทีม · ทีมละ {ev.players_per_side} คน · {ev.status==='completed'?'จบการแข่งขัน':'กำลังแข่งขัน'}</p></div><span className="tournament-status">{ev.status==='completed'?'🏆 จบแล้ว':'● กำลังดำเนินการ'}</span></div>
    {ev.champion&&<div className="tournament-champion">🏆 แชมป์: <b>{ev.champion}</b></div>}
    <div className="bracket-rounds">{Array.from(new Set(ev.matches.map(m=>m.round_no))).sort((a,b)=>a-b).map(round=><div className="bracket-round" key={round}><h4>{round===total?'รอบชิงชนะเลิศ':round===1&&size>ev.team_limit?'รอบแรก · มีทีมได้บาย':'รอบ '+(size/Math.pow(2,round-1))+' ทีม'}</h4>{ev.matches.filter(m=>m.round_no===round).map(m=><div className="bracket-game" key={m.id}>
     <button type="button" className={m.winner_team&&m.winner_team===m.team_a?'winner':''} disabled={!!m.winner_team||!m.team_a||!m.team_b} onClick={()=>void decide(ev.id,m.id,'a')}>{m.team_a?<>🏆 {m.team_a}<small>กดเพื่อเลือกทีมนี้เป็นผู้ชนะ</small></>:'รอทีมเข้ารอบ'}</button>
     <span>VS</span>
     <button type="button" className={m.winner_team&&m.winner_team===m.team_b?'winner':''} disabled={!!m.winner_team||!m.team_a||!m.team_b} onClick={()=>void decide(ev.id,m.id,'b')}>{m.team_b?<>🏆 {m.team_b}<small>กดเพื่อเลือกทีมนี้เป็นผู้ชนะ</small></>:'รอทีมเข้ารอบ'}</button>
     {m.winner_team&&<small>{m.team_a&&!m.team_b?'✓ ได้บาย ผ่านเข้ารอบ':'✓ ผ่านเข้ารอบ: '+m.winner_team}</small>}
    </div>)}</div>)}</div>
   </article>
  })}
 </section>
}
