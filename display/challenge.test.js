import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { openChallengeBook } from './challenge.js'

const player = { id: '001', name: '甲', label: '技术部 | 甲 | Alex' }
function attempt(id, errorUm, group = 'challenge') {
  return { id: String(id), group, errorUm, success: Math.abs(errorUm) < 600 }
}

test('同场一次正式挑战，五次后只发布绝对偏差最小的成绩', () => {
  const book = openChallengeBook()
  assert.equal(book.current(), null)
  assert.equal(book.start(player, 'challenge'), true)
  const { id } = book.current()
  assert.equal(book.start({ id: '002', name: '乙' }, 'simple'), false)
  assert.equal(book.newEvent(), false)
  assert.equal(book.addAttempt(id, attempt(999, 1, 'simple')), false)
  for (const [index, error] of [900, -30, 620, 30, 550].entries()) {
    assert.equal(book.finish(id, true), false)
    assert.equal(book.addAttempt(id, attempt(index, error)), true)
    assert.equal(book.addAttempt(id, attempt(index, 0)), false)
  }
  assert.equal(book.current().bestIndex, 1)
  assert.equal(book.addAttempt(id, attempt(6, 0)), false)
  assert.deepEqual(book.top('challenge'), [])
  assert.equal(book.finish(id, true), true)
  assert.equal(book.finish(id, true), false)
  assert.deepEqual(book.top('challenge'), [{ name: player.label, errorUm: -30, success: true }])
  assert.deepEqual(book.top('simple'), [])
  assert.equal(book.current(), null)
  assert.equal(book.start(player, 'challenge'), false)
  book.close()
})

test('挑战可恢复，不录入仍消耗本场机会，新场次归档且恢复机会', () => {
  const dir = mkdtempSync(join(tmpdir(), 'funfair-challenge-'))
  const file = join(dir, 'rank.sqlite')
  let book = openChallengeBook(file)
  try {
    assert.equal(book.start(player, 'challenge'), true)
    const original = book.eventId()
    const { id } = book.current()
    book.addAttempt(id, attempt(1, 500))
    book.close()
    book = openChallengeBook(file)
    assert.equal(book.current().attempts.length, 1)
    for (let index = 2; index <= 5; index++) book.addAttempt(id, attempt(index, index * 10))
    assert.equal(book.finish(id, false), true)
    assert.deepEqual(book.top('challenge'), [])
    assert.equal(book.start(player, 'challenge'), false)
    const published = { id: '002', name: '乙' }
    assert.equal(book.start(published, 'challenge'), true)
    for (let index = 6; index <= 10; index++) book.addAttempt(book.current().id, attempt(index, 500))
    assert.equal(book.finish(book.current().id, true), true)
    assert.equal(book.newEvent(), true)
    assert.equal(book.eventId(), original + 1)
    assert.deepEqual(book.top('challenge'), [])
    assert.equal(book.top('challenge', original)[0].name, '乙')
    assert.equal(book.start(player, 'challenge'), true)
  } finally {
    book.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('各档独立返回前八名，按绝对偏差升序排列', () => {
  const book = openChallengeBook()
  try {
    for (const group of ['advanced', 'challenge']) {
      for (let index = 10; index >= 1; index--) {
        assert.equal(book.start({ id: group + index, name: group + index }, group), true)
        const { id } = book.current()
        for (let round = 0; round < 5; round++) {
          const errorUm = (index % 2 ? -1 : 1) * (index + round * 10)
          assert.equal(book.addAttempt(id, attempt(`${id}-${round}`, errorUm, group)), true)
        }
        assert.equal(book.finish(id, true), true)
      }
      assert.deepEqual(book.top(group).map(({ name }) => name),
        Array.from({ length: 8 }, (_, i) => group + (i + 1)))
    }
    assert.deepEqual(book.top('simple'), [])
  } finally {
    book.close()
  }
})
