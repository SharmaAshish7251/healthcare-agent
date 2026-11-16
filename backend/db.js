const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.resolve(__dirname, 'healthcare.db');
const db = new sqlite3.Database(dbPath);

db.serialize(() => {
    // Create appointments table
    db.run(`CREATE TABLE IF NOT EXISTS appointments (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        patient_name TEXT,
        appointment_date TEXT,
        appointment_time TEXT,
        reason TEXT,
        status TEXT DEFAULT 'scheduled'
    )`);

    // Create doctors table
    db.run(`CREATE TABLE IF NOT EXISTS doctors (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        name TEXT,
        specialty TEXT,
        experience TEXT
    )`);

    // Create settings table
    db.run(`CREATE TABLE IF NOT EXISTS settings (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key TEXT UNIQUE,
        value TEXT
    )`);

    // Seed default settings if not exists
    db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('model_provider', 'google_ai_studio')`);
    db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('local_model', 'qwen2.5:3b')`);
    db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('cloud_model', 'gpt-4o-mini')`);
    db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('openai_api_key', '${process.env.OPENAI_API_KEY || ''}')`);
    db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('omniroute_api_key', '')`);
    db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('omniroute_base_url', 'http://localhost:20128/v1')`);
    db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('omniroute_model', 'auto/best-chat')`);
        db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('google_ai_studio_api_key', '')`);
        db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('google_ai_studio_model', 'gemini-3.5-flash-lite')`);
    db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('widget_alignment', 'right')`);
    db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('widget_color', '#1e3a8a')`);
    db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('widget_offset_x', '30')`);
    db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('widget_offset_y', '30')`);
    db.run(`INSERT OR IGNORE INTO settings (key, value) VALUES ('show_main_chat', 'false')`);

});

module.exports = db;

