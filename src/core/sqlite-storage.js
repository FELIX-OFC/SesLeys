import Database from 'better-sqlite3';

export class SqliteStorage {
  constructor(dbPath) {
    this.db = new Database(dbPath);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS vault (
        key TEXT PRIMARY KEY,
        value TEXT NOT NULL
      )
    `);
  }

  async loadVault() {
    const row = this.db.prepare('SELECT value FROM vault WHERE key = ?').get('vault');
    return row ? JSON.parse(row.value) : null;
  }

  async saveVault(vault) {
    this.db.prepare('INSERT OR REPLACE INTO vault (key, value) VALUES (?, ?)')
      .run('vault', JSON.stringify(vault));
  }

  async destroyVault() {
    this.db.prepare('DELETE FROM vault WHERE key = ?').run('vault');
  }

  async get(key) {
    const row = this.db.prepare('SELECT value FROM vault WHERE key = ?').get(key);
    return row ? JSON.parse(row.value) : undefined;
  }

  async set(key, value) {
    this.db.prepare('INSERT OR REPLACE INTO vault (key, value) VALUES (?, ?)')
      .run(key, JSON.stringify(value));
  }

  async delete(key) {
    this.db.prepare('DELETE FROM vault WHERE key = ?').run(key);
  }

  close() {
    this.db.close();
  }
}
