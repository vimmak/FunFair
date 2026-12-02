import { createApp } from '/vue.js'
import { languageKey, savedLanguage, translate } from './locale.js'

const runningStates = [30, 40, 50]
const stoppingStates = [55, 60, 70]
const difficulties = ['simple', 'advanced', 'challenge']
const rankingGroups = [...difficulties, 'fixed', 'moving']
const medals = ['purple', 'gold', 'silver', 'bronze']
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
    language: savedLanguage(),
    f: null,
    online: false,
    demo: false,
    reason: '',
    received: 0,
    snowflakes,
    hitFlash: false,
    full: false,
    fullscreenError: '',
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
    medals,
    rankingFilter: '',
    players: [],
    playerQuery: '',
    selectedPlayer: '',
    recording: false,
    recordingMessage: ''
  }),
  computed: {
    difficultyLabels() { return Object.fromEntries(difficulties.map((key, index) => [index + 1, this.t(key)])) },
    rankingLabels() { return Object.fromEntries(rankingGroups.map(key => [key, this.t(key)])) },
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
      if (!this.online) return this.t('plcOffline')
      return this.t(this.demo ? 'demo' : 'plcOnline')
    },
    modeLabel() {
      if (!this.frame) return ''
      return this.t({ 1: 'fixed', 2: 'moving' }[this.frame.mode] ?? 'unknownMode')
    },
    canSetDifficulty() { return this.frame?.protocolVersion === 4 },
    activeDifficultyLabel() { return this.difficultyLabels[this.frame?.activeDifficulty] },
    queuedDifficultyLabel() {
      const { difficultyRequest, activeDifficulty } = this.frame ?? {}
      return difficultyRequest !== activeDifficulty ? this.difficultyLabels[difficultyRequest] : undefined
    },
    attemptsDone() { return this.challenge?.attempts.length ?? 0 },
    bestAttempt() { return this.challenge?.attempts[this.challenge.bestIndex] },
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
      if (!this.online) return this.t(this.f ? 'disconnected' : 'connecting')
      if (this.faulted) return this.t('fault')
      if (this.outcome) return this.t(this.frame.success ? 'hitTitle' : 'miss')
      if (this.stopping) return this.t('settling')
      if (this.frame.state === 10) return this.t('ready')
      if (this.frame.state === 0) return this.t('waiting')
      return this.t(this.overlap ? 'pauseNow' : 'aim')
    },
    hint() {
      if (!this.online) return this.t(this.reason || 'waitingData')
      if (this.faulted) return this.t('checkDiagnostics')
      if (this.outcome) {
        if (this.challenge && this.attemptsDone === 0) return this.t('firstAttempt')
        return this.t('continueGame')
      }
      if (this.stopping) return this.t('settlingHint')
      if (this.frame.state === 10) return this.t('readyHint')
      if (this.frame.state === 0) return this.t('waitingHint')
      return this.t(this.overlap ? 'pressPause' : 'aimHint')
    },
    announcement() {
      const status = this.running ? this.t('running') : this.title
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
    language: {
      immediate: true,
      handler(language) {
        document.documentElement.lang = language
        document.title = this.t('pageTitle')
      }
    },
    shownGroup() { this.newScoreIds = [] }
  },
  methods: {
    t(key, values) { return translate(this.language, key, values) },
    toggleLanguage() {
      this.language = this.language === 'en' ? 'zh-CN' : 'en'
      try { localStorage.setItem(languageKey, this.language) } catch { /* Browser storage is optional. */ }
    },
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
        if (!response.ok) throw new Error('rankingReadError')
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
        if (!response.ok) throw new Error('playerReadError')
        this.players = await response.json()
      } catch (error) {
        this.recordingMessage = error.message
      }
    },
    startChallenge() {
      if (!this.selectedPlayer || !this.canStartChallenge) return
      return this.sendRankingAction('start', { playerId: this.selectedPlayer, eventId: this.eventId }, 'playerSelected', true)
    },
    startNewEvent() {
      if (this.challenge || this.recording) return
      if (!window.confirm(this.t('confirmNewEvent'))) return
      return this.sendRankingAction('new-event', { eventId: this.eventId }, 'newEventStarted')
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
          throw new Error(result.error ?? 'rankingActionError')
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
          throw new Error(result.error ?? 'difficultyError')
        }
        this.difficultyMessage = this.demo ? 'difficultySetDemo' : 'difficultySet'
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
        this.fullscreenError = 'fullscreenError'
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
    events.onerror = () => { this.online = false; this.hitFlash = false; this.reason = 'reconnecting' }
    setInterval(() => {
      if (this.online && Date.now() - this.received > 2000) {
        this.online = false
        this.hitFlash = false
        this.reason = 'stale'
      }
    }, 500)
  }
}).mount('#app')
