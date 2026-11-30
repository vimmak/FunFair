import express from 'express'
import ModbusRTU from 'modbus-serial'
import { fileURLToPath } from 'node:url'
import { setTimeout as delay } from 'node:timers/promises'
import {
  decode, difficultyRegister, isDifficulty, movingReplay, registerCounts, replay
} from './protocol.js'

const demo = process.argv.includes('--demo')
const host = process.env.PLC_HOST
const pollMs = Number(process.env.PLC_POLL_MS ?? 20)
if (!demo && (!Number.isInteger(pollMs) || pollMs < 10 || pollMs > 1000)) {
  throw new Error('PLC_POLL_MS 必须是 10–1000 的整数（毫秒）')
}
if (!demo && !host) throw new Error('请设置 PLC_HOST，或使用 npm run demo')
const port = Number(process.env.PORT || 3000)
const allowedOrigins = new Set([`http://127.0.0.1:${port}`, `http://localhost:${port}`])
const app = express()
let pendingWrite
let demoRequest = process.argv.includes('--moving') ? 1 : 0
const clients = new Set()
let snapshot = { online: false, reason: '等待数据', demo }
function publish(frame) {
  snapshot = { ...frame, demo }
  const message = 'data: ' + JSON.stringify(snapshot) + '\n\n'
  for (const res of clients) {
    if (!res.write(message)) res.destroy()
  }
}
app.get('/events', (req, res) => {
  res.set({ 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-cache' })
  res.flushHeaders()
  res.write('data: ' + JSON.stringify(snapshot) + '\n\n')
  clients.add(res)
  res.on('close', () => clients.delete(res))
})
app.get('/vue.js', (_, res) => res.sendFile(fileURLToPath(
  new URL('./node_modules/vue/dist/vue.esm-browser.prod.js', import.meta.url))))
app.use(express.static(fileURLToPath(new URL('./public/', import.meta.url))))
app.post('/api/difficulty', (req, res, next) => {
  if (!allowedOrigins.has(req.get('Origin'))) return res.sendStatus(403)
  if (!req.is('application/json')) return res.sendStatus(415)
  next()
}, express.json({ limit: '1kb' }), (req, res) => {
  const difficulty = req.body?.difficulty
  if (!isDifficulty(difficulty)) return res.status(400).json({ error: '请选择 1、2 或 3 档' })
  if (!snapshot.online || snapshot.protocolVersion !== 4) {
    return res.status(503).json({ error: '当前 PLC 或协议无法写入难度' })
  }
  if (demo) {
    demoRequest = difficulty
    return res.sendStatus(204)
  }
  if (pendingWrite) return res.status(409).json({ error: '已有难度请求正在写入' })
  pendingWrite = { difficulty, res }
})
app.listen(port, '127.0.0.1', () => console.log('FunFair http://127.0.0.1:' + port))

async function poll() {
  let lastBeat
  let changed = 0
  let count = 24
  for (;;) {
    const plc = new ModbusRTU()
    try {
      await plc.connectTCP(host, { port: Number(process.env.PLC_PORT || 502), timeout: 1500 })
      plc.setID(Number(process.env.PLC_UNIT || 1))
      plc.setTimeout(1000)
      for (;;) {
        const { data } = await plc.readHoldingRegisters(0, count)
        if (count === 24 && data[0] === 0x4646 && registerCounts[data[1]] > 24) {
          count = registerCounts[data[1]]
          continue
        }
        const frame = decode(data)
        if (frame.heartbeat !== lastBeat) {
          lastBeat = frame.heartbeat
          changed = Date.now()
        }
        if (Date.now() - changed > 1500) throw new Error('PLC 显示数据停止刷新')
        publish({ online: true, ...frame })
        // Keep FC06 on the same client and serialize it with FC03 reads.
        if (pendingWrite) {
          if (frame.protocolVersion !== 4) throw new Error('PLC 显示协议已切换')
          await plc.writeRegister(difficultyRegister, pendingWrite.difficulty)
          pendingWrite.res.sendStatus(204)
          pendingWrite = undefined
        }
        await delay(pollMs)
      }
    } catch (error) {
      count = 24
      if (pendingWrite) {
        pendingWrite.res.status(503).json({ error: 'PLC 写入未确认，请核对当前请求' })
        pendingWrite = undefined
      }
      publish({ online: false, reason: error.message })
    } finally {
      plc.close(() => {})
    }
    await delay(1000)
  }
}
if (demo) {
  const start = Date.now()
  let latest
  let demoDifficulty = demoRequest
  let lastRound = -1
  setInterval(() => {
    const elapsed = Date.now() - start
    const round = Math.floor(elapsed / 8000)
    if (round !== lastRound) {
      demoDifficulty = demoRequest
      lastRound = round
    }
    const mode = demoDifficulty === 0 ? 1 : 2
    const frame = mode === 1 ? replay(elapsed) : movingReplay(elapsed, demoDifficulty)
    if (frame.valid) latest = { seq: frame.seq, lastSuccess: frame.success, lastError: frame.error }
    publish({
      ...frame, seq: 0, ...latest, online: true, mode, protocolVersion: 4,
      difficultyRequest: demoRequest || null, activeDifficulty: demoDifficulty || null
    })
  }, 50)
} else {
  poll().catch(error => { console.error(error); process.exit(1) })
}
