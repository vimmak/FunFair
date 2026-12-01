import test from 'node:test'
import assert from 'node:assert/strict'
import { monitorRounds, parseRoster } from './roster.js'

test('UTF-8 Excel 名单保留前导零及同名玩家，拒绝重复 ID', () => {
  const players = parseRoster('\uFEFF"姓名","ID"\r\n"张三","001"\r\n张三,002\r\n"李,四",P03\r\n')
  assert.deepEqual([...players.values()], [
    { id: '001', name: '张三' }, { id: '002', name: '张三' }, { id: 'P03', name: '李,四' }
  ])
  assert.throws(() => parseRoster('id,name\n001,张三\n001,李四'), /ID 重复/)
})

test('只捕获本次在线会话的新成绩，断线重连后同一轮沿用同一标识', () => {
  const observe = monitorRounds()
  const frame = { online: true, valid: true, state: 80, seq: 2, mode: 2,
    activeDifficulty: 3, lastError: -250, lastSuccess: true }

  assert.equal(observe(frame), null)
  assert.equal(observe({ ...frame, state: 50, valid: false }), null)
  const first = observe({ ...frame, seq: 3 })
  assert.deepEqual([first.group, first.errorUm, first.success], ['challenge', -250, true])
  assert.equal(observe({ ...frame, online: false }), null)
  assert.equal(observe({ ...frame, seq: 3 }), first)
  assert.equal(observe({ ...frame, valid: false, state: 30 }), null)
  const next = observe({ ...frame, seq: 1, activeDifficulty: 1 })
  assert.notEqual(next.id, first.id)
  assert.equal(next.group, 'simple')
})

test('四列名单按部门、姓名和英文名拼接，缺英文名时保留占位', () => {
  const players = parseRoster('id,department,name,englishName\nFF-001,技术部,测试甲,Alex\nFF-002,客服部,测试乙,')
  assert.equal(players.get('FF-001').label, '技术部 | 测试甲 | Alex')
  assert.equal(players.get('FF-002').label, '客服部 | 测试乙 | —')
})
