const sqlite3 = require('sqlite3').verbose();
const path = require('path');
const dbPath = path.join(__dirname, 'database.sqlite');

const db = new sqlite3.Database(dbPath, (err) => {
    if (err) {
        console.error('Error opening database:', err.message);
    } else {
        db.run('PRAGMA foreign_keys = ON');
        console.log('Connected to SQLite database.');
        createTables();
    }
});

function createTables() {
    db.serialize(() => {
        // Users Table
        db.run(`CREATE TABLE IF NOT EXISTS users (
            id TEXT PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT UNIQUE NOT NULL,
            password TEXT NOT NULL,
            first_name TEXT,
            last_name TEXT,
            phone TEXT,
            dob TEXT,
            country TEXT,
            avatar TEXT,
            nickname TEXT,
            tier_level TEXT DEFAULT 'Level 1',
            balance REAL DEFAULT 0.0,
            earnings REAL DEFAULT 0.0,
            invites_count INTEGER DEFAULT 0,
            is_admin INTEGER DEFAULT 0,
            referrer_id TEXT,
            referral_bonus_awarded INTEGER DEFAULT 0,
            win_streak INTEGER DEFAULT 0
        )`);

        // Payment Methods Table
        db.run(`CREATE TABLE IF NOT EXISTS payment_methods (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL,
            method_type TEXT NOT NULL,
            provider TEXT NOT NULL,
            account_number TEXT NOT NULL,
            account_name TEXT NOT NULL,
            expiry_date TEXT,
            cvv TEXT,
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
        )`);

        // Investments Table
        db.run(`CREATE TABLE IF NOT EXISTS investments (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL,
            plan_name TEXT NOT NULL,
            amount REAL NOT NULL,
            daily_return REAL NOT NULL,
            accrued_yield REAL DEFAULT 0,
            yield_days INTEGER DEFAULT 0,
            calls_completed INTEGER NOT NULL DEFAULT 0,
            last_yield_date TEXT,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
        )`);

        // Withdrawals Table
        db.run(`CREATE TABLE IF NOT EXISTS withdrawals (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL,
            amount REAL NOT NULL,
            wallet_address TEXT NOT NULL,
            payment_type TEXT NOT NULL DEFAULT 'crypto',
            recipient_name TEXT,
            recipient_phone TEXT,
            status TEXT DEFAULT 'pending',
            rejection_reason TEXT,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
        )`);

        // Deposits Table (Crypto confirmations)
        db.run(`CREATE TABLE IF NOT EXISTS deposits (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL,
            amount REAL NOT NULL,
            wallet_address TEXT NOT NULL,
            payment_type TEXT NOT NULL DEFAULT 'crypto',
            mobile_money_number TEXT,
            exchange_rate REAL,
            amount_ghs REAL,
            tx_hash TEXT,
            status TEXT DEFAULT 'pending',
            rejection_reason TEXT,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
        )`);

        // Notifications Table
        db.run(`CREATE TABLE IF NOT EXISTS notifications (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL,
            type TEXT NOT NULL,
            title TEXT NOT NULL,
            message TEXT NOT NULL,
            is_read INTEGER DEFAULT 0,
            date_created DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
        )`);

        // Support Messages Table
        db.run(`CREATE TABLE IF NOT EXISTS support_messages (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT,
            sender_name TEXT NOT NULL,
            sender_email TEXT NOT NULL,
            subject TEXT,
            category TEXT NOT NULL DEFAULT 'enquiry',
            message TEXT NOT NULL,
            reply TEXT,
            status TEXT NOT NULL DEFAULT 'new',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            replied_at DATETIME,
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
        )`);

        // Password reset tokens are stored as hashes and can only be used once.
        db.run(`CREATE TABLE IF NOT EXISTS password_reset_tokens (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL,
            token_hash TEXT NOT NULL UNIQUE,
            expires_at DATETIME NOT NULL,
            used_at DATETIME,
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
        )`);

        // Daily Stock Market Predictions ("Market Calls")
        db.run(`CREATE TABLE IF NOT EXISTS stock_predictions (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id TEXT NOT NULL,
            symbol TEXT NOT NULL,
            stock_name TEXT NOT NULL,
            direction TEXT NOT NULL CHECK(direction IN ('HIGH', 'LOW')),
            entry_price REAL NOT NULL,
            exit_price REAL,
            capital_base REAL NOT NULL DEFAULT 0,
            payout_rate REAL NOT NULL DEFAULT 0.005,
            profit REAL DEFAULT 0,
            is_practice INTEGER DEFAULT 0,
            status TEXT NOT NULL DEFAULT 'active',
            created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
            settles_at DATETIME NOT NULL,
            settled_at DATETIME,
            FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
        )`);
        
        console.log('Database tables verified/created successfully.');

        db.all("PRAGMA table_info(deposits)", (err, info) => {
            if (!err && info) {
                const needed = {
                    payment_type: "TEXT NOT NULL DEFAULT 'crypto'",
                    mobile_money_number: 'TEXT',
                    exchange_rate: 'REAL',
                    amount_ghs: 'REAL'
                };
                if (!info.some(col => col.name === 'rejection_reason')) {
                    db.run(`ALTER TABLE deposits ADD COLUMN rejection_reason TEXT`, (alterErr) => {
                        if (alterErr) {
                            console.error('Error adding deposit rejection reason:', alterErr.message);
                        }
                    });
                }
                if (!info.some(col => col.name === 'proof_filename')) {
                    db.run(`ALTER TABLE deposits ADD COLUMN proof_filename TEXT`);
                }
                if (!info.some(col => col.name === 'proof_original_name')) {
                    db.run(`ALTER TABLE deposits ADD COLUMN proof_original_name TEXT`);
                }
                if (!info.some(col => col.name === 'proof_mime_type')) {
                    db.run(`ALTER TABLE deposits ADD COLUMN proof_mime_type TEXT`);
                }
                if (!info.some(col => col.name === 'tx_hash')) {
                    db.run(`ALTER TABLE deposits ADD COLUMN tx_hash TEXT`, () => {
                        db.run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_tx_hash ON deposits(tx_hash) WHERE tx_hash IS NOT NULL`);
                    });
                } else {
                    db.run(`CREATE UNIQUE INDEX IF NOT EXISTS idx_deposits_tx_hash ON deposits(tx_hash) WHERE tx_hash IS NOT NULL`);
                }
                Object.entries(needed).forEach(([column, definition]) => {
                    if (!info.some(col => col.name === column)) {
                        db.run(`ALTER TABLE deposits ADD COLUMN ${column} ${definition}`);
                    }
                });
            }
        });

        db.all("PRAGMA table_info(users)", (err, info) => {
            if (!err && info) {
                if (!info.some(col => col.name === 'referral_bonus_awarded')) {
                    db.run(`ALTER TABLE users ADD COLUMN referral_bonus_awarded INTEGER DEFAULT 0`);
                }
                if (!info.some(col => col.name === 'win_streak')) {
                    db.run(`ALTER TABLE users ADD COLUMN win_streak INTEGER DEFAULT 0`);
                }
            }
        });

        db.all("PRAGMA table_info(investments)", (err, info) => {
            if (!err && info) {
                if (!info.some(col => col.name === 'accrued_yield')) {
                    db.run(`ALTER TABLE investments ADD COLUMN accrued_yield REAL DEFAULT 0`);
                }
                if (!info.some(col => col.name === 'yield_days')) {
                    db.run(`ALTER TABLE investments ADD COLUMN yield_days INTEGER DEFAULT 0`);
                }
                const backfillCompletedCalls = () => {
                    db.run(`UPDATE investments
                            SET calls_completed = (
                                SELECT COUNT(*)
                                FROM stock_predictions
                                WHERE stock_predictions.user_id = investments.user_id
                                  AND stock_predictions.is_practice = 0
                                  AND stock_predictions.status IN ('won', 'lost')
                                  AND stock_predictions.created_at >= investments.date_created
                            )`, backfillErr => {
                        if (backfillErr) {
                            console.error('Error backfilling completed plan calls:', backfillErr.message);
                        }
                    });
                };
                if (!info.some(col => col.name === 'calls_completed')) {
                    db.run(`ALTER TABLE investments ADD COLUMN calls_completed INTEGER NOT NULL DEFAULT 0`, alterErr => {
                        if (alterErr) {
                            console.error('Error adding completed plan calls:', alterErr.message);
                        } else {
                            backfillCompletedCalls();
                        }
                    });
                } else {
                    backfillCompletedCalls();
                }
                if (!info.some(col => col.name === 'last_yield_date')) {
                    db.run(`ALTER TABLE investments ADD COLUMN last_yield_date TEXT`);
                }
            }
        });

        db.all("PRAGMA table_info(withdrawals)", (err, info) => {
            if (!err && info) {
                const needed = {
                    payment_type: "TEXT NOT NULL DEFAULT 'crypto'",
                    recipient_name: 'TEXT',
                    recipient_phone: 'TEXT'
                };
                if (!info.some(col => col.name === 'wallet_address')) {
                    db.run(`ALTER TABLE withdrawals ADD COLUMN wallet_address TEXT NOT NULL DEFAULT ''`);
                }
                if (!info.some(col => col.name === 'rejection_reason')) {
                    db.run(`ALTER TABLE withdrawals ADD COLUMN rejection_reason TEXT`);
                }
                Object.entries(needed).forEach(([column, definition]) => {
                    if (!info.some(col => col.name === column)) {
                        db.run(`ALTER TABLE withdrawals ADD COLUMN ${column} ${definition}`);
                    }
                });
            }
        });

        db.all("PRAGMA table_info(support_messages)", (err, info) => {
            if (!err && info) {
                const needed = {
                    user_id: 'TEXT',
                    sender_name: 'TEXT',
                    sender_email: 'TEXT',
                    subject: 'TEXT',
                    category: 'TEXT',
                    message: 'TEXT',
                    reply: 'TEXT',
                    status: 'TEXT',
                    created_at: 'DATETIME',
                    updated_at: 'DATETIME',
                    replied_at: 'DATETIME'
                };

                Object.entries(needed).forEach(([column, type]) => {
                    if (!info.some(col => col.name === column)) {
                        db.run(`ALTER TABLE support_messages ADD COLUMN ${column} ${type}`);
                    }
                });
            }
        });

        // Migration and seeding check
        db.all("PRAGMA table_info(users)", (err, info) => {
            if (!err && info) {
                const hasIsAdmin = info.some(col => col.name === 'is_admin');
                if (!hasIsAdmin) {
                    db.run(`ALTER TABLE users ADD COLUMN is_admin INTEGER DEFAULT 0`, (err) => {
                        if (err) {
                            console.error("Error altering users table for is_admin:", err.message);
                        } else {
                            console.log("Added column is_admin to users table.");
                        }
                        seedAdmin();
                    });
                } else {
                    seedAdmin();
                }
            } else {
                seedAdmin();
            }
        });
    });
}

function seedAdmin() {
    const bcrypt = require('bcryptjs');
    const crypto = require('crypto');
    const bootstrapPassword = process.env.ADMIN_BOOTSTRAP_PASSWORD;

    if (!bootstrapPassword) {
        return;
    }

    db.get(`SELECT * FROM users WHERE email = ? OR name = ?`, ['admin', 'admin'], (err, row) => {
        if (!err && !row) {
            bcrypt.hash(bootstrapPassword, 10, (err, hashedPassword) => {
                if (!err) {
                    const adminId = crypto.randomBytes(4).toString('hex');
                    db.run(`INSERT INTO users (id, name, email, password, is_admin) VALUES (?, ?, ?, ?, 1)`,
                        [adminId, 'Admin', 'admin', hashedPassword], (err) => {
                            if (err) {
                                console.error('Failed to seed admin user:', err.message);
                            }
                        }
                    );
                }
            });
        }
    });
}

module.exports = db;
