import { randomUUID } from 'node:crypto'

import { isDifficulty } from './protocol.js'

export const rankingGroups = ['simple', 'advanced', 'challenge', 'fixed', 'moving']

function csvFields(line) {
  const fields = line.split(/,(?=(?:[^"]*"[^"]*")*[^"]*$)/).map(field => field.trim())
  if (!fields.every(field => /^(?:"(?:[^"]|"")*"|[^",]*)$/.test(field))) return []
  return fields.map(field =>
    (field.startsWith('"') ? field.slice(1, -1).replaceAll('""', '"') : field).trim())
}

export function parseRoster(csv) {
  const lines = csv.trim().split(/\r?\n/)
  const headers = csvFields(lines.shift()).map(field => field.toLowerCase())
  const idColumn = headers.findIndex(field => ['id', '玩家id'].includes(field))
  const nameColumn = headers.findIndex(field => ['name', '姓名'].includes(field))
  const departmentColumn = headers.findIndex(field => ['department', '部门'].includes(field))
  const englishColumn = headers.findIndex(field => ['englishname', '英文名'].includes(field))
  const fullRoster = headers.length === 4 && departmentColumn >= 0 && englishColumn >= 0
  if ((!fullRoster && headers.length !== 2) || idColumn < 0 || nameColumn < 0) {
    throw new Error('名单表头应为 id,department,name,englishName 或 id,name')
  }

  const players = new Map()
  for (const [index, line] of lines.entries()) {
    if (!line.trim()) continue
    const fields = csvFields(line)
    const id = fields[idColumn]
    const name = fields[nameColumn]
    const department = fields[departmentColumn]
    const englishName = fields[englishColumn]
    if (fields.length !== headers.length || !id || !name || id.length > 80 ||
        [...name].length > 40 || players.has(id) || (fullRoster && !department)) {
      throw new Error(`名单第 ${index + 2} 行格式错误、必填字段为空或 ID 重复`)
    }
    const player = { id, name }
    if (fullRoster) {
      Object.assign(player, { department, englishName, label: [department, name, englishName || '—'].join(' | ') })
    }
    players.set(id, player)
  }
  if (!players.size) throw new Error('名单没有玩家')
  return players
}

export function rankingGroup(frame) {
  if (isDifficulty(frame.activeDifficulty)) return rankingGroups[frame.activeDifficulty - 1]
  return frame.mode === 2 ? 'moving' : 'fixed'
}

export function monitorRounds() {
  let canRecord = false
  let round
  return frame => {
    if (!frame.online) return null
    if (frame.state !== 80 || !frame.valid || !frame.seq) {
      canRecord = true
      round = null
      return null
    }
    // A server starting on an existing result cannot know whether it was recorded.
    if (!canRecord) return null
    if (round?.sequence !== frame.seq) {
      round = {
        id: randomUUID(), sequence: frame.seq, group: rankingGroup(frame),
        errorUm: frame.lastError, success: frame.lastSuccess
      }
    }
    return round
  }
}
