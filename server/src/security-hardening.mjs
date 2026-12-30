import {isIP} from 'node:net'
import {createHash} from 'node:crypto'

const buckets = new Map()

// Render serves every request through Cloudflare, which overwrites CF-Connecting-IP
// with the visitor's address. Anywhere else a client could forge the header, so it is
// only trusted when Render's own RENDER variable is set.
const clientIp = (req) => {
 if (process.env.RENDER === 'true') {
  const forwarded = String(req.headers['cf-connecting-ip'] || '').trim()
  if (isIP(forwarded)) return {ip: forwarded, source: 'cf-connecting-ip'}
 }
 return {ip: req.ip || req.socket.remoteAddress || 'unknown', source: 'socket'}
}

// Logs a short hash instead of the address, and only the first path segment, because
// deeper segments can hold ids or share tokens.
const logLimited = (req, label, {ip, source}, count, max, retry) => {
 const area = req.originalUrl.split('?')[0].split('/').slice(0,3).join('/').slice(0,60)
 const client = createHash('sha256').update(ip).digest('hex').slice(0,8)
 console.warn('[rate-limit] 429 ' + JSON.stringify({label, method:req.method, area, client, source, count, max, retry}))
}

const limiter = (windowMs, max, label) => (req, res, next) => {
 const client = clientIp(req)
 const key = label + ':' + client.ip
 const now = Date.now()
 const hit = buckets.get(key)
 if (!hit || now - hit.start >= windowMs) {
  buckets.set(key, {start: now, count: 1})
  return next()
 }
 hit.count += 1
 if (hit.count > max) {
  const retry = Math.max(1, Math.ceil((windowMs - (now - hit.start)) / 1000))
  res.setHeader('Retry-After', String(retry))
  logLimited(req, label, client, hit.count, max, retry)
  return res.status(429).json({error:'มีคำขอมากเกินไป กรุณารอสักครู่แล้วลองใหม่'})
 }
 next()
}

export const applySecurityHardening = (app) => {
 app.disable('x-powered-by')
 app.use((req,res,next) => {
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('X-Frame-Options','DENY')
  res.setHeader('Referrer-Policy','strict-origin-when-cross-origin')
  res.setHeader('Permissions-Policy','camera=(), microphone=(), geolocation=()')
  next()
 })
 app.use('/api/auth/login', limiter(15*60*1000, 10, 'login'))
 app.use('/api/auth/register', limiter(15*60*1000, 5, 'register'))
 app.use('/api/auth/forgot-password', limiter(15*60*1000, 5, 'forgot'))
 app.use('/api/auth/reset-password', limiter(15*60*1000, 8, 'reset'))
 app.use('/api/', limiter(60*1000, 180, 'api'))
}

setInterval(() => {
 const cutoff = Date.now() - 15*60*1000
 for (const [key, value] of buckets) if (value.start < cutoff) buckets.delete(key)
}, 5*60*1000).unref()
