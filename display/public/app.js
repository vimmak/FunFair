import { createApp } from '/vue.js'

const runningStates = [30, 40, 50]
const stoppingStates = [55, 60, 70]
const difficultyLabels = { 1: '简单', 2: '进阶', 3: '挑战' }
const medals = [
  { style: 'purple', label: '第 1 名 · 紫色荣誉奖牌' },
  { style: 'gold', label: '第 2 名 · 金牌' },
  { style: 'silver', label: '第 3 名 · 银牌' },
  { style: 'bronze', label: '第 4 名 · 铜牌' }
]
const rankingLabels = { simple: '简单', advanced: '进阶', challenge: '挑战', fixed: '固定目标', moving: '移动目标' }
const snowflakes = [
  { lanes: [1, 1.7, 2.4, 3.2, 3.7, 66, 66.6, 96.3, 96.8, 97.6, 98.3, 99], size: 2, duration: 15, opacity: 0.52 },
  { lanes: [1.4, 2.8, 66.3, 97.2, 98.6], size: 4, duration: 10, opacity: 0.72 }
].flatMap(({ lanes, size, duration, opacity }) => lanes.map((lane, index) => {
  const seconds = duration + index % 5
  const phase = (index * 17 + size * 11) % 100
  return {
    gap: lane >= 66 && lane < 67,
    style: {
      '--left': `${lane}%`, '--size': `${size + index % 2}px`, '--alpha': opacity,
      '--duration': `${seconds}s`, '--delay': `${-seconds * phase / 100}s`,
      '--rest': `${phase}%`, '--drift': index % 2 === 0 ? '4px' : '-4px'
    }
  }
}))

