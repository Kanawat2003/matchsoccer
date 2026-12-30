const MOJIBAKE_RE=/[ÃÂà-ÿ]|€|™|œ|š|‡|‰|›|‹|†|ƒ|\u0080-\u009F/
// UTF-8 Thai misread as Windows-874 turns each letter into เธ or เน plus one more character.
// Real words such as เนย, เนเธอร์แลนด์ and เธอ contain these pairs too, so a plain Thai third
// character only counts as broken when at least three groups follow each other.
const BROKEN_THAI_RE=/เ[ธน][\u0080-\u00A0€…‘’“”•–—]|(?:เ[ธน][\u0080-\u00A0€…‘’“”•–—ก-ฟ]){3}/
export const isBrokenThai = (value) => {
 if(typeof value !== 'string') return false
 if(value.includes('�') || /[\u0080-\u009F]/.test(value)) return true
 return MOJIBAKE_RE.test(value) || BROKEN_THAI_RE.test(value)
}
export const fallbackMessage = (status) => {
 if(status===400) return 'ข้อมูลไม่ถูกต้อง กรุณาตรวจสอบข้อมูลแล้วลองใหม่อีกครั้ง'
 if(status===401) return 'กรุณาเข้าสู่ระบบใหม่'
 if(status===403) return 'คุณไม่มีสิทธิ์ดำเนินการนี้'
 if(status===404) return 'ไม่พบข้อมูลที่ต้องการ'
 if(status===409) return 'ไม่สามารถดำเนินการได้ กรุณาตรวจสอบข้อมูลแล้วลองใหม่'
 return 'เกิดข้อผิดพลาด กรุณาลองใหม่อีกครั้ง'
}
export const safeBody = (body,status) => {
 if(typeof body === 'string') return isBrokenThai(body) ? fallbackMessage(status) : body
 if(body===null || typeof body!=='object') return body
 if(Array.isArray(body)) return body.map(v=>safeBody(v,status))
 const out={}
 for(const [key,value] of Object.entries(body)) out[key]=safeBody(value,status)
 return out
}
