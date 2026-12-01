import { createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'

export const attemptLimit = 5

export function openChallengeBook(filename = ':memory:') {
  const db = new DatabaseSync(filename)
  db.exec(`
    CREATE TABLE IF NOT EXISTS ranking_events (
      id INTEGER PRIMARY KEY,
      started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO ranking_events (id) VALUES (1) ON CONFLICT(id) DO NOTHING;
    CREATE TABLE IF NOT EXISTS ranking_challenges (
      id INTEGER PRIMARY KEY,
      event_id INTEGER NOT NULL REFERENCES ranking_events(id),
      player_id TEXT NOT NULL,
      name TEXT NOT NULL,
      avatar INTEGER NOT NULL,
      difficulty TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'published', 'skipped')),
      UNIQUE (event_id, player_id)
    );
    CREATE UNIQUE INDEX IF NOT EXISTS active_challenge
      ON ranking_challenges(status) WHERE status = 'active';
    CREATE TABLE IF NOT EXISTS ranking_attempts (
      id INTEGER PRIMARY KEY,
      challenge_id INTEGER NOT NULL REFERENCES ranking_challenges(id),
      round_id TEXT NOT NULL UNIQUE,
      error_um INTEGER NOT NULL,
      success INTEGER NOT NULL CHECK (success IN (0, 1))
    );
  `)
  const event = db.prepare('SELECT MAX(id) AS id FROM ranking_events')
  const active = db.prepare(`
    SELECT id, name, avatar, difficulty AS "group"
    FROM ranking_challenges WHERE status = 'active'
  `)
  const attempts = db.prepare(`
    SELECT error_um AS errorUm, success FROM ranking_attempts WHERE challenge_id = ? ORDER BY id
  `)
  const start = db.prepare(`
    INSERT INTO ranking_challenges (event_id, player_id, name, avatar, difficulty)
    SELECT MAX(id), ?, ?, ?, ? FROM ranking_events
    HAVING NOT EXISTS (SELECT 1 FROM ranking_challenges WHERE status = 'active')
    ON CONFLICT DO NOTHING
  `)
  const addAttempt = db.prepare(`
    INSERT INTO ranking_attempts (challenge_id, round_id, error_um, success)
    SELECT id, ?, ?, ? FROM ranking_challenges WHERE id = ? AND status = 'active' AND difficulty = ?
      AND (SELECT COUNT(*) FROM ranking_attempts WHERE challenge_id = ranking_challenges.id) < ?
    ON CONFLICT(round_id) DO NOTHING
  `)
  const finish = db.prepare(`
    UPDATE ranking_challenges SET status = ?
    WHERE id = ? AND status = 'active'
      AND (SELECT COUNT(*) FROM ranking_attempts WHERE challenge_id = ranking_challenges.id) = ?
  `)
  const newEvent = db.prepare(`
    INSERT INTO ranking_events (started_at) SELECT CURRENT_TIMESTAMP
    WHERE NOT EXISTS (SELECT 1 FROM ranking_challenges WHERE status = 'active')
  `)
  const top = db.prepare(`
    WITH best AS (
      SELECT c.id AS challenge_id, c.name, c.avatar, a.id, a.error_um, a.success,
             ROW_NUMBER() OVER (PARTITION BY c.id ORDER BY ABS(a.error_um), a.id) AS attempt
      FROM ranking_challenges c JOIN ranking_attempts a ON a.challenge_id = c.id
      WHERE c.event_id = ? AND c.difficulty = ? AND c.status = 'published'
    )
    SELECT name, avatar, error_um AS errorUm, success
    FROM best WHERE attempt = 1 ORDER BY ABS(error_um), id LIMIT 5
  `)
  const score = row => ({ ...row, success: Boolean(row.success) })

  return {
    eventId() { return event.get().id },
    current() {
      const session = active.get()
      if (!session) return null
      const results = attempts.all(session.id).map(score)
      const bestIndex = results.reduce((best, result, index) =>
        best < 0 || Math.abs(result.errorUm) < Math.abs(results[best].errorUm) ? index : best, -1)
      return { ...session, attempts: results, bestIndex }
    },
    start(player, group) {
      const avatar = createHash('sha256').update(player.id).digest()[0] % 16
      return start.run(player.id, player.label ?? player.name, avatar, group).changes === 1
    },
    addAttempt(id, round) {
      return addAttempt.run(round.id, round.errorUm, Number(round.success), id, round.group, attemptLimit).changes === 1
    },
    finish(id, publish) {
      return finish.run(publish ? 'published' : 'skipped', id, attemptLimit).changes === 1
    },
    newEvent() { return newEvent.run().changes === 1 },
    top(group, eventId = event.get().id) { return top.all(eventId, group).map(score) },
    close() { db.close() }
  }
}