createApp({
  data: () => ({
    f: null,
    online: false,
    demo: false,
    reason: '',
    received: 0,
    snowflakes,
    hitFlash: false,
    full: false,
    fullscreenError: '',
    difficultyLabels,
    difficultySelection: 1,
    difficultyBusy: false,
    difficultyMessage: '',
    rankingEnabled: false,
    eventId: null,
    challenge: null,
    challengeNotice: '',
    boards: {},
    rankingRequest: 0,
    rankingApplied: 0,
    newScoreIds: [],
    rankingLabels,
    medals,
    rankingFilter: '',
    players: [],
    playerQuery: '',
    selectedPlayer: '',
    recording: false,
    recordingMessage: ''
  }),
  computed: {
    frame() { return this.online ? this.f : null },
    winterSnow() { return Boolean(this.frame) && !this.faulted },
    running() { return runningStates.includes(this.frame?.state) },
    stopping() { return stoppingStates.includes(this.frame?.state) },
    faulted() { return [900, 905].includes(this.frame?.state) },
    outcome() { return Boolean(this.frame?.valid) },
    overlap() {
      return this.running && Math.abs(this.frame.actual - this.frame.target) < this.frame.tolerance
    },
    connectionLabel() {
      if (!this.online) return 'PLC 离线'
      return this.demo ? '演示模式' : 'PLC 在线'
    },
    modeLabel() {
      if (!this.frame) return ''
      return { 1: '固定目标', 2: '移动目标' }[this.frame.mode] ?? '模式未知'
    },
    canSetDifficulty() { return this.frame?.protocolVersion === 4 },
    activeDifficultyLabel() { return difficultyLabels[this.frame?.activeDifficulty] },
    queuedDifficultyLabel() {
      const { difficultyRequest, activeDifficulty } = this.frame ?? {}
      return difficultyRequest !== activeDifficulty ? difficultyLabels[difficultyRequest] : undefined
    },
    attemptsDone() { return this.challenge?.attempts.length ?? 0 },
    bestAttempt() { return this.challenge?.attempts[this.challenge.bestIndex] },
    reviewReady() { return this.attemptsDone === 5 },
    canStartChallenge() { return this.frame?.state === 80 && this.outcome && !this.queuedDifficultyLabel },
    shownGroup() { return this.rankingFilter || this.f?.rankGroup || 'simple' },
    leaders() { return this.boards[this.shownGroup] ?? [] },
    matchingPlayers() {
      const query = this.playerQuery.trim().toLowerCase()
      return this.players.filter(({ id, name, label }) =>
        id.toLowerCase().includes(query) || (label ?? name).toLowerCase().includes(query)).slice(0, 40)
    },
    canFullscreen() { return document.fullscreenEnabled === true },
    tone() {
      if (!this.online) return 'offline'
      if (this.faulted) return 'fault'
      if (this.outcome) return this.frame.success ? 'hit' : 'miss'
      return this.overlap ? 'ready' : 'normal'
    },
    title() {
      if (!this.online) return this.f ? '连接中断' : '等待连接'
      if (this.faulted) return '夹爪等待恢复'
      if (this.outcome) return this.frame.success ? '命中！' : '未命中'
      if (this.stopping) return '等待停稳'
      if (this.frame.state === 10) return '等待启动'
      if (this.frame.state === 0) return '等待夹爪就绪'
      return this.overlap ? '现在暂停' : '看准目标'
    },
    hint() {
      if (!this.online) return this.reason || '等待现场数据'
      if (this.faulted) return '请查看设备状态和诊断码'
      if (this.reviewReady) return '5 次已完成，请工作人员确认最佳成绩'
      if (this.outcome) {
        if (this.challenge && this.attemptsDone === 0) return '按下复位按钮，开始第 1 次正式挑战'
        return '按下复位按钮，继续挑战'
      }
      if (this.stopping) return '停稳后显示本轮成绩'
      if (this.frame.state === 10) return '按下复位按钮，开始挑战'
      if (this.frame.state === 0) return '等待 PLC 获取有效反馈'
      return this.overlap ? '按下实体暂停按钮' : '夹爪指针进入目标窗口时，按下暂停按钮'
    },
    announcement() {
      const status = this.running ? '挑战进行中' : this.title
      return this.connectionLabel + ' · ' + status
    },
    band() {
      const { target, tolerance } = this.frame
      const a = this.positionPercent(target - tolerance)
      const b = this.positionPercent(target + tolerance)
      return { left: Math.min(a, b), width: Math.abs(a - b), center: this.positionPercent(target) }
    },
    pointer() { return this.positionPercent(this.frame.actual) }
  },
  watch: {
    shownGroup() { this.newScoreIds = [] }
  },
  methods: {
    positionPercent(value) {
      const { close, open } = this.frame
      return open === close ? 0 : 100 * Math.max(0, Math.min(1, (value - close) / (open - close)))
    },
    mm(value) { return Number.isFinite(value) ? (value / 1000).toFixed(3) : '—' },
    signed(value) { return (value > 0 ? '+' : '') + this.mm(value) },
    hex(value) { return Number.isFinite(value) ? '0x' + value.toString(16).padStart(4, '0').toUpperCase() : '—' },
    async refreshRanking() {
      const request = ++this.rankingRequest
      try {
        const response = await fetch('/api/local-ranking')
        if (!response.ok) throw new Error('榜单读取失败')
        const { enabled, boards, eventId, challenge, challengeNotice } = await response.json()
        if (request < this.rankingApplied) return
        this.rankingApplied = request
        if (this.rankingEnabled && eventId === this.eventId) {
          const previous = new Set(this.leaders.map(entry => entry.challengeId))
          const added = (boards[this.shownGroup] ?? []).filter(entry => !previous.has(entry.challengeId))
          if (added.length) this.newScoreIds = added.map(entry => entry.challengeId)
        } else {
          this.newScoreIds = []
        }
        this.rankingEnabled = enabled
        this.boards = boards
        this.eventId = eventId
        this.challenge = challenge
        this.challengeNotice = challengeNotice
      } catch (error) {
        this.recordingMessage = error.message
      }
    },
    async openRanking() {
      const dialog = this.$refs.rankingDialog
      if (!this.rankingEnabled || dialog.open || this.$refs.difficultyDialog.open) return
      this.recordingMessage = ''
      this.playerQuery = ''
      this.selectedPlayer = ''
      dialog.showModal()
      try {
        const response = await fetch('/api/local-ranking/players')
        if (!response.ok) throw new Error('名单读取失败')
        this.players = await response.json()
      } catch (error) {
        this.recordingMessage = error.message
      }
    },
    startChallenge() {
      if (!this.selectedPlayer || !this.canStartChallenge) return
      return this.sendRankingAction('start', { playerId: this.selectedPlayer, eventId: this.eventId }, '已选人。按实体复位开始第 1 次。', true)
    },
    finishChallenge(publish) {
      if (!this.reviewReady) return
      const message = publish ? '最佳成绩已录入。' : '本组结束，已回到自由试玩。'
      return this.sendRankingAction('finish', { challengeId: this.challenge.id, publish }, message)
    },
    startNewEvent() {
      if (this.challenge || this.recording) return
      if (!window.confirm('开始新场次？当前榜单将归档，每位玩家恢复 5 次机会。')) return
      return this.sendRankingAction('new-event', { eventId: this.eventId }, '已开始新场次。')
    },
    async sendRankingAction(action, body, message, close = false) {
      if (this.recording) return
      this.recording = true
      this.recordingMessage = ''
      try {
        const response = await fetch('/api/local-ranking/' + action, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body)
        })
        if (!response.ok) {
          const result = await response.json().catch(() => ({}))
          throw new Error(result.error ?? '排行榜操作失败')
        }
        await this.refreshRanking()
        this.selectedPlayer = ''
        this.recordingMessage = message
        if (close) this.$refs.rankingDialog.close()
      } catch (error) {
        this.recordingMessage = error.message
      } finally {
        this.recording = false
      }
    },
    openDifficulty() {
      const dialog = this.$refs.difficultyDialog
      if (dialog.open || this.$refs.rankingDialog.open) return
      this.difficultySelection = this.frame?.difficultyRequest ?? this.frame?.activeDifficulty ?? 1
      this.difficultyMessage = ''
      dialog.showModal()
    },
    async setDifficulty() {
      this.difficultyBusy = true
      this.difficultyMessage = ''
      try {
        const response = await fetch('/api/difficulty', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ difficulty: this.difficultySelection })
        })
        if (!response.ok) {
          const result = await response.json().catch(() => ({}))
          throw new Error(result.error ?? '难度请求未确认')
        }
        this.difficultyMessage = this.demo
          ? '已写入请求。下一轮演示时生效。'
          : '已写入请求。按实体复位按钮进入下一轮时生效。'
      } catch (error) {
        this.difficultyMessage = error.message
      } finally {
        this.difficultyBusy = false
      }
    },
    async fullscreen() {
      this.fullscreenError = ''
      try {
        if (document.fullscreenElement) await document.exitFullscreen()
        else await document.documentElement.requestFullscreen()
      } catch {
        this.fullscreenError = '无法切换全屏'
      }
    }
  },
  mounted() {
    document.addEventListener('fullscreenchange', () => { this.full = !!document.fullscreenElement })
    document.addEventListener('keydown', event => {
      if (!event.altKey || !event.shiftKey || event.repeat) return
      if (event.code === 'KeyD') {
        event.preventDefault()
        this.openDifficulty()
      }
      if (event.code === 'KeyF' && this.rankingEnabled) {
        event.preventDefault()
        this.openRanking()
      }
    })
    const events = new EventSource('/events')
    events.onopen = () => this.refreshRanking()
    events.addEventListener('leaderboard', () => this.refreshRanking())
    events.onmessage = ({ data }) => {
      const frame = JSON.parse(data)
      if (!frame.online || !frame.valid || !frame.success) this.hitFlash = false
      else if (this.online && this.f && (!this.f.valid || this.f.seq !== frame.seq)) this.hitFlash = true
      this.received = Date.now()
      this.online = frame.online
      this.demo = frame.demo
      this.reason = frame.reason
      if (frame.online) this.f = frame
    }
    events.onerror = () => { this.online = false; this.hitFlash = false; this.reason = '等待本地服务重连' }
    setInterval(() => {
      if (this.online && Date.now() - this.received > 2000) {
        this.online = false
        this.hitFlash = false
        this.reason = '数据停止刷新'
      }
    }, 500)
  }
}).mount('#app')
