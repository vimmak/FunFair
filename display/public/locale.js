export const languageKey = 'funfair-language'

const messages = {
  pageTitle: ['冬日停位挑战', 'Winter Stop Challenge'],
  language: ['界面语言', 'Display language'],
  fullscreen: ['全屏', 'Full screen'], exitFullscreen: ['退出全屏', 'Exit full screen'],
  fullscreenError: ['无法切换全屏', 'Full screen is unavailable.'],
  plcOffline: ['PLC 离线', 'PLC offline'], plcOnline: ['PLC 在线', 'PLC online'], demo: ['演示模式', 'Demo mode'],
  fixed: ['固定目标', 'Fixed target'], moving: ['移动目标', 'Moving target'], unknownMode: ['模式未知', 'Unknown mode'],
  simple: ['简单', 'Easy'], advanced: ['进阶', 'Advanced'], challenge: ['挑战', 'Expert'],
  disconnected: ['连接中断', 'Connection lost'], connecting: ['等待连接', 'Connecting'],
  fault: ['夹爪等待恢复', 'Gripper fault'], hitTitle: ['命中！', 'Hit!'], hit: ['命中', 'Hit'], miss: ['未命中', 'Miss'],
  settling: ['等待停稳', 'Stopping'], ready: ['等待启动', 'Ready to start'], waiting: ['等待夹爪就绪', 'Gripper starting'],
  pauseNow: ['现在暂停', 'Pause now'], aim: ['看准目标', 'Time your stop'], running: ['挑战进行中', 'Challenge in progress'],
  waitingData: ['等待现场数据', 'Waiting for PLC data'], checkDiagnostics: ['请查看设备状态和诊断码', 'Check device status and fault codes.'],
  firstAttempt: ['按下复位按钮，开始第 1 次正式挑战', 'Press RESET to start attempt 1.'],
  continueGame: ['按下复位按钮，继续挑战', 'Press RESET to play again.'],
  settlingHint: ['停稳后显示本轮成绩', 'Your result appears when the gripper stops.'],
  readyHint: ['按下复位按钮，开始挑战', 'Press RESET to start.'], waitingHint: ['等待 PLC 获取有效反馈', 'Waiting for valid gripper feedback.'],
  pressPause: ['按下实体暂停按钮', 'Press PAUSE.'], aimHint: ['夹爪指针进入目标窗口时，按下暂停按钮', 'Press PAUSE with the pointer in the target window.'],
  gripperPosition: ['夹爪位置', 'Gripper position'], freePlay: ['自由试玩 · 成绩不入榜', 'Free play · Unranked'],
  attempts: ['已完成 {count} / 5 次', '{count} / 5 attempts'], bestAttempt: ['当前最佳 {error} mm（第 {round} 次）', 'Best so far: {error} mm (attempt {round})'],
  track: ['夹爪开合轨道', 'Gripper travel'], pointer: ['夹爪指针', 'Gripper pointer'], targetWindow: ['目标窗口', 'Target window'],
  closePosition: ['夹紧', 'Closed'], openPosition: ['张开', 'Open'], targetPosition: ['目标位置', 'Target position'],
  tolerance: ['判定容差', 'Tolerance'], stopError: ['停位偏差', 'Stop error'], liveError: ['实时偏差', 'Live error'],
  leaderboard: ['成绩排行榜', 'Leaderboard'], topEight: ['前 8 名', 'Top 8'], rankingOrder: ['前 8 名 · 按绝对偏差排名', 'Top 8 by absolute error'],
  rankingGroup: ['榜单档位', 'Leaderboard group'], currentGroup: ['当前档', 'Current'], noScores: ['暂无成绩', 'No scores yet'],
  purple: ['第 1 名 · 紫色荣誉奖牌', '1st place · Purple medal'], gold: ['第 2 名 · 金牌', '2nd place · Gold medal'],
  silver: ['第 3 名 · 银牌', '3rd place · Silver medal'], bronze: ['第 4 名 · 铜牌', '4th place · Bronze medal'],
  lastScore: ['最近成绩', 'Last result'], state: ['状态', 'State'], program: ['程序', 'Program'], gripper: ['夹爪', 'Gripper'],
  chooseDifficulty: ['选择难度', 'Select difficulty'], active: ['当前', 'Active'], pending: ['待生效', 'Pending'],
  requiresProtocol: ['请连接支持三档难度的 PLC（显示协议 4）。', 'Connect to a PLC that supports three difficulty levels (display protocol 4).'],
  nextDifficulty: ['下一轮难度', 'Next round difficulty'], save: ['保存', 'Save'], close: ['关闭', 'Close'],
  staffMenu: ['工作人员菜单', 'Staff menu'], event: ['第 {id} 场', 'Event {id}'], best: ['最佳', 'Best'],
  automaticEntry: ['按实体复位继续。第 5 次停稳后自动录入最佳成绩。', 'Press RESET to continue. Your best result is saved after attempt 5.'],
  canStart: ['当前档位为{group}。每人本场每档各 5 次。选人后按实体复位开始。', 'Current group: {group}. Each player gets five attempts per group. Select a player, then press RESET.'],
  applyDifficulty: ['难度待生效。请先按复位应用新难度，再暂停停稳后选人。', 'Press RESET to apply the pending difficulty, then pause and wait for the result before selecting a player.'],
  waitBeforeStart: ['请先暂停并等待夹爪停稳出成绩，再开始正式挑战。', 'Press PAUSE and wait for a result before starting a ranked challenge.'],
  searchPlayers: ['按姓名、英文名、部门或 ID 查找', 'Search by name, English name, department, or ID'],
  rosterPlayer: ['名单中的玩家', 'Player roster'], selectPlayer: ['请选择', 'Select a player'], noPlayers: ['没有匹配的玩家', 'No matching players'],
  startChallenge: ['开始正式挑战', 'Start ranked challenge'], newEvent: ['开始新场次', 'Start new event'],
  confirmNewEvent: ['开始新场次？当前榜单将归档，每位玩家恢复 5 次机会。', 'Start a new event? The current leaderboard will be archived, and each player will get five attempts per group.'],
  newEventStarted: ['已开始新场次。', 'New event started.'], playerSelected: ['已选人。按实体复位开始第 1 次。', 'Player selected. Press RESET to start attempt 1.'],
  rankingReadError: ['榜单读取失败', 'Could not load the leaderboard.'], playerReadError: ['名单读取失败', 'Could not load the player roster.'],
  rankingActionError: ['排行榜操作失败', 'The leaderboard action failed.'], difficultyError: ['难度请求未确认', 'Difficulty change could not be confirmed.'],
  difficultySetDemo: ['已写入请求。下一轮演示时生效。', 'Saved for the next demo round.'],
  difficultySet: ['已写入请求。按实体复位按钮进入下一轮时生效。', 'Saved. Press RESET to apply it in the next round.'],
  reconnecting: ['等待本地服务重连', 'Reconnecting to the display service…'], stale: ['数据停止刷新', 'PLC data stopped updating.']
}

