import { DatabaseSync } from 'node:sqlite'

export const attemptLimit = 5

const challengeColumns = `(
  id INTEGER PRIMARY KEY,
  event_id INTEGER NOT NULL REFERENCES ranking_events(id),
  player_id TEXT NOT NULL,
  name TEXT NOT NULL,
  avatar INTEGER NOT NULL,
  difficulty TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'published', 'skipped')),
  UNIQUE (event_id, player_id, difficulty)
)`
const activeChallengeIndex = `
  CREATE UNIQUE INDEX IF NOT EXISTS active_challenge
  ON ranking_challenges(status) WHERE status = 'active'
`

function migrateChallengeEligibility(db) {
  const oldUniqueKey = db.prepare(`
    SELECT 1
    FROM pragma_index_list('ranking_challenges') AS i
    JOIN pragma_index_info(i.name) AS c
    WHERE i."unique" = 1 AND i.partial = 0
    GROUP BY i.name
    HAVING COUNT(*) = 2 AND SUM(c.name IN ('event_id', 'player_id')) = 2
  `)
  if (!oldUniqueKey.get()) return

  // Preserve challenge IDs so existing attempts still refer to the same challenge.
  db.exec('PRAGMA foreign_keys = OFF')
  let began = false
  try {
    db.exec('BEGIN IMMEDIATE')
    began = true
    if (oldUniqueKey.get()) {
      db.exec(`
        CREATE TABLE ranking_challenges_new ${challengeColumns};
        INSERT INTO ranking_challenges_new (id, event_id, player_id, name, avatar, difficulty, status)
        SELECT id, event_id, player_id, name, avatar, difficulty, status FROM ranking_challenges;
        DROP TABLE ranking_challenges;
        ALTER TABLE ranking_challenges_new RENAME TO ranking_challenges;
        ${activeChallengeIndex};
      `)
      if (db.prepare('PRAGMA foreign_key_check').get()) {
        throw new Error('排行榜升级后发现无对应挑战的成绩')
      }
    }
    db.exec('COMMIT')
  } catch (error) {
    if (began) db.exec('ROLLBACK')
    throw error
  } finally {
    db.exec('PRAGMA foreign_keys = ON')
  }
}

export function openChallengeBook(filename = ':memory:') {
  const db = new DatabaseSync(filename)
  db.exec(`
    CREATE TABLE IF NOT EXISTS ranking_events (
      id INTEGER PRIMARY KEY,
      started_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
    );
    INSERT INTO ranking_events (id) VALUES (1) ON CONFLICT(id) DO NOTHING;
    CREATE TABLE IF NOT EXISTS ranking_challenges ${challengeColumns};
    ${activeChallengeIndex};
    CREATE TABLE IF NOT EXISTS ranking_attempts (
      id INTEGER PRIMARY KEY,
      challenge_id INTEGER NOT NULL REFERENCES ranking_challenges(id),
      round_id TEXT NOT NULL UNIQUE,
      error_um INTEGER NOT NULL,
      success INTEGER NOT NULL CHECK (success IN (0, 1))
    );
  `)
  try {
    migrateChallengeEligibility(db)
    db.exec(`
      CREATE TRIGGER IF NOT EXISTS publish_completed_challenge
      AFTER INSERT ON ranking_attempts
      BEGIN
        UPDATE ranking_challenges SET status = 'published'
        WHERE id = NEW.challenge_id AND status = 'active'
          AND (SELECT COUNT(*) FROM ranking_attempts WHERE challenge_id = NEW.challenge_id) = ${attemptLimit};
      END;

      UPDATE ranking_challenges SET status = 'published'
      WHERE status = 'active'
        AND (SELECT COUNT(*) FROM ranking_attempts WHERE challenge_id = ranking_challenges.id) = ${attemptLimit};
    `)
  } catch (error) {
    db.close()
    throw error
  }
  const event = db.prepare('SELECT MAX(id) AS id FROM ranking_events')
  const active = db.prepare(`
    SELECT id, name, difficulty AS "group"
    FROM ranking_challenges WHERE status = 'active'
  `)
  const attempts = db.prepare(`
    SELECT error_um AS errorUm, success FROM ranking_attempts WHERE challenge_id = ? ORDER BY id
  `)
  const start = db.prepare(`
    INSERT INTO ranking_challenges (event_id, player_id, name, avatar, difficulty)
    SELECT MAX(id), ?, ?, 0, ? FROM ranking_events
    HAVING NOT EXISTS (SELECT 1 FROM ranking_challenges WHERE status = 'active')
    ON CONFLICT(event_id, player_id, difficulty) DO NOTHING
  `)
  const addAttempt = db.prepare(`
    INSERT INTO ranking_attempts (challenge_id, round_id, error_um, success)
    SELECT id, ?, ?, ? FROM ranking_challenges WHERE id = ? AND status = 'active' AND difficulty = ?
      AND (SELECT COUNT(*) FROM ranking_attempts WHERE challenge_id = ranking_challenges.id) < ?
    ON CONFLICT(round_id) DO NOTHING
  `)
  const latest = db.prepare(`
    SELECT c.name, c.difficulty AS "group", a.error_um AS errorUm
    FROM ranking_challenges c JOIN ranking_attempts a ON a.id = (
      SELECT id FROM ranking_attempts WHERE challenge_id = c.id ORDER BY ABS(error_um), id LIMIT 1
    )
    WHERE c.event_id = ? AND c.status = 'published'
    ORDER BY c.id DESC LIMIT 1
  `)
  const newEvent = db.prepare(`
    INSERT INTO ranking_events (started_at) SELECT CURRENT_TIMESTAMP
    WHERE NOT EXISTS (SELECT 1 FROM ranking_challenges WHERE status = 'active')
  `)
  const top = db.prepare(`
    WITH best AS (
      SELECT c.id AS challenge_id, c.name, a.id, a.error_um, a.success,
             ROW_NUMBER() OVER (PARTITION BY c.id ORDER BY ABS(a.error_um), a.id) AS attempt
      FROM ranking_challenges c JOIN ranking_attempts a ON a.challenge_id = c.id
      WHERE c.event_id = ? AND c.difficulty = ? AND c.status = 'published'
    )
    SELECT challenge_id AS challengeId, name, error_um AS errorUm, success
    FROM best WHERE attempt = 1 ORDER BY ABS(error_um), id LIMIT 8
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
      // The former avatar column is still required by existing databases.
      return start.run(player.id, player.label ?? player.name, group).changes === 1
    },
    addAttempt(id, round) {
      return addAttempt.run(round.id, round.errorUm, Number(round.success), id, round.group, attemptLimit).changes === 1
    },
    latestPublished(eventId = event.get().id) {
      const row = latest.get(eventId)
      return row ? { ...row } : null
    },
    newEvent() { return newEvent.run().changes === 1 },
    top(group, eventId = event.get().id) { return top.all(eventId, group).map(score) },
    close() { db.close() }
  }
}
