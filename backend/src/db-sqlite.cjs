'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { DatabaseSync } = require('node:sqlite');

const DATA_DIR = path.join(__dirname, '..', 'data');
const DB_PATH = process.env.DB_PATH || path.join(DATA_DIR, 'uniassets.db');

if (!fs.existsSync(DATA_DIR)) {
  fs.mkdirSync(DATA_DIR, { recursive: true });
}

let dbInstance = null;

function getDb(customPath = null) {
  if (customPath) {
    const db = new DatabaseSync(customPath);
    db.exec('PRAGMA foreign_keys = ON;');
    initSchema(db);
    return db;
  }
  if (!dbInstance) {
    dbInstance = new DatabaseSync(DB_PATH);
    dbInstance.exec('PRAGMA foreign_keys = ON;');
    initSchema(dbInstance);
  }
  return dbInstance;
}

function initSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS Units (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      type TEXT NOT NULL,
      parent_id TEXT,
      FOREIGN KEY (parent_id) REFERENCES Units(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS Users (
      id TEXT PRIMARY KEY,
      full_name TEXT NOT NULL,
      email TEXT UNIQUE NOT NULL COLLATE NOCASE,
      password_hash TEXT NOT NULL,
      password TEXT,
      initial_password TEXT,
      status TEXT NOT NULL DEFAULT 'active',
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS Roles (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS Permissions (
      id TEXT PRIMARY KEY,
      code TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      description TEXT
    );

    CREATE TABLE IF NOT EXISTS RolePermissions (
      role_id TEXT NOT NULL,
      permission_id TEXT NOT NULL,
      PRIMARY KEY (role_id, permission_id),
      FOREIGN KEY (role_id) REFERENCES Roles(id) ON DELETE CASCADE,
      FOREIGN KEY (permission_id) REFERENCES Permissions(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS UserRoleAssignments (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      role_id TEXT NOT NULL,
      unit_id TEXT,
      scope_type TEXT NOT NULL DEFAULT 'all',
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE,
      FOREIGN KEY (role_id) REFERENCES Roles(id) ON DELETE CASCADE,
      FOREIGN KEY (unit_id) REFERENCES Units(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS Sessions (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL,
      token_hash TEXT UNIQUE NOT NULL,
      expires_at TEXT NOT NULL,
      revoked_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS AuditLogs (
      id TEXT PRIMARY KEY,
      user_id TEXT,
      action TEXT NOT NULL,
      target_type TEXT NOT NULL,
      target_id TEXT,
      details TEXT,
      ip_address TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (user_id) REFERENCES Users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS Rooms (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      building TEXT NOT NULL,
      type TEXT NOT NULL,
      capacity INTEGER NOT NULL DEFAULT 40,
      unit_id TEXT NOT NULL,
      FOREIGN KEY (unit_id) REFERENCES Units(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS Assets (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      category TEXT NOT NULL,
      room_id TEXT,
      unit_id TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'good',
      price REAL NOT NULL DEFAULT 0,
      bought TEXT,
      warranty TEXT,
      note TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (room_id) REFERENCES Rooms(id) ON DELETE SET NULL,
      FOREIGN KEY (unit_id) REFERENCES Units(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS AssetHistory (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL,
      action TEXT NOT NULL,
      performed_by TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (asset_id) REFERENCES Assets(id) ON DELETE CASCADE
    );

    CREATE TABLE IF NOT EXISTS Transfers (
      id TEXT PRIMARY KEY,
      asset_id TEXT NOT NULL,
      from_room TEXT,
      to_room TEXT NOT NULL,
      from_unit TEXT NOT NULL,
      to_unit TEXT NOT NULL,
      receiver TEXT NOT NULL,
      reason TEXT NOT NULL,
      status TEXT NOT NULL DEFAULT 'pending',
      creator_id TEXT,
      creator_role TEXT,
      creator_scope TEXT,
      confirmed_by TEXT,
      confirmed_by_id TEXT,
      confirmed_at TEXT,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (asset_id) REFERENCES Assets(id) ON DELETE RESTRICT,
      FOREIGN KEY (from_unit) REFERENCES Units(id) ON DELETE RESTRICT,
      FOREIGN KEY (to_unit) REFERENCES Units(id) ON DELETE RESTRICT,
      FOREIGN KEY (creator_id) REFERENCES Users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS Tickets (
      id TEXT PRIMARY KEY,
      asset_id TEXT,
      room_id TEXT NOT NULL,
      unit_id TEXT NOT NULL,
      description TEXT NOT NULL,
      sender_name TEXT NOT NULL,
      sender_id TEXT,
      owner_role TEXT NOT NULL,
      creator_scope TEXT,
      status TEXT NOT NULL DEFAULT 'new',
      tech_name TEXT,
      tech_id TEXT,
      cost REAL NOT NULL DEFAULT 0,
      result TEXT,
      date TEXT NOT NULL,
      created_at TEXT NOT NULL,
      updated_at TEXT NOT NULL,
      FOREIGN KEY (asset_id) REFERENCES Assets(id) ON DELETE SET NULL,
      FOREIGN KEY (room_id) REFERENCES Rooms(id) ON DELETE RESTRICT,
      FOREIGN KEY (unit_id) REFERENCES Units(id) ON DELETE RESTRICT,
      FOREIGN KEY (sender_id) REFERENCES Users(id) ON DELETE SET NULL,
      FOREIGN KEY (tech_id) REFERENCES Users(id) ON DELETE SET NULL
    );

    CREATE TABLE IF NOT EXISTS Inventories (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      room_id TEXT NOT NULL,
      unit_id TEXT NOT NULL,
      scope_unit TEXT NOT NULL,
      checker TEXT NOT NULL,
      done INTEGER NOT NULL DEFAULT 0,
      extras TEXT,
      confirmed_by TEXT,
      confirmed_by_id TEXT,
      confirmed_at TEXT,
      created_at TEXT NOT NULL,
      FOREIGN KEY (room_id) REFERENCES Rooms(id) ON DELETE RESTRICT,
      FOREIGN KEY (unit_id) REFERENCES Units(id) ON DELETE RESTRICT,
      FOREIGN KEY (scope_unit) REFERENCES Units(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS InventoryItems (
      id TEXT PRIMARY KEY,
      inventory_id TEXT NOT NULL,
      asset_id TEXT NOT NULL,
      name TEXT NOT NULL,
      unit_id TEXT NOT NULL,
      expected_status TEXT NOT NULL,
      result TEXT NOT NULL DEFAULT '',
      actual_status TEXT NOT NULL DEFAULT '',
      observed_room TEXT NOT NULL DEFAULT '',
      note TEXT NOT NULL DEFAULT '',
      evidence TEXT NOT NULL DEFAULT '',
      FOREIGN KEY (inventory_id) REFERENCES Inventories(id) ON DELETE CASCADE,
      FOREIGN KEY (asset_id) REFERENCES Assets(id) ON DELETE RESTRICT
    );

    CREATE TABLE IF NOT EXISTS InventoryAudits (
      id TEXT PRIMARY KEY,
      inventory_id TEXT NOT NULL,
      performed_by TEXT NOT NULL,
      scope_unit TEXT NOT NULL,
      summary TEXT NOT NULL,
      items_json TEXT NOT NULL,
      extras TEXT NOT NULL DEFAULT '',
      created_at TEXT NOT NULL,
      FOREIGN KEY (inventory_id) REFERENCES Inventories(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_users_email ON Users(email);
    CREATE INDEX IF NOT EXISTS idx_sessions_token ON Sessions(token_hash);
    CREATE INDEX IF NOT EXISTS idx_role_perms ON RolePermissions(role_id, permission_id);
    CREATE INDEX IF NOT EXISTS idx_user_assignments ON UserRoleAssignments(user_id);
    CREATE INDEX IF NOT EXISTS idx_assets_unit ON Assets(unit_id);
    CREATE INDEX IF NOT EXISTS idx_assets_room ON Assets(room_id);
    CREATE INDEX IF NOT EXISTS idx_transfers_asset ON Transfers(asset_id);
    CREATE INDEX IF NOT EXISTS idx_tickets_asset ON Tickets(asset_id);
    CREATE INDEX IF NOT EXISTS idx_inventory_items ON InventoryItems(inventory_id);
  `);

  try {
    db.exec('ALTER TABLE Users ADD COLUMN password TEXT;');
  } catch {}
  try {
    db.exec('ALTER TABLE Users ADD COLUMN initial_password TEXT;');
  } catch {}
}

module.exports = {
  getDb,
  initSchema,
  DATA_DIR,
  DB_PATH
};
