import express from 'express'
import ModbusRTU from 'modbus-serial'
import { fileURLToPath } from 'node:url'
import { existsSync, mkdirSync, readFileSync } from 'node:fs'
import { monitorRounds, parseRoster, rankingGroup, rankingGroups } from './roster.js'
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
const observeRound = monitorRounds()
const rosterFile = new URL('./players.csv', import.meta.url)
const dataDirectory = new URL('./data/', import.meta.url)
let players, ranking, challenge, eventId
let attemptArmed = false
let challengeNotice = ''
if (demo || existsSync(rosterFile)) {
  try {
    const csv = demo ? 'id,department,name,englishName\n001,示例部门,示例玩家甲,Alex\n002,示例部门,示例玩家乙,Sam' : readFileSync(rosterFile, 'utf8')
    players = parseRoster(csv)
    const { openChallengeBook } = await import('./challenge.js')
    if (!demo) mkdirSync(dataDirectory, { recursive: true })
    ranking = openChallengeBook(demo ? ':memory:' :
      fileURLToPath(new URL('roster.sqlite', dataDirectory)))
    challenge = ranking.current()
    eventId = ranking.eventId()
  } catch (error) {
    console.error('本地排行榜未启用：' + error.message)
  }
}
let pendingWrite
let demoRequest = process.argv.includes('--moving') ? 1 : 0
const clients = new Set()
let snapshot = { online: false, reason: '等待数据', demo }
function broadcast(message) {
  for (const res of clients) {
    if (!res.write(message)) res.destroy()
  }
}
function updateRanking() {
  challenge = ranking.current()
  eventId = ranking.eventId()
  broadcast('event: leaderboard\ndata: {}\n\n')
}
function checkAttempt(frame) {
  const round = observeRound(frame)
  if (!challenge || challenge.attempts.length >= 5) return
  if (!frame.online || [0, 10, 900, 905].includes(frame.state)) attemptArmed = false
  if (frame.online && [30, 40, 50].includes(frame.state)) attemptArmed = true
  if (!round || !attemptArmed) return
  attemptArmed = false
  if (round.group !== challenge.group) {
    challengeNotice = '当前难度与正式挑战不一致，本次未计入。'
  } else {
    ranking.addAttempt(challenge.id, round)
    challengeNotice = ''
  }
  updateRanking()
}
function publish(frame) {
  if (ranking) checkAttempt(frame)
  snapshot = { ...frame, demo, rankGroup: rankingGroup(frame) }
  broadcast('data: ' + JSON.stringify(snapshot) + '\n\n')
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
function localJson(req, res, next) {
  if (!allowedOrigins.has(req.get('Origin'))) return res.sendStatus(403)
  if (!req.is('application/json')) return res.sendStatus(415)
  next()
}
const jsonBody = express.json({ limit: '1kb' })

app.get('/api/local-ranking', (req, res) => {
  res.set('Cache-Control', 'no-store').json({
    enabled: Boolean(ranking), eventId, challenge, challengeNotice,
    boards: ranking ? Object.fromEntries(rankingGroups.map(group => [group, ranking.top(group)])) : {}
  })
})
app.get('/api/local-ranking/players', (req, res) => {
  if (!allowedOrigins.has('http://' + req.get('Host'))) return res.sendStatus(403)
  res.set('Cache-Control', 'no-store').json(ranking ? [...players.values()] : [])
})
app.post('/api/local-ranking/start', localJson, jsonBody, (req, res) => {
  if (!ranking) return res.status(503).json({ error: '排行榜未启用' })
  if (!snapshot.online || snapshot.state !== 80 || !snapshot.valid) {
    return res.status(409).json({ error: '请先暂停并等待夹爪停稳出成绩，再选人' })
  }
  if (req.body?.eventId !== eventId) return res.status(409).json({ error: '场次已更新，请重新选人' })
  const request = demo ? demoRequest : snapshot.difficultyRequest
  if (pendingWrite || (request && request !== snapshot.activeDifficulty)) {
    return res.status(409).json({ error: '难度待生效，请先按复位，再暂停停稳后选人' })
  }
  const player = players.get(req.body.playerId)
  if (!player) return res.status(400).json({ error: '请选择名单中的玩家' })
  if (!ranking.start(player, snapshot.rankGroup)) {
    return res.status(409).json({ error: '已有挑战进行中，或该玩家已用完本场该难度的机会' })
  }
  attemptArmed = false
  challengeNotice = ''
  updateRanking()
  res.sendStatus(204)
})
app.post('/api/local-ranking/finish', localJson, jsonBody, (req, res) => {
  if (!ranking) return res.status(503).json({ error: '排行榜未启用' })
  if (typeof req.body?.publish !== 'boolean') return res.status(400).json({ error: '请选择是否录入' })
  if (!ranking.finish(req.body.challengeId ?? -1, req.body.publish)) {
    return res.status(409).json({ error: '挑战未完成或已处理' })
  }
  challengeNotice = ''
  updateRanking()
  res.sendStatus(204)
})
app.post('/api/local-ranking/new-event', localJson, jsonBody, (req, res) => {
  if (!ranking) return res.status(503).json({ error: '排行榜未启用' })
  if (req.body?.eventId !== eventId || !ranking.newEvent()) {
    return res.status(409).json({ error: '请先完成挑战，或刷新当前场次后重试' })
  }
  updateRanking()
  res.sendStatus(204)
})
app.post('/api/difficulty', localJson, jsonBody, (req, res) => {
  const difficulty = req.body?.difficulty
  if (!isDifficulty(difficulty)) return res.status(400).json({ error: '请选择 1、2 或 3 档' })
  if (challenge && rankingGroups[difficulty - 1] !== challenge.group) {
    return res.status(409).json({ error: '正式挑战进行中，难度已锁定' })
  }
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
  const start = Date.now() + 2500
  let latest
  let demoDifficulty = demoRequest
  let lastRound = -1
  setInterval(() => {
    const elapsed = Date.now() - start
    if (elapsed < 0) {
      publish({ ...replay(0), state: 10, online: true, mode: 1, protocolVersion: 4,
        difficultyRequest: demoRequest || null, activeDifficulty: null })
      return
    }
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