const serverEnglish = {
  '等待数据': 'Waiting for PLC data',
  'PLC 显示数据停止刷新': 'PLC display data stopped updating.',
  'PLC 显示协议已切换': 'The PLC display protocol changed.',
  '当前难度与正式挑战不一致，本次未计入。': 'This attempt was skipped because the difficulty changed.',
  '排行榜未启用': 'The leaderboard is disabled.',
  '请先暂停并等待夹爪停稳出成绩，再选人': 'Press PAUSE and wait for a result before selecting a player.',
  '场次已更新，请重新选人': 'The event changed. Select a player again.',
  '难度待生效，请先按复位，再暂停停稳后选人': 'Press RESET to apply the difficulty, then pause and wait for a result before selecting a player.',
  '请选择名单中的玩家': 'Select a player from the roster.',
  '已有挑战进行中，或该玩家已用完本场该难度的机会': 'A challenge is active, or this player has used all attempts in this group.',
  '请先完成挑战，或刷新当前场次后重试': 'Finish the active challenge, or refresh the page and try again.',
  '请选择 1、2 或 3 档': 'Select difficulty 1, 2, or 3.',
  '正式挑战进行中，难度已锁定': 'Difficulty is locked during a ranked challenge.',
  '当前 PLC 或协议无法写入难度': 'The connected PLC or protocol does not support difficulty changes.',
  '已有难度请求正在写入': 'A difficulty change is already in progress.',
  'PLC 写入未确认，请核对当前请求': 'The PLC did not confirm the change. Check the current request.'
}

export function translate(language, key, values = {}) {
  const english = language === 'en'
  const text = Object.hasOwn(messages, key) ? messages[key][Number(english)] :
    english && Object.hasOwn(serverEnglish, key) ? serverEnglish[key] : key
  return text.replace(/\{(\w+)\}/g, (placeholder, name) => values[name] ?? placeholder)
}

export function savedLanguage() {
  try { return localStorage.getItem(languageKey) === 'en' ? 'en' : 'zh-CN' }
  catch { return 'zh-CN' }
}
