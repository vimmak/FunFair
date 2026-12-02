import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { DatabaseSync } from 'node:sqlite'
import { openChallengeBook } from './challenge.js'

const player = { id: '001', name: '甲', label: '技术部 | 甲 | Alex' }
function attempt(id, errorUm, group = 'challenge') {
  return { id: String(id), group, errorUm, success: Math.abs(errorUm) < 600 }
}

test('同场同档一次正式挑战，五次后只发布绝对偏差最小的成绩', () => {
  const book = openChallengeBook()
  assert.equal(book.current(), null)
  assert.equal(book.start(player, 'challenge'), true)
  const { id } = book.current()
  assert.equal(book.start({ id: '002', name: '乙' }, 'simple'), false)
  assert.equal(book.newEvent(), false)
  assert.equal(book.addAttempt(id, attempt(999, 1, 'simple')), false)
  for (const [index, error] of [900, -30, 620, 30].entries()) {
    assert.equal(book.addAttempt(id, attempt(index, error)), true)
    assert.equal(book.addAttempt(id, attempt(index, 0)), false)
  }
  assert.equal(book.current().bestIndex, 1)
  assert.deepEqual(book.top('challenge'), [])
  assert.equal(book.latestPublished(), null)
  assert.equal(book.addAttempt(id, attempt(4, 550)), true)
  assert.equal(book.addAttempt(id, attempt(4, 0)), false)
  assert.equal(book.addAttempt(id, attempt(6, 0)), false)
  assert.deepEqual(book.top('challenge'), [{ challengeId: id, name: player.label, errorUm: -30, success: true }])
  assert.deepEqual(book.latestPublished(), { name: player.label, group: 'challenge', errorUm: -30 })
  assert.deepEqual(book.top('simple'), [])
  assert.equal(book.current(), null)
  assert.equal(book.start(player, 'challenge'), false)
  book.close()
})

test('挑战可恢复，自动录入跨重启保留，新场次归档且恢复机会', () => {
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
    book.close()
    book = openChallengeBook(file)
    assert.equal(book.current(), null)
    assert.equal(book.top('challenge').length, 1)
    assert.equal(book.addAttempt(id, attempt(5, 0)), false)
    assert.equal(book.start(player, 'challenge'), false)
    assert.equal(book.newEvent(), true)
    assert.equal(book.eventId(), original + 1)
    assert.deepEqual(book.top('challenge'), [])
    assert.equal(book.latestPublished(), null)
    assert.equal(book.top('challenge', original)[0].name, player.label)
    assert.equal(book.latestPublished(original).errorUm, 20)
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
        assert.equal(book.start({ id: String(index), name: group + index }, group), true)
        const { id } = book.current()
        for (let round = 0; round < 5; round++) {
          const errorUm = (index % 2 ? -1 : 1) * (index + round * 10)
          assert.equal(book.addAttempt(id, attempt(`${id}-${round}`, errorUm, group)), true)
        }
      }
      assert.deepEqual(book.top(group).map(({ name }) => name),
        Array.from({ length: 8 }, (_, i) => group + (i + 1)))
    }
    assert.deepEqual(book.top('simple'), [])
  } finally {
    book.close()
  }
})

