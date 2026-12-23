import { DatabaseSync } from 'node:sqlite'
import { mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'

// Keep statements synchronous inside a transaction. A failed batch never commits a partial upload.
export function openDatabase(path) {
  mkdirSync(dirname(path), { recursive: true })
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;')
  db.exec(readFileSync(new URL('../../../cf-worker/schema.sql', import.meta.url), 'utf8'))
  function prepare(sql, args = []) {
    function execute() {
      const stmt = db.prepare(sql)
      if (stmt.columns().length) return { results: stmt.all(...args) }
      const { changes, lastInsertRowid } = stmt.run(...args)
      return { meta: { changes, last_row_id: lastInsertRowid } }
    }
    return {
      bind: (...values) => prepare(sql, values),
      first: () => db.prepare(sql).get(...args),
      all: execute,
      run: execute,
      write: !/^\s*SELECT\b/i.test(sql),
    }
  }
  return {
    prepare,
    close: () => db.close(),
    batch(statements) {
      db.exec(statements.some((q) => q.write) ? 'BEGIN IMMEDIATE' : 'BEGIN')
      try {
        const rows = statements.map((q) => q.run())
        db.exec('COMMIT')
        return rows
      } catch (e) {
        db.exec('ROLLBACK')
        throw e
      }
    },
  }
}
