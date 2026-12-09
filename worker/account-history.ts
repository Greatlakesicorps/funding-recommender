import { DurableObject } from "cloudflare:workers";
import type { SavedSearch } from "../src/search-history";

const HISTORY_RETENTION_MS = 210 * 24 * 60 * 60 * 1000;

export class AccountHistory extends DurableObject<unknown> {
  private get sql() {
    return this.ctx.storage.sql;
  }

  constructor(ctx: DurableObjectState, env: unknown) {
    super(ctx, env);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS searches (
      id TEXT PRIMARY KEY, title TEXT NOT NULL, createdAt INTEGER NOT NULL,
      updatedAt INTEGER NOT NULL, messages TEXT NOT NULL
    )`);
    this.sql.exec(
      "CREATE INDEX IF NOT EXISTS history_updated ON searches(updatedAt)",
    );
  }

  list() {
    return this.sql
      .exec<{
        id: string;
        title: string;
        createdAt: number;
        updatedAt: number;
      }>(
        "SELECT id, title, createdAt, updatedAt FROM searches WHERE updatedAt > ? ORDER BY updatedAt DESC, id",
        Date.now() - HISTORY_RETENTION_MS,
      )
      .toArray();
  }

  get(id: string): SavedSearch | null {
    const row = this.sql
      .exec<{
        id: string;
        title: string;
        createdAt: number;
        updatedAt: number;
        messages: string;
      }>(
        "SELECT * FROM searches WHERE id = ? AND updatedAt > ?",
        id,
        Date.now() - HISTORY_RETENTION_MS,
      )
      .toArray()[0];
    return row
      ? {
          ...row,
          messages: JSON.parse(row.messages) as SavedSearch["messages"],
        }
      : null;
  }

  async save(search: SavedSearch, expected: number | null) {
    const version = this.ctx.storage.transactionSync(() => {
      const existing = this.get(search.id);
      if ((existing?.updatedAt ?? null) !== expected) return null;
      const now = Math.max(Date.now(), (existing?.updatedAt ?? 0) + 1);
      this.sql.exec(
        `INSERT INTO searches VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET title = excluded.title,
         updatedAt = excluded.updatedAt, messages = excluded.messages`,
        search.id,
        search.title,
        existing?.createdAt ?? now,
        now,
        JSON.stringify(search.messages),
      );
      return now;
    });
    if (version !== null) await this.scheduleCleanup();
    return version;
  }

  delete(id?: string) {
    if (id === undefined) this.sql.exec("DELETE FROM searches");
    else this.sql.exec("DELETE FROM searches WHERE id = ?", id);
  }

  async alarm() {
    this.sql.exec(
      "DELETE FROM searches WHERE updatedAt <= ?",
      Date.now() - HISTORY_RETENTION_MS,
    );
    await this.scheduleCleanup();
  }

  private async scheduleCleanup() {
    const oldest = this.sql
      .exec<{ updatedAt: number }>(
        "SELECT updatedAt FROM searches ORDER BY updatedAt LIMIT 1",
      )
      .toArray()[0];
    if (oldest)
      await this.ctx.storage.setAlarm(oldest.updatedAt + HISTORY_RETENTION_MS);
  }
}