test('升级已有成绩库保留原档成绩和进行中挑战，同一玩家可参加另外两档', () => {
  const dir = mkdtempSync(join(tmpdir(), 'funfair-challenge-upgrade-'))
  const file = join(dir, 'legacy.sqlite')
  let legacy
  let book
  try {
    legacy = new DatabaseSync(file)
    legacy.exec(`
      CREATE TABLE ranking_events (
        id INTEGER PRIMARY KEY,
        started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
      );
      CREATE TABLE ranking_challenges (
        id INTEGER PRIMARY KEY,
        event_id INTEGER NOT NULL REFERENCES ranking_events(id),
        player_id TEXT NOT NULL,
        name TEXT NOT NULL,
        avatar INTEGER NOT NULL,
        difficulty TEXT NOT NULL,
        status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'published', 'skipped')),
        UNIQUE (event_id, player_id)
      );
      CREATE UNIQUE INDEX active_challenge ON ranking_challenges(status) WHERE status = 'active';
      CREATE TABLE ranking_attempts (
        id INTEGER PRIMARY KEY,
        challenge_id INTEGER NOT NULL REFERENCES ranking_challenges(id),
        round_id TEXT NOT NULL UNIQUE,
        error_um INTEGER NOT NULL,
        success INTEGER NOT NULL CHECK (success IN (0, 1))
      );
      INSERT INTO ranking_events (id) VALUES (1);
      INSERT INTO ranking_challenges VALUES (7, 1, '001', '甲', 13, 'simple', 'published'),
        (9, 1, '002', '乙', 9, 'challenge', 'active');
      INSERT INTO ranking_attempts (challenge_id, round_id, error_um, success) VALUES
        (7, 'legacy-1', -31, 1), (7, 'legacy-2', 100, 1), (7, 'legacy-3', 200, 1),
        (7, 'legacy-4', 300, 1), (7, 'legacy-5', 400, 1), (9, 'legacy-6', 510, 1);
    `)
    legacy.close()
    legacy = undefined

    book = openChallengeBook(file)
    assert.deepEqual(book.top('simple'), [{ challengeId: 7, name: '甲', errorUm: -31, success: true }])
    assert.equal(book.current().id, 9)
    assert.equal(book.current().attempts.length, 1)
    assert.equal(book.start(player, 'advanced'), false)
    for (let i = 0; i < 4; i++) assert.equal(book.addAttempt(9, attempt('resumed-' + i, 500)), true)
    assert.equal(book.current(), null)
    assert.equal(book.top('challenge')[0].challengeId, 9)
    assert.equal(book.start(player, 'simple'), false)
    for (const group of ['advanced', 'challenge']) {
      assert.equal(book.start(player, group), true)
      const { id } = book.current()
      for (let i = 0; i < 5; i++) {
        assert.equal(book.addAttempt(id, attempt(group + i, 100 + i, group)), true)
      }
      assert.deepEqual(book.top(group)[0], { challengeId: id, name: player.label, errorUm: 100, success: true })
      assert.equal(book.start(player, group), false)
    }
    book.close()
    book = openChallengeBook(file)
    assert.deepEqual(['simple', 'advanced', 'challenge'].map(group => book.top(group).length), [1, 1, 2])
  } finally {
    legacy?.close()
    book?.close()
    rmSync(dir, { recursive: true, force: true })
  }
})

test('升级后自动录入旧版已有五次成绩的待确认挑战，保留旧版跳过的决定', () => {
  const dir = mkdtempSync(join(tmpdir(), 'funfair-challenge-publish-'))
  const file = join(dir, 'rank.sqlite')
  try {
    const book = openChallengeBook(file)
    book.start(player, 'challenge')
    const { id } = book.current()
    book.close()
    const legacy = new DatabaseSync(file)
    try {
      legacy.exec(`
        DROP TRIGGER publish_completed_challenge;
        INSERT INTO ranking_challenges (event_id, player_id, name, avatar, difficulty, status)
        VALUES (1, '002', '乙', 0, 'challenge', 'skipped');
      `)
      const add = legacy.prepare(`
        INSERT INTO ranking_attempts (challenge_id, round_id, error_um, success) VALUES (?, ?, ?, 1)
      `)
      for (let index = 1; index <= 5; index++) {
        add.run(id, 'pending-' + index, index * 12)
        add.run(id + 1, 'skipped-' + index, 0)
      }
    } finally {
      legacy.close()
    }
    for (let restart = 0; restart < 2; restart++) {
      const upgraded = openChallengeBook(file)
      try {
        assert.equal(upgraded.current(), null)
        assert.deepEqual(upgraded.top('challenge'), [{ challengeId: id, name: player.label, errorUm: 12, success: true }])
      } finally {
        upgraded.close()
      }
    }
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
