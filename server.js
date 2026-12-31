require('dotenv').config();
const express = require('express');
const session = require('express-session');
const bcrypt = require('bcryptjs');
const path = require('path');
const crypto = require('crypto');
const fs = require('fs');
const multer = require('multer');
const db = require('./database');
const market = require('./market');
const { verifyUsdtTrc20Deposit, isValidTronTxHash, COMPANY_TRC20_WALLET } = require('./trongrid');
const { sendNotificationEmail, sendPasswordResetEmail } = require('./mailer');

const app = express();
const PORT = process.env.PORT || 3000;
const sessionSecret = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');
const FIRST_WITHDRAWAL_EARNINGS = 15;
const MINIMUM_DEPOSIT = 20;
const MAX_PROOF_SIZE = 5 * 1024 * 1024;
const PASSWORD_RESET_TTL_MS = 60 * 60 * 1000;
const SESSION_IDLE_TIMEOUT_MS = 2 * 60 * 60 * 1000;
const MAX_PLAN_CALLS = 50;
const FX_CACHE_TTL_MS = 10 * 60 * 1000;
const FX_PROVIDER_URL = process.env.FX_PROVIDER_URL || 'https://open.er-api.com/v6/latest/USD';
let usdGhsRateCache = { rate: null, fetchedAt: 0 };
const MOBILE_MONEY_AGENT_NAME = 'Ms. Gladys Fianko';
const MOBILE_MONEY_AGENT_NUMBER = '0207573548';

function normalizeGhanaPhone(value) {
    const digits = String(value || '').replace(/[\s-]/g, '');
    if (/^\+233\d{9}$/.test(digits)) return `0${digits.slice(4)}`;
    if (/^233\d{9}$/.test(digits)) return `0${digits.slice(3)}`;
    return /^0\d{9}$/.test(digits) ? digits : '';
}

function isGhanaUser(user) {
    return user && String(user.country || '').toUpperCase() === 'GH';
}
const proofUploadDir = path.join(__dirname, '..', 'side-hustle-trader-private', 'deposit-proofs');

fs.mkdirSync(proofUploadDir, { recursive: true });

// Trust the HTTPS reverse proxy used by the production host.
app.set('trust proxy', 1);

if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
    throw new Error('SESSION_SECRET must be configured in production.');
}

app.disable('x-powered-by');

const investmentPlans = {
    Regular: { amount: 20, rate: 0.05 },
    Silver: { amount: 35, rate: 0.05 },
    Bronze: { amount: 50, rate: 0.05 },
    Gold: { amount: 80, rate: 0.05 },
    Diamond: { amount: 100, rate: 0.05 },
    VIP: { amount: 180, rate: 0.05 },
    VVIP: { amount: 250, rate: 0.05 }
};
const PREDICTION_BONUS_RATE = 0.005;

// Middleware
app.use(express.json());
app.use(express.urlencoded({ extended: true }));
const depositProofUpload = multer({
    storage: multer.memoryStorage(),
    limits: { fileSize: MAX_PROOF_SIZE, files: 1 },
    fileFilter: (req, file, callback) => {
        const acceptedTypes = ['image/jpeg', 'image/png', 'image/webp'];
        callback(null, acceptedTypes.includes(file.mimetype));
    }
});
app.use(session({
    secret: sessionSecret,
    resave: false,
    saveUninitialized: false,
    rolling: false,
    cookie: {
        maxAge: SESSION_IDLE_TIMEOUT_MS,
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production'
    }
}));
app.use((req, res, next) => {
    if (!req.session.userId) {
        return next();
    }

    const now = Date.now();
    const lastActivityAt = req.session.lastActivityAt;
    if (typeof lastActivityAt === 'number' && now - lastActivityAt >= SESSION_IDLE_TIMEOUT_MS) {
        return req.session.destroy(err => {
            if (err) {
                return next(err);
            }

            res.clearCookie('connect.sid', {
                path: '/',
                sameSite: 'lax',
                secure: process.env.NODE_ENV === 'production'
            });
            req.session = null;
            if (req.path.startsWith('/api/')) {
                return res.status(401).json({ error: 'Session expired. Please sign in again.' });
            }
            next();
        });
    }

    const isBackgroundPoll = req.method === 'GET' && (
        req.path === '/api/notifications' ||
        req.path === '/api/market/quotes' ||
        req.path.startsWith('/api/market/candles/') ||
        req.path === '/api/predictions'
    );
    if (!isBackgroundPoll || typeof lastActivityAt !== 'number') {
        req.session.lastActivityAt = now;
    }

    next();
});

// Browser sessions must not be usable by cross-site state-changing requests.
app.use((req, res, next) => {
    const stateChangingMethod = ['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method);
    if (!stateChangingMethod || !req.path.startsWith('/api/')) {
        return next();
    }

    const origin = req.get('origin');
    const referer = req.get('referer');
    const source = origin || referer;
    if (!source) {
        return res.status(403).json({ error: 'A same-origin request is required.' });
    }

    try {
        const sourceUrl = new URL(source);
        if (sourceUrl.origin !== `${req.protocol}://${req.get('host')}`) {
            return res.status(403).json({ error: 'Cross-origin request blocked.' });
        }
    } catch (error) {
        return res.status(403).json({ error: 'Invalid request origin.' });
    }

    next();
});

function establishSession(req, userId, callback) {
    req.session.regenerate(err => {
        if (err) return callback(err);
        req.session.userId = userId;
        req.session.lastActivityAt = Date.now();
        callback(null);
    });
}

// Redirect legacy page URLs before applying access checks.
const legacyPageNames = new Set([
    'index.html', 'about.html', 'service.html', 'login.html', 'reset-password.html',
    'legal-documents.html', 'home.html', 'profile.html', 'settings.html',
    'invest.html', 'invite.html', 'admin.html', '404.html'
]);
app.use((req, res, next) => {
    const pageName = req.path.slice(1).toLowerCase();
    if (pageName === 'index') {
        return res.redirect(301, `/${req.url.slice(req.path.length)}`);
    }
    if (!legacyPageNames.has(pageName)) {
        return next();
    }

    const extensionlessPath = pageName === 'index.html' ? '' : `/${pageName.slice(0, -5)}`;
    return res.redirect(301, `${extensionlessPath || '/'}${req.url.slice(req.path.length)}`);
});

// Route guard middleware for secure static pages
const securePages = ['/home', '/profile', '/settings', '/invest', '/invite', '/admin'];
app.use((req, res, next) => {
    const routePath = req.path.toLowerCase();
    const isSecurePath = securePages.includes(routePath);
    
    if (isSecurePath && !req.session.userId) {
        return res.redirect('/login');
    }

    if (routePath === '/settings') {
        return res.sendFile(path.join(__dirname, 'profile.html'));
    }
    
    if (routePath === '/login' && req.session.userId) {
        return res.redirect('/home');
    }

    if (routePath === '/admin' && req.session.userId) {
        db.get(`SELECT is_admin FROM users WHERE id = ?`, [req.session.userId], (err, user) => {
            if (err || !user || !user.is_admin) {
                return res.redirect('/home');
            }
            next();
        });
        return;
    }
    
    next();
});

// Never expose the database, backend source, or development files through the public site.
app.use((req, res, next) => {
    const requestPath = decodeURIComponent(req.path).replace(/^\/+/, '');
    const blockedPath = /^(?:database(?:\.sqlite(?:\.bak)?|\.js)|server\.js|package(?:\.json|-lock\.json)|scratch(?:\/|$)|scss(?:\/|$)|sx(?:\/|$)|\.git(?:\/|$))/i.test(requestPath);

    if (blockedPath) {
        return res.status(404).end();
    }

    next();
});

// Serve page files without requiring their .html extension in the URL.
app.use(express.static(path.join(__dirname), { extensions: ['html'] }));

// API Routes

// Registration Endpoint
app.post('/api/auth/register', (req, res) => {
    const { name, email, password } = req.body;
    
    if (!name || !email || !password) {
        return res.status(400).json({ error: 'Name, email, and password are required.' });
    }
    
    bcrypt.hash(password, 10, (err, hashedPassword) => {
        if (err) {
            return res.status(500).json({ error: 'Encryption error.' });
        }
        
        const rawReferrerId = req.body.referrerId;
        const referrerId = typeof rawReferrerId === 'string' && rawReferrerId.trim() ? rawReferrerId.trim() : null;
        
        const registerUser = validReferrerId => {
            const crypto = require('crypto');
            const userId = crypto.randomBytes(4).toString('hex');
            const sql = `INSERT INTO users (id, name, email, password, balance, referrer_id) VALUES (?, ?, ?, ?, 0, ?)`;
            db.run(sql, [userId, name, email, hashedPassword, validReferrerId], function(err) {
            if (err) {
                if (err.message.includes('UNIQUE')) {
                    return res.status(400).json({ error: 'Email already exists.' });
                }
                return res.status(500).json({ error: 'Registration failed.' });
            }
            
            establishSession(req, userId, sessionErr => {
                if (sessionErr) {
                    return res.status(500).json({ error: 'Registration succeeded, but sign-in failed.' });
                }

                // If they referred themselves, set referrer_id to null
                if (validReferrerId && validReferrerId === userId) {
                    db.run(`UPDATE users SET referrer_id = NULL WHERE id = ?`, [userId]);
                }

                const welcomeTitle = 'Welcome to Side Hustle Trader';
                const welcomeMessage = 'Your account is ready! Explore live global stock charts, activate a trading tier, and place your first 24-hour Market Call.';
                createNotification(userId, 'welcome', welcomeTitle, welcomeMessage, notificationErr => {
                    if (notificationErr) {
                        console.error(`Failed to create welcome notification for user ${userId}:`, notificationErr.message);
                    }
                });

                res.json({ success: true, message: 'Registration successful!' });
            });
            });
        };

        if (!referrerId) {
            registerUser(null);
            return;
        }

        db.get(`SELECT id FROM users WHERE id = ?`, [referrerId], (lookupErr, referrer) => {
            if (lookupErr) {
                return res.status(500).json({ error: 'Registration failed.' });
            }
            registerUser(referrer ? referrer.id : null);
        });
    });
});

// Request a password reset without revealing whether an account exists.
app.post('/api/auth/forgot-password', (req, res) => {
    const email = typeof req.body.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const genericResponse = () => res.json({ success: true, message: 'If an account matches that email, a password reset link has been sent.' });

    if (!email) {
        return genericResponse();
    }

    db.get(`SELECT id, name, email FROM users WHERE lower(email) = ?`, [email], async (lookupErr, user) => {
        if (lookupErr || !user) {
            return genericResponse();
        }

        const token = crypto.randomBytes(32).toString('hex');
        const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
        const expiresAt = new Date(Date.now() + PASSWORD_RESET_TTL_MS).toISOString();

        db.serialize(() => {
            db.run(`UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE user_id = ? AND used_at IS NULL`, [user.id]);
            db.run(`INSERT INTO password_reset_tokens (user_id, token_hash, expires_at) VALUES (?, ?, ?)`, [user.id, tokenHash, expiresAt], async insertErr => {
                if (insertErr) {
                    console.error('Failed to create password reset token:', insertErr.message);
                    return genericResponse();
                }

                const resetUrl = `${req.protocol}://${req.get('host')}/reset-password?token=${encodeURIComponent(token)}`;
                try {
                    await sendPasswordResetEmail({ to: user.email, name: user.name, resetUrl });
                } catch (mailErr) {
                    console.error('Failed to send password reset email:', mailErr.message);
                }
                genericResponse();
            });
        });
    });
});

// Complete a password reset with a valid, single-use token.
app.post('/api/auth/reset-password', (req, res) => {
    const token = typeof req.body.token === 'string' ? req.body.token.trim() : '';
    const newPassword = typeof req.body.new_password === 'string' ? req.body.new_password : '';
    if (!token || newPassword.length < 8) {
        return res.status(400).json({ error: 'A valid reset token and a password of at least 8 characters are required.' });
    }

    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    db.get(`SELECT id, user_id FROM password_reset_tokens
            WHERE token_hash = ? AND used_at IS NULL AND expires_at > CURRENT_TIMESTAMP`, [tokenHash], (lookupErr, resetToken) => {
        if (lookupErr || !resetToken) {
            return res.status(400).json({ error: 'This password reset link is invalid or has expired.' });
        }

        bcrypt.hash(newPassword, 10, (hashErr, hashedPassword) => {
            if (hashErr) {
                return res.status(500).json({ error: 'Encryption error.' });
            }

            db.serialize(() => {
                db.run('BEGIN IMMEDIATE TRANSACTION', beginErr => {
                    if (beginErr) return res.status(500).json({ error: 'Failed to reset password.' });
                    db.run(`UPDATE password_reset_tokens SET used_at = CURRENT_TIMESTAMP WHERE id = ? AND used_at IS NULL`, [resetToken.id], function(consumeErr) {
                        if (consumeErr || this.changes !== 1) {
                            return db.run('ROLLBACK', () => res.status(400).json({ error: 'This password reset link is invalid or has expired.' }));
                        }
                        db.run(`UPDATE users SET password = ? WHERE id = ?`, [hashedPassword, resetToken.user_id], function(updateErr) {
                            if (updateErr || this.changes !== 1) {
                                return db.run('ROLLBACK', () => res.status(500).json({ error: 'Failed to reset password.' }));
                            }
                            db.run('COMMIT', commitErr => {
                                if (commitErr) return db.run('ROLLBACK', () => res.status(500).json({ error: 'Failed to reset password.' }));
                                res.json({ success: true, message: 'Password reset successfully. You can now sign in.' });
                            });
                        });
                    });
                });
            });
        });
    });
});

// Login Endpoint
app.post('/api/auth/login', (req, res) => {
    const { email, password } = req.body;
    
    if (!email || !password) {
        return res.status(400).json({ error: 'Email and password are required.' });
    }
    
    const sql = `SELECT * FROM users WHERE email = ? OR name = ?`;
    db.get(sql, [email, email], (err, user) => {
        if (err) {
            return res.status(500).json({ error: 'Server error during sign in.' });
        }
        if (!user) {
            return res.status(400).json({ error: 'Invalid email or password.' });
        }
        
        bcrypt.compare(password, user.password, (err, matches) => {
            if (err || !matches) {
                return res.status(400).json({ error: 'Invalid email or password.' });
            }
            
            establishSession(req, user.id, sessionErr => {
                if (sessionErr) {
                    return res.status(500).json({ error: 'Sign in failed.' });
                }

                // Return admin flag so the frontend can redirect admins to the admin dashboard
                res.json({ success: true, message: 'Logged in successfully!', is_admin: !!user.is_admin });
            });
        });
    });
});

// Logout Endpoint
app.post('/api/auth/logout', (req, res) => {
    req.session.destroy(err => {
        if (err) {
            return res.status(500).json({ error: 'Logout failed.' });
        }
        res.clearCookie('connect.sid');
        res.json({ success: true });
    });
});

// User Session Check and Profile Info
app.get('/api/auth/me', async (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }

    try {
        await settleMaturedPredictions(req.session.userId);
    } catch (e) {
        console.error('Auto-settle error on /api/auth/me:', e.message);
    }
    
    const userSql = `SELECT id, name, email, first_name, last_name, phone, dob, country, avatar, nickname, tier_level, balance, earnings, invites_count, is_admin, COALESCE(win_streak, 0) AS win_streak FROM users WHERE id = ?`;
    
    db.get(userSql, [req.session.userId], (err, user) => {
        if (err || !user) {
            return res.status(404).json({ error: 'User not found.' });
        }
        
        // Retrieve payment methods
        db.all(`SELECT * FROM payment_methods WHERE user_id = ?`, [user.id], (err, methods) => {
            user.payment_methods = methods || [];
            
            // Retrieve investments
            db.all(`SELECT * FROM investments WHERE user_id = ? ORDER BY date_created DESC`, [user.id], (err, investments) => {
                user.investments = (investments || []).map(investment => ({
                    ...investment,
                    is_expired: Number(investment.calls_completed || 0) >= MAX_PLAN_CALLS
                }));
                
                // Retrieve withdrawals
                db.all(`SELECT * FROM withdrawals WHERE user_id = ? ORDER BY date_created DESC`, [user.id], (err, withdrawals) => {
                    user.withdrawals = withdrawals || [];
                    db.all(`SELECT * FROM deposits WHERE user_id = ? ORDER BY date_created DESC`, [user.id], (err, deposits) => {
                        user.deposits = deposits || [];
                        res.json({ success: true, user });
                    });
                });
            });
        });

    });
});

// Return a cached USD/GHS rate for mobile-money deposit guidance.
app.get('/api/fx/usd-ghs', async (req, res) => {
    const now = Date.now();
    if (usdGhsRateCache.rate && now - usdGhsRateCache.fetchedAt < FX_CACHE_TTL_MS) {
        return res.json({ success: true, rate: usdGhsRateCache.rate, fetched_at: usdGhsRateCache.fetchedAt });
    }

    try {
        const response = await fetch(FX_PROVIDER_URL, { signal: AbortSignal.timeout(5000) });
        if (!response.ok) throw new Error(`FX provider returned ${response.status}`);
        const data = await response.json();
        const rate = Number(data?.rates?.GHS);
        if (!Number.isFinite(rate) || rate <= 0) throw new Error('FX provider returned an invalid GHS rate');
        usdGhsRateCache = { rate, fetchedAt: now };
        res.json({ success: true, rate, fetched_at: now });
    } catch (err) {
        console.error('USD/GHS rate lookup failed:', err.message);
        if (usdGhsRateCache.rate) {
            return res.json({ success: true, rate: usdGhsRateCache.rate, fetched_at: usdGhsRateCache.fetchedAt, stale: true });
        }
        res.status(503).json({ error: 'The live USD/GHS exchange rate is temporarily unavailable.' });
    }
});

// User notifications
app.get('/api/notifications', (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }

    db.all(`SELECT id, type, title, message, is_read, date_created
            FROM notifications WHERE user_id = ? ORDER BY date_created DESC LIMIT 50`,
        [req.session.userId], (err, notifications) => {
            if (err) {
                return res.status(500).json({ error: 'Failed to retrieve notifications.' });
            }
            res.json({
                success: true,
                notifications,
                unread_count: notifications.filter(notification => !notification.is_read).length
            });
        }
    );
});

app.post('/api/notifications/read-all', (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }

    db.run(`UPDATE notifications SET is_read = 1 WHERE user_id = ? AND is_read = 0`,
        [req.session.userId], function(err) {
            if (err) {
                return res.status(500).json({ error: 'Failed to update notifications.' });
            }
            res.json({ success: true, updated: this.changes });
        }
    );
});

app.post('/api/notifications/:id/read', (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }

    db.run(`UPDATE notifications SET is_read = 1 WHERE id = ? AND user_id = ?`,
        [req.params.id, req.session.userId], function(err) {
            if (err) {
                return res.status(500).json({ error: 'Failed to update notification.' });
            }
            res.json({ success: true });
        }
    );
});

function createNotification(userId, type, title, message, callback) {
    db.run(`INSERT INTO notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)`,
        [userId, type, title, message], function(err) {
            if (err) {
                return callback(err);
            }

            db.get(`SELECT name, email FROM users WHERE id = ?`, [userId], (userErr, user) => {
                if (!userErr && user && user.email) {
                    sendNotificationEmail({
                        to: user.email,
                        name: user.name,
                        title,
                        message
                    }).catch(emailErr => {
                        console.error(`Failed to send notification email to user ${userId}:`, emailErr.message);
                    });
                }
            });

            callback(null);
        });
}

// Admin Middleware
const isAdmin = (req, res, next) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }
    db.get(`SELECT is_admin FROM users WHERE id = ?`, [req.session.userId], (err, user) => {
        if (err || !user || !user.is_admin) {
            return res.status(403).json({ error: 'Forbidden. Admin access required.' });
        }
        next();
    });
};

// Support message submission
app.post('/api/support/messages', (req, res) => {
    const { name, email, subject, category, message } = req.body;
    const senderName = typeof name === 'string' ? name.trim() : '';
    const senderEmail = typeof email === 'string' ? email.trim() : '';
    const messageBody = typeof message === 'string' ? message.trim() : '';
    const ticketSubject = typeof subject === 'string' ? subject.trim() : 'General enquiry';
    const ticketCategory = ['enquiry', 'complaint', 'technical', 'payment', 'general'].includes(category) ? category : 'enquiry';

    if (!senderName || !senderEmail || !messageBody) {
        return res.status(400).json({ error: 'Name, email, and a message are required.' });
    }

    const userId = req.session && req.session.userId ? req.session.userId : null;

    db.run(`INSERT INTO support_messages (user_id, sender_name, sender_email, subject, category, message, status)
            VALUES (?, ?, ?, ?, ?, ?, 'new')`,
        [userId, senderName, senderEmail, ticketSubject, ticketCategory, messageBody],
        function(err) {
            if (err) {
                return res.status(500).json({ error: 'Failed to send support message.' });
            }

            res.json({ success: true, message: 'Your message has been sent successfully.' });
        }
    );
});

// Admin support messages
app.get('/api/admin/support', isAdmin, (req, res) => {
    const sql = `
        SELECT support_messages.*, users.name as user_name, users.email as user_email
        FROM support_messages
        LEFT JOIN users ON support_messages.user_id = users.id
        ORDER BY support_messages.created_at DESC
    `;

    db.all(sql, (err, messages) => {
        if (err) {
            return res.status(500).json({ error: 'Failed to retrieve support messages.' });
        }
        res.json({ success: true, messages: messages || [] });
    });
});

app.delete('/api/admin/support', isAdmin, (req, res) => {
    db.run(`DELETE FROM support_messages`, function(err) {
        if (err) {
            return res.status(500).json({ error: 'Failed to clear support messages.' });
        }
        res.json({ success: true, deleted: this.changes, message: 'Support messages cleared successfully.' });
    });
});

app.post('/api/admin/support/:id/reply', isAdmin, (req, res) => {
    const supportId = Number(req.params.id);
    const reply = typeof req.body.reply === 'string' ? req.body.reply.trim() : '';

    if (!supportId || !reply) {
        return res.status(400).json({ error: 'A reply message is required.' });
    }

    db.get(`SELECT * FROM support_messages WHERE id = ?`, [supportId], (err, message) => {
        if (err || !message) {
            return res.status(404).json({ error: 'Support message not found.' });
        }

        db.run(`UPDATE support_messages
                SET reply = ?, status = 'replied', updated_at = CURRENT_TIMESTAMP, replied_at = CURRENT_TIMESTAMP
                WHERE id = ?`, [reply, supportId], function(updateErr) {
            if (updateErr) {
                return res.status(500).json({ error: 'Failed to send admin reply.' });
            }

            if (message.user_id) {
                createNotification(
                    message.user_id,
                    'support_reply',
                    'Support update',
                    `An admin replied to your ${message.category || 'support'} message: ${reply}`,
                    () => {}
                );
            }

            res.json({ success: true, message: 'Reply sent successfully.' });
        });
    });
});

// Send an inbox notification to one user or all non-admin users.
app.post('/api/admin/notifications', isAdmin, (req, res) => {
    const recipient = typeof req.body.recipient === 'string' ? req.body.recipient.trim() : '';
    const title = typeof req.body.title === 'string' ? req.body.title.trim() : '';
    const message = typeof req.body.message === 'string' ? req.body.message.trim() : '';

    if (!['all', 'user'].includes(recipient) || !title || !message) {
        return res.status(400).json({ error: 'Choose a recipient and provide a title and message.' });
    }
    if (title.length > 120 || message.length > 5000) {
        return res.status(400).json({ error: 'The title must be 120 characters or fewer and the message 5,000 characters or fewer.' });
    }

    const sendToUsers = users => {
        if (!users.length) {
            return res.status(404).json({ error: 'No matching users were found.' });
        }

        let remaining = users.length;
        let failed = 0;
        users.forEach(user => {
            createNotification(user.id, 'admin_message', title, message, notificationErr => {
                if (notificationErr) failed += 1;
                remaining -= 1;
                if (remaining !== 0) return;

                if (failed === users.length) {
                    return res.status(500).json({ error: 'Failed to create the notifications.' });
                }
                res.json({
                    success: true,
                    sent: users.length - failed,
                    failed,
                    message: `Message sent to ${users.length - failed} user${users.length - failed === 1 ? '' : 's'}.`
                });
            });
        });
    };

    if (recipient === 'all') {
        return db.all(`SELECT id FROM users WHERE is_admin = 0`, (err, users) => {
            if (err) return res.status(500).json({ error: 'Failed to retrieve recipients.' });
            sendToUsers(users || []);
        });
    }

    const userId = typeof req.body.user_id === 'string' ? req.body.user_id.trim() : '';
    if (!userId) {
        return res.status(400).json({ error: 'Select a user to receive the message.' });
    }
    db.get(`SELECT id FROM users WHERE id = ?`, [userId], (err, user) => {
        if (err) return res.status(500).json({ error: 'Failed to retrieve the recipient.' });
        if (!user) return res.status(404).json({ error: 'User not found.' });
        sendToUsers([user]);
    });
});

// Update Profile
app.post('/api/profile/update', (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }
    
    const { first_name, last_name, phone, dob, country, nickname } = req.body;
    
    const sql = `UPDATE users SET 
        first_name = COALESCE(?, first_name),
        last_name = COALESCE(?, last_name),
        phone = COALESCE(?, phone),
        dob = COALESCE(?, dob),
        country = COALESCE(?, country),
        nickname = COALESCE(?, nickname)
        WHERE id = ?`;
        
    db.run(sql, [first_name, last_name, phone, dob, country, nickname, req.session.userId], function(err) {
        if (err) {
            return res.status(500).json({ error: 'Failed to update profile.' });
        }
        res.json({ success: true, message: 'Profile updated successfully!' });
    });
});

// Save Payment Option
app.post('/api/payment/save', (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }
    
    const { method_type, provider, account_number, account_name, expiry_date, cvv } = req.body;
    if (!method_type || !provider || !account_number || !account_name) {
        return res.status(400).json({ error: 'All primary payment method fields are required.' });
    }

    db.get(`SELECT country FROM users WHERE id = ?`, [req.session.userId], (userErr, user) => {
        if (userErr || !user) return res.status(500).json({ error: 'Failed to retrieve user.' });
        if (!['crypto', 'mobile_money'].includes(method_type)) {
            return res.status(400).json({ error: 'Unsupported payment method.' });
        }
        if (method_type === 'crypto' && String(account_number).trim().length < 20) {
            return res.status(400).json({ error: 'Please enter a valid crypto wallet address.' });
        }
        if (method_type === 'mobile_money') {
            if (!isGhanaUser(user)) return res.status(403).json({ error: 'Mobile money is available to Ghana users only.' });
            if (!normalizeGhanaPhone(account_number)) return res.status(400).json({ error: 'Enter a valid Ghana mobile-money number.' });
        }

        const sql = `INSERT INTO payment_methods (user_id, method_type, provider, account_number, account_name, expiry_date, cvv) VALUES (?, ?, ?, ?, ?, ?, ?)`;
        db.run(sql, [req.session.userId, method_type, provider, method_type === 'mobile_money' ? normalizeGhanaPhone(account_number) : String(account_number).trim(), String(account_name).trim(), expiry_date || null, cvv || null], function(err) {
            if (err) return res.status(500).json({ error: 'Failed to save payment option.' });
            res.json({ success: true, id: this.lastID, message: 'Payment option saved successfully!' });
        });
    });
});

// Delete Payment Option
app.post('/api/payment/delete/:id', (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }
    
    const sql = `DELETE FROM payment_methods WHERE id = ? AND user_id = ?`;
    db.run(sql, [req.params.id, req.session.userId], function(err) {
        if (err) {
            return res.status(500).json({ error: 'Failed to delete payment option.' });
        }
        res.json({ success: true, message: 'Payment option deleted.' });
    });
});

// Make an Investment
app.post('/api/invest', (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }
    
    const { plan_name, amount } = req.body;
    const plan = investmentPlans[plan_name];
    const planAmount = plan && plan.amount;
    const requestedAmount = amount === undefined ? planAmount : parseFloat(amount);
    
    if (!planAmount || requestedAmount !== planAmount) {
        return res.status(400).json({ error: 'Invalid investment details.' });
    }
    
    // Each investment earns 5% daily for 50 days, then expires.
    const dailyReturn = parseFloat((planAmount * plan.rate).toFixed(2));

    db.serialize(() => {
        db.run('BEGIN IMMEDIATE TRANSACTION', beginErr => {
            if (beginErr) {
                return res.status(500).json({ error: 'Investment could not be started.' });
            }

            db.run(`UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?`,
                [planAmount, req.session.userId, planAmount], function(balanceErr) {
                    if (balanceErr || this.changes !== 1) {
                        return db.run('ROLLBACK', () => res.status(400).json({ error: 'Insufficient balance to invest in this plan.' }));
                    }

                    db.run(`INSERT INTO investments (user_id, plan_name, amount, daily_return, accrued_yield, yield_days) VALUES (?, ?, ?, ?, 0, 0)`,
                        [req.session.userId, plan_name, planAmount, dailyReturn], function(insertErr) {
                            if (insertErr) {
                                return db.run('ROLLBACK', () => res.status(500).json({ error: 'Investment could not be created.' }));
                            }

                            db.run('COMMIT', commitErr => {
                                if (commitErr) {
                                    return db.run('ROLLBACK', () => res.status(500).json({ error: 'Investment could not be completed.' }));
                                }
                                createNotification(
                                    req.session.userId,
                                    'investment_created',
                                    `Trading Tier Activated: ${plan_name}`,
                                    `You allocated $${planAmount.toFixed(2)} to the ${plan_name} tier. Place a real 24h market call each day to qualify for the 5% daily return; correct calls earn an additional 0.5% bonus, while incorrect calls still qualify for the daily return.`,
                                    () => {}
                                );
                                res.json({ success: true, message: `Successfully invested $${planAmount} in ${plan_name} plan!` });
                            });
                        });
                });
        });
    });
});

// Request a crypto or Ghana mobile-money withdrawal for administrator approval.
app.post('/api/withdraw', (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }
    
    const { amount, payment_type = 'crypto', wallet_address, recipient_name, recipient_phone } = req.body;
    const withdrawAmount = parseFloat(amount);
    const walletAddress = typeof wallet_address === 'string' ? wallet_address.trim() : '';

    if (isNaN(withdrawAmount) || withdrawAmount <= 0 || !['crypto', 'mobile_money'].includes(payment_type)) {
        return res.status(400).json({ error: 'Enter a valid withdrawal amount and payment option.' });
    }

    db.serialize(() => {
        db.run('BEGIN IMMEDIATE TRANSACTION', beginErr => {
            if (beginErr) {
                return res.status(500).json({ error: 'Failed to start withdrawal request.' });
            }

            db.get(`SELECT balance, earnings, country FROM users WHERE id = ?`, [req.session.userId], (err, user) => {
                if (err || !user) {
                    return db.run('ROLLBACK', () => res.status(500).json({ error: 'Failed to retrieve user.' }));
                }

                if (Number(user.earnings) < FIRST_WITHDRAWAL_EARNINGS) {
                    return db.run('ROLLBACK', () => res.status(400).json({ error: `Earn $${FIRST_WITHDRAWAL_EARNINGS.toFixed(2)} in yield to unlock withdrawals.` }));
                }

                const normalizedPhone = normalizeGhanaPhone(recipient_phone);
                if (payment_type === 'crypto' && walletAddress.length < 20) {
                    return db.run('ROLLBACK', () => res.status(400).json({ error: 'Enter a valid crypto wallet address.' }));
                }
                if (payment_type === 'mobile_money' && (!isGhanaUser(user) || !normalizedPhone || String(recipient_name || '').trim().length < 2)) {
                    return db.run('ROLLBACK', () => res.status(400).json({ error: 'Ghana mobile-money withdrawals require a valid phone number and account name.' }));
                }

                db.run(`UPDATE users SET balance = balance - ? WHERE id = ? AND balance >= ?`,
                    [withdrawAmount, req.session.userId, withdrawAmount], function(balanceErr) {
                        if (balanceErr || this.changes !== 1) {
                            return db.run('ROLLBACK', () => res.status(400).json({ error: 'Withdrawal amount exceeds your available balance.' }));
                        }

                        db.run(`INSERT INTO withdrawals (user_id, amount, wallet_address, payment_type, recipient_name, recipient_phone, status) VALUES (?, ?, ?, ?, ?, ?, 'pending')`,
                            [req.session.userId, withdrawAmount, payment_type === 'crypto' ? walletAddress : normalizedPhone, payment_type, payment_type === 'mobile_money' ? String(recipient_name).trim() : null, payment_type === 'mobile_money' ? normalizedPhone : null], function(insertErr) {
                                if (insertErr) {
                                    return db.run('ROLLBACK', () => res.status(500).json({ error: 'Failed to create withdrawal request.' }));
                                }

                                db.run('COMMIT', commitErr => {
                                    if (commitErr) {
                                        return db.run('ROLLBACK', () => res.status(500).json({ error: 'Failed to create withdrawal request.' }));
                                    }
                                    const methodLabel = payment_type === 'mobile_money' ? 'mobile-money' : 'crypto';
                                    createNotification(
                                        req.session.userId,
                                        'withdrawal_submitted',
                                        'Withdrawal request submitted',
                                        `Your $${withdrawAmount.toFixed(2)} ${methodLabel} withdrawal request has been queued for administrator review.`,
                                        () => {}
                                    );
                                    res.json({ success: true, message: `${methodLabel[0].toUpperCase()}${methodLabel.slice(1)} withdrawal request submitted for $${withdrawAmount}. It is awaiting administrator approval.` });
                                });
                            });
                    });
            });
        });
    });
});

// Daily yield requires a real market call placed on the same day.
app.post('/api/earnings/tick', (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }
    
    const today = new Date().toISOString().slice(0, 10);
    const allowRepeatCheckIns = process.env.ALLOW_REPEAT_CHECKINS === 'true';
    db.all(`SELECT id, amount, daily_return, accrued_yield, yield_days, calls_completed, last_yield_date,
                   EXISTS (
                       SELECT 1 FROM stock_predictions p
                       WHERE p.user_id = investments.user_id
                         AND p.is_practice = 0
                         AND substr(p.created_at, 1, 10) = ?
                         AND p.created_at >= investments.date_created
                   ) AS has_daily_call
            FROM investments WHERE user_id = ? ORDER BY id`, [today, req.session.userId], (err, investments) => {
        if (err) {
            return res.status(500).json({ error: 'Simulation failed.' });
        }

        const activeInvestments = investments.filter(investment => Number(investment.calls_completed || 0) < MAX_PLAN_CALLS);
        if (activeInvestments.length === 0) {
            return res.json({ success: true, added: 0, message: 'No active trading tiers are eligible for daily returns.' });
        }
        if (!activeInvestments.some(investment => investment.has_daily_call)) {
            return res.status(400).json({ error: 'Place a real 24-hour market call today before claiming your daily 5% return.' });
        }

        let totalReturn = 0;
        let index = 0;
        db.serialize(() => {
            db.run('BEGIN IMMEDIATE TRANSACTION', beginErr => {
                if (beginErr) {
                    return res.status(500).json({ error: 'Simulation could not be started.' });
                }

                const creditNext = () => {
                    if (index >= investments.length) {
                        return db.run('COMMIT', commitErr => {
                            if (commitErr) {
                                return db.run('ROLLBACK', () => res.status(500).json({ error: 'Simulation update failed.' }));
                            }
                            const message = totalReturn > 0
                                ? `Daily returns added: $${totalReturn.toFixed(2)}`
                                : 'No new daily returns are available today.';
                            res.json({ success: true, added: totalReturn, message });
                        });
                    }

                    const investment = investments[index++];
                    const credit = Number(investment.daily_return);
                    db.run(`UPDATE investments
                            SET accrued_yield = accrued_yield + ?, yield_days = yield_days + 1, last_yield_date = ?
                            WHERE id = ? AND calls_completed < ? AND (? OR last_yield_date IS NULL OR last_yield_date <> ?) AND ? = 1`,
                        [credit, today, investment.id, MAX_PLAN_CALLS, allowRepeatCheckIns ? 1 : 0, today, investment.has_daily_call], function(updateErr) {
                            if (updateErr) {
                                return db.run('ROLLBACK', () => res.status(500).json({ error: 'Simulation update failed.' }));
                            }
                            if (this.changes !== 1) return creditNext();

                            db.run(`UPDATE users SET balance = balance + ?, earnings = earnings + ? WHERE id = ?`,
                                [credit, credit, req.session.userId], balanceErr => {
                                    if (balanceErr) {
                                        return db.run('ROLLBACK', () => res.status(500).json({ error: 'Simulation update failed.' }));
                                    }
                                    totalReturn += credit;
                                    creditNext();
                                });
                        });
                };

                creditNext();
            });
        });
    });
});

// --- Global Stock Market & Daily Market Call (24h Prediction) APIs ---

function dbAll(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.all(sql, params, (err, rows) => (err ? reject(err) : resolve(rows || [])));
    });
}

function dbGet(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.get(sql, params, (err, row) => (err ? reject(err) : resolve(row)));
    });
}

function dbRun(sql, params = []) {
    return new Promise((resolve, reject) => {
        db.run(sql, params, function(err) {
            if (err) reject(err);
            else resolve(this);
        });
    });
}

async function settleSinglePrediction(pred) {
    const quote = await market.getQuote(pred.symbol);
    const exitPrice = quote ? Number(quote.price) : Number(pred.entry_price);
    const entryPrice = Number(pred.entry_price);
    const won = (pred.direction === 'HIGH' && exitPrice >= entryPrice) ||
                (pred.direction === 'LOW' && exitPrice < entryPrice);
    const status = won ? 'won' : 'lost';
    const profit = won ? Number((Number(pred.capital_base) * PREDICTION_BONUS_RATE).toFixed(2)) : 0;
    await dbRun('BEGIN IMMEDIATE TRANSACTION');
    try {
        const updateRes = await dbRun(
            `UPDATE stock_predictions
             SET status = ?, exit_price = ?, profit = ?, settled_at = CURRENT_TIMESTAMP
             WHERE id = ? AND status = 'active'`,
            [status, exitPrice, profit, pred.id]
        );
        if (updateRes.changes !== 1) {
            await dbRun('ROLLBACK');
            return null;
        }

        if (!pred.is_practice) {
            const activePlans = await dbAll(
                `SELECT id, amount FROM investments
                 WHERE user_id = ? AND calls_completed < ? AND date_created <= ? ORDER BY id ASC`,
                [pred.user_id, MAX_PLAN_CALLS, pred.created_at]
            );
            const totalCapital = activePlans.reduce((sum, plan) => sum + Number(plan.amount), 0);

            if (won) {
                await dbRun(
                    `UPDATE users SET balance = balance + ?, earnings = earnings + ? WHERE id = ?`,
                    [profit, profit, pred.user_id]
                );
                await dbRun(
                    `INSERT INTO notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)`,
                    [
                        pred.user_id,
                        'prediction_won',
                        `Market Call Won: ${pred.symbol}`,
                        `Your ${pred.direction} call on ${pred.symbol} settled at $${exitPrice.toFixed(2)} (entry $${entryPrice.toFixed(2)}). You earned a 0.5% call bonus of +$${profit.toFixed(2)}.`
                    ]
                );
            } else {
                await dbRun(
                    `INSERT INTO notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)`,
                    [
                        pred.user_id,
                        'prediction_lost',
                        `Market Call Settled: ${pred.symbol}`,
                        `Your ${pred.direction} call on ${pred.symbol} closed at $${exitPrice.toFixed(2)} (entry $${entryPrice.toFixed(2)}). This call earned no 0.5% bonus; your separate daily 5% return is unaffected.`
                    ]
                );
            }

            for (const plan of activePlans) {
                const share = won && totalCapital > 0
                    ? Number((profit * (Number(plan.amount) / totalCapital)).toFixed(2))
                    : 0;
                await dbRun(
                    `UPDATE investments
                     SET calls_completed = calls_completed + 1,
                         accrued_yield = accrued_yield + ?
                     WHERE id = ? AND calls_completed < ?`,
                    [share, plan.id, MAX_PLAN_CALLS]
                );
            }
        }

        await dbRun('COMMIT');
        return {
            ...pred,
            status,
            exit_price: exitPrice,
            profit,
            settled_at: new Date().toISOString()
        };
    } catch (err) {
        await dbRun('ROLLBACK').catch(() => {});
        throw err;
    }
}

async function settleMaturedPredictions(userId) {
    const nowIso = new Date().toISOString();
    const due = await dbAll(
        `SELECT * FROM stock_predictions WHERE user_id = ? AND status = 'active' AND settles_at <= ?`,
        [userId, nowIso]
    );
    const settled = [];
    for (const pred of due) {
        const res = await settleSinglePrediction(pred);
        if (res) settled.push(res);
    }
    return settled;
}

app.get('/api/market/symbols', (req, res) => {
    res.json({ success: true, symbols: market.getSymbolList() });
});

app.get('/api/market/quotes', async (req, res) => {
    try {
        const quotes = await market.getAllQuotes();
        res.json({ success: true, quotes });
    } catch (err) {
        console.error('Failed to fetch market quotes:', err.message);
        res.status(500).json({ error: 'Unable to load market quotes.' });
    }
});

app.get('/api/market/candles/:symbol', async (req, res) => {
    try {
        const symbol = decodeURIComponent(req.params.symbol || 'AAPL').toUpperCase();
        const interval = String(req.query.interval || '5m');
        const data = await market.getCandles(symbol, interval);
        if (!data) {
            return res.status(404).json({ error: 'Unknown market symbol.' });
        }
        res.json({ success: true, ...data });
    } catch (err) {
        console.error('Failed to fetch candles:', err.message);
        res.status(500).json({ error: 'Unable to load chart data.' });
    }
});

app.get('/api/predictions', async (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }

    try {
        const newlySettled = await settleMaturedPredictions(req.session.userId);
        const activePlans = await dbAll(
            `SELECT amount FROM investments WHERE user_id = ? AND calls_completed < ?`,
            [req.session.userId, MAX_PLAN_CALLS]
        );
        const activeCapital = activePlans.reduce((sum, p) => sum + Number(p.amount), 0);

        const predictions = await dbAll(
            `SELECT * FROM stock_predictions WHERE user_id = ? ORDER BY id DESC LIMIT 30`,
            [req.session.userId]
        );

        const settledRows = predictions.filter(p => !p.is_practice && (p.status === 'won' || p.status === 'lost'));
        const wonCount = settledRows.filter(p => p.status === 'won').length;
        const totalProfit = settledRows.reduce((sum, p) => sum + Number(p.profit || 0), 0);

        res.json({
            success: true,
            newlySettled,
            predictions,
            stats: {
                total: settledRows.length,
                won: wonCount,
                lost: settledRows.length - wonCount,
                active: predictions.filter(p => p.status === 'active').length,
                winRate: settledRows.length > 0 ? Math.round((wonCount / settledRows.length) * 100) : 0,
                totalProfit: Number(totalProfit.toFixed(2)),
                activeCapital: Number(activeCapital.toFixed(2)),
                dailyReturnRate: 0.05,
                predictionBonusRate: PREDICTION_BONUS_RATE,
                allowInstantSettle: process.env.ALLOW_REPEAT_CHECKINS === 'true'
            }
        });
    } catch (err) {
        console.error('Failed to load predictions:', err.message);
        res.status(500).json({ error: 'Unable to load market calls.' });
    }
});

app.post('/api/predictions', async (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }

    const symbol = String(req.body.symbol || '').trim().toUpperCase();
    const direction = String(req.body.direction || '').trim().toUpperCase();
    const meta = market.SYMBOL_MAP.get(symbol);

    if (!meta || !['HIGH', 'LOW'].includes(direction)) {
        return res.status(400).json({ error: 'Select a valid stock and prediction direction (HIGH or LOW).' });
    }

    try {
        await settleMaturedPredictions(req.session.userId);

        const allowRepeat = process.env.ALLOW_REPEAT_CHECKINS === 'true';
        if (!allowRepeat) {
            const activeCall = await dbGet(
                `SELECT id, symbol FROM stock_predictions WHERE user_id = ? AND status = 'active' LIMIT 1`,
                [req.session.userId]
            );
            if (activeCall) {
                return res.status(400).json({
                    error: `You already have an active 24h call on ${activeCall.symbol}. Wait for it to settle before placing your next daily call.`
                });
            }
        }

        const activePlans = await dbAll(
            `SELECT amount FROM investments WHERE user_id = ? AND calls_completed < ?`,
            [req.session.userId, MAX_PLAN_CALLS]
        );
        const activeCapital = activePlans.reduce((sum, p) => sum + Number(p.amount), 0);
        const isPractice = activeCapital <= 0 ? 1 : 0;
        const capitalBase = isPractice ? 100 : Number(activeCapital.toFixed(2));
        const payoutRate = PREDICTION_BONUS_RATE;

        const quote = await market.getQuote(symbol);
        if (!quote || !Number.isFinite(quote.price)) {
            return res.status(503).json({ error: 'Live market price is temporarily unavailable.' });
        }

        const settlesAt = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
        const insertRes = await dbRun(
            `INSERT INTO stock_predictions (user_id, symbol, stock_name, direction, entry_price, capital_base, payout_rate, is_practice, status, settles_at)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'active', ?)`,
            [req.session.userId, meta.symbol, meta.name, direction, quote.price, capitalBase, payoutRate, isPractice, settlesAt]
        );

        const created = await dbGet(`SELECT * FROM stock_predictions WHERE id = ?`, [insertRes.lastID]);
        if (!isPractice) {
            await dbRun(
                `INSERT INTO notifications (user_id, type, title, message) VALUES (?, ?, ?, ?)`,
                [
                    req.session.userId,
                    'prediction_placed',
                    `Market Call Locked: ${meta.symbol}`,
                    `Your 24h ${direction} call on ${meta.symbol} is locked at $${quote.price.toFixed(2)} (Potential 0.5% call bonus: +$${(capitalBase * payoutRate).toFixed(2)}).`
                ]
            );
        }
        res.json({
            success: true,
            prediction: created,
            message: isPractice
                ? `Practice ${direction} call placed on ${meta.symbol} at $${quote.price.toFixed(2)}. Activate an investment tier to earn real USD returns.`
                : `24h ${direction} market call locked on ${meta.symbol} at $${quote.price.toFixed(2)} (Potential 0.5% call bonus: +$${(capitalBase * payoutRate).toFixed(2)}).`
        });
    } catch (err) {
        console.error('Failed to place prediction:', err.message);
        res.status(500).json({ error: 'Could not place your market call.' });
    }
});

app.post('/api/predictions/:id/settle', async (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }

    try {
        const pred = await dbGet(
            `SELECT * FROM stock_predictions WHERE id = ? AND user_id = ? AND status = 'active'`,
            [req.params.id, req.session.userId]
        );
        if (!pred) {
            return res.status(404).json({ error: 'Active market call not found.' });
        }

        const allowInstant = process.env.ALLOW_REPEAT_CHECKINS === 'true';
        if (!allowInstant && new Date(pred.settles_at).getTime() > Date.now()) {
            return res.status(400).json({ error: 'This 24-hour market call has not matured yet.' });
        }

        const settled = await settleSinglePrediction(pred);
        if (!settled) {
            return res.status(409).json({ error: 'Market call was already settled.' });
        }

        const msg = settled.is_practice
            ? `Practice call ${settled.status === 'won' ? 'WON' : 'closed'} on ${settled.symbol} at $${settled.exit_price.toFixed(2)}. No real bonus was credited.`
            : settled.status === 'won'
                ? `Market Call WON! +$${settled.profit.toFixed(2)} call bonus credited to your balance.`
                : `Market Call closed at $${settled.exit_price.toFixed(2)}. No call bonus was earned; your separate daily 5% return is unaffected.`;

        res.json({ success: true, prediction: settled, message: msg });
    } catch (err) {
        console.error('Failed to settle prediction:', err.message);
        res.status(500).json({ error: 'Failed to settle market call.' });
    }
});

// Deposit Confirmation ("I have paid")
app.post('/api/deposit/crypto', (req, res, next) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }
    depositProofUpload.single('proof')(req, res, async uploadErr => {
        if (uploadErr) {
            if (uploadErr.code === 'LIMIT_FILE_SIZE') {
                return res.status(400).json({ error: 'The payment screenshot must be 5 MB or smaller.' });
            }
            return res.status(400).json({ error: 'Upload a valid JPG, PNG, or WebP payment screenshot.' });
        }

        const depAmount = Number(req.body.amount);
        const paymentType = req.body.payment_type === 'mobile_money' ? 'mobile_money' : 'crypto';
        const walletAddress = typeof req.body.wallet_address === 'string' ? req.body.wallet_address.trim() : '';
        const txHash = typeof req.body.tx_hash === 'string' ? req.body.tx_hash.trim().toLowerCase() : '';
        const mobileMoneyNumber = normalizeGhanaPhone(req.body.mobile_money_number);
        const exchangeRate = Number(req.body.exchange_rate);
        const amountGhs = Number(req.body.amount_ghs);

        if (paymentType === 'mobile_money' && !req.file) {
            return res.status(400).json({ error: 'A payment screenshot is required for Mobile Money deposits.' });
        }
        if (paymentType === 'crypto' && !txHash && !req.file) {
            return res.status(400).json({ error: 'Enter your TRON Transaction Hash (TXID) for instant verification, or upload a payment screenshot.' });
        }
        if (paymentType === 'crypto' && txHash && !isValidTronTxHash(txHash)) {
            return res.status(400).json({ error: 'Invalid TRON Transaction Hash. It must be a 64-character hex string.' });
        }

        try {
            const user = await dbGet(`SELECT country FROM users WHERE id = ?`, [req.session.userId]);
            if (!user) return res.status(500).json({ error: 'Failed to retrieve user.' });

            if (paymentType === 'crypto' && !walletAddress) {
                return res.status(400).json({ error: 'A valid crypto wallet address is required.' });
            }
            if (paymentType === 'mobile_money' && (!isGhanaUser(user) || !mobileMoneyNumber)) {
                return res.status(400).json({ error: 'Mobile-money deposits are available to Ghana users with a valid number only.' });
            }

            // Automatic on-chain USDT (TRC-20) verification via TronGrid when TXID is provided
            if (paymentType === 'crypto' && txHash) {
                const existing = await dbGet(`SELECT id FROM deposits WHERE tx_hash = ?`, [txHash]);
                if (existing) {
                    return res.status(400).json({ error: 'This transaction hash has already been used for a deposit.' });
                }

                const verification = await verifyUsdtTrc20Deposit(txHash);
                if (verification.verified) {
                    const actualAmount = verification.amount;
                    if (actualAmount < MINIMUM_DEPOSIT) {
                        return res.status(400).json({
                            error: `On-chain transfer amount ($${actualAmount.toFixed(2)}) is below the $${MINIMUM_DEPOSIT.toFixed(2)} minimum deposit.`
                        });
                    }

                    const countRow = await dbGet(
                        `SELECT COUNT(*) AS completed_count FROM deposits WHERE user_id = ? AND status = 'completed'`,
                        [req.session.userId]
                    );
                    const isFirstDeposit = (countRow ? countRow.completed_count : 0) === 0;

                    await dbRun('BEGIN IMMEDIATE TRANSACTION');
                    try {
                        await dbRun(
                            `INSERT INTO deposits (user_id, amount, wallet_address, payment_type, tx_hash, status)
                             VALUES (?, ?, ?, 'crypto', ?, 'completed')`,
                            [req.session.userId, actualAmount, COMPANY_TRC20_WALLET, verification.txHash]
                        );
                        await dbRun(
                            `UPDATE users SET balance = balance + ? WHERE id = ?`,
                            [actualAmount, req.session.userId]
                        );
                        await dbRun('COMMIT');
                    } catch (txErr) {
                        await dbRun('ROLLBACK').catch(() => {});
                        if (String(txErr.message || '').includes('UNIQUE')) {
                            return res.status(400).json({ error: 'This transaction hash has already been claimed.' });
                        }
                        throw txErr;
                    }

                    createNotification(
                        req.session.userId,
                        'deposit_approved',
                        'Deposit verified automatically',
                        `$${actualAmount.toFixed(2)} USDT was verified on-chain via TronGrid and credited instantly to your trading balance.`,
                        () => {}
                    );

                    if (isFirstDeposit) {
                        const userRow = await dbGet(`SELECT referrer_id, referral_bonus_awarded FROM users WHERE id = ?`, [req.session.userId]);
                        if (userRow && userRow.referrer_id && !userRow.referral_bonus_awarded && userRow.referrer_id !== req.session.userId) {
                            const referrerId = userRow.referrer_id;
                            const refRes = await dbRun(
                                `UPDATE users SET balance = balance + 5.00, earnings = earnings + 5.00, invites_count = invites_count + 1 WHERE id = ?`,
                                [referrerId]
                            );
                            if (refRes.changes === 1) {
                                await dbRun(`UPDATE users SET referral_bonus_awarded = 1 WHERE id = ? AND referral_bonus_awarded = 0`, [req.session.userId]);
                                const row = await dbGet(`SELECT invites_count FROM users WHERE id = ?`, [referrerId]);
                                if (row) {
                                    const newCount = row.invites_count;
                                    let newTier = 'Level 1';
                                    if (newCount >= 12) newTier = 'Level 5';
                                    else if (newCount >= 8) newTier = 'Level 4';
                                    else if (newCount >= 4) newTier = 'Level 3';
                                    else if (newCount >= 1) newTier = 'Level 2';
                                    await dbRun(`UPDATE users SET tier_level = ? WHERE id = ?`, [newTier, referrerId]);
                                }
                                createNotification(referrerId, 'referral_bonus', 'Referral bonus credited',
                                    '$5.00 has been added for your confirmed referral.', () => {});
                            }
                        }
                    }

                    return res.json({
                        success: true,
                        auto_verified: true,
                        amount: actualAmount,
                        message: `Deposit verified on-chain! $${actualAmount.toFixed(2)} USDT has been credited to your balance.`
                    });
                }

                // If TronGrid didn't confirm it yet and no screenshot was attached, return the clear reason
                if (!req.file) {
                    return res.status(400).json({ error: verification.reason });
                }
            }

            if (!Number.isFinite(depAmount) || depAmount < MINIMUM_DEPOSIT) {
                return res.status(400).json({ error: `Deposits must be at least $${MINIMUM_DEPOSIT.toFixed(2)}.` });
            }

            const extensionByType = { 'image/jpeg': 'jpg', 'image/png': 'png', 'image/webp': 'webp' };
            const proofFilename = `${crypto.randomBytes(24).toString('hex')}.${extensionByType[req.file.mimetype]}`;
            const proofPath = path.join(proofUploadDir, proofFilename);
            fs.writeFile(proofPath, req.file.buffer, writeErr => {
                if (writeErr) return res.status(500).json({ error: 'Failed to save payment screenshot.' });

                db.run(`INSERT INTO deposits
                        (user_id, amount, wallet_address, payment_type, mobile_money_number, exchange_rate, amount_ghs, proof_filename, proof_original_name, proof_mime_type, status)
                        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')`,
                    [req.session.userId, depAmount, paymentType === 'mobile_money' ? MOBILE_MONEY_AGENT_NUMBER : walletAddress, paymentType, paymentType === 'mobile_money' ? mobileMoneyNumber : null, Number.isFinite(exchangeRate) ? exchangeRate : null, Number.isFinite(amountGhs) ? amountGhs : null, proofFilename, req.file.originalname, req.file.mimetype], function(err) {
                        if (err) return fs.unlink(proofPath, () => res.status(500).json({ error: 'Failed to submit deposit confirmation.' }));
                        createNotification(
                            req.session.userId,
                            'deposit_submitted',
                            'Deposit request submitted',
                            `Your $${depAmount.toFixed(2)} ${paymentType === 'mobile_money' ? 'Mobile Money' : 'USDT'} deposit has been received and is pending verification.`,
                            () => {}
                        );
                        res.json({ success: true, message: `Deposit request submitted! Once approved by the administrator, $${depAmount.toFixed(2)} will reflect in your balance.` });
                    }
                );
            });
        } catch (err) {
            console.error('Deposit submission error:', err.message);
            res.status(500).json({ error: 'Failed to process deposit confirmation.' });
        }
    });
});

// Change Password Endpoint
app.post('/api/profile/change-password', (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }
    
    const { current_password, new_password } = req.body;
    if (!current_password || !new_password) {
        return res.status(400).json({ error: 'Current password and new password are required.' });
    }
    
    db.get(`SELECT password FROM users WHERE id = ?`, [req.session.userId], (err, user) => {
        if (err || !user) {
            return res.status(500).json({ error: 'Failed to retrieve user.' });
        }
        
        bcrypt.compare(current_password, user.password, (err, matches) => {
            if (err || !matches) {
                return res.status(400).json({ error: 'Incorrect current password.' });
            }
            
            bcrypt.hash(new_password, 10, (err, hashedPassword) => {
                if (err) {
                    return res.status(500).json({ error: 'Encryption error.' });
                }
                
                db.run(`UPDATE users SET password = ? WHERE id = ?`, [hashedPassword, req.session.userId], function(err) {
                    if (err) {
                        return res.status(500).json({ error: 'Failed to update password.' });
                    }
                    createNotification(
                        req.session.userId,
                        'security_password_changed',
                        'Security alert: Password updated',
                        'Your account password was just changed. If you did not make this change, contact support immediately.',
                        () => {}
                    );
                    res.json({ success: true, message: 'Password updated successfully!' });
                });
            });
        });
    });
});

// Delete the currently signed-in user's account.
app.delete('/api/profile/account', (req, res) => {
    if (!req.session.userId) {
        return res.status(401).json({ error: 'Unauthorized.' });
    }

    const userId = req.session.userId;
    db.run(`DELETE FROM users WHERE id = ?`, [userId], function(err) {
        if (err) {
            return res.status(500).json({ error: 'Failed to delete account.' });
        }
        req.session.destroy(sessionErr => {
            if (sessionErr) {
                return res.status(500).json({ error: 'Account deleted, but logout failed.' });
            }
            res.clearCookie('connect.sid');
            res.json({ success: true, message: 'Your account has been deleted.' });
        });
    });
});

// Admin check for frontend
app.get('/api/admin/check', isAdmin, (req, res) => {
    res.json({ success: true, message: 'Admin verified.' });
});

// Get all users
app.get('/api/admin/users', isAdmin, (req, res) => {
    db.all(`SELECT id, name, email, first_name, last_name, phone, dob, country, avatar, nickname, tier_level, balance, earnings, invites_count, is_admin FROM users ORDER BY name ASC`, (err, users) => {
        if (err) {
            return res.status(500).json({ error: 'Failed to retrieve users.' });
        }
        res.json({ success: true, users });
    });
});

// Get a single user details (with investments, withdrawals, deposits, payment methods)
app.get('/api/admin/users/:id', isAdmin, (req, res) => {
    const userId = req.params.id;
    db.get(`SELECT id, name, email, first_name, last_name, phone, dob, country, avatar, nickname, tier_level, balance, earnings, invites_count, is_admin FROM users WHERE id = ?`, [userId], (err, user) => {
        if (err || !user) {
            return res.status(404).json({ error: 'User not found.' });
        }
        db.all(`SELECT * FROM payment_methods WHERE user_id = ?`, [userId], (err, payment_methods) => {
            db.all(`SELECT * FROM investments WHERE user_id = ? ORDER BY date_created DESC`, [userId], (err, investments) => {
                db.all(`SELECT * FROM withdrawals WHERE user_id = ? ORDER BY date_created DESC`, [userId], (err, withdrawals) => {
                    db.all(`SELECT * FROM deposits WHERE user_id = ? ORDER BY date_created DESC`, [userId], (err, deposits) => {
                        res.json({
                            success: true,
                            user: {
                                ...user,
                                payment_methods: payment_methods || [],
                                investments: investments || [],
                                withdrawals: withdrawals || [],
                                deposits: deposits || []
                            }
                        });
                    });
                });
            });
        });
    });
});

// Delete user account
app.delete('/api/admin/users/:id', isAdmin, (req, res) => {
    const userId = req.params.id;
    if (Number(userId) === req.session.userId) {
        return res.status(400).json({ error: 'You cannot delete your own admin account.' });
    }
    db.run(`DELETE FROM users WHERE id = ?`, [userId], function(err) {
        if (err) {
            return res.status(500).json({ error: 'Failed to delete user.' });
        }
        res.json({ success: true, message: 'User account successfully deleted.' });
    });
});

// Get all deposits
app.get('/api/admin/deposits', isAdmin, (req, res) => {
    const sql = `
        SELECT deposits.*, users.name as user_name, users.email as user_email
        FROM deposits
        JOIN users ON deposits.user_id = users.id
        ORDER BY deposits.date_created DESC
    `;
    db.all(sql, (err, deposits) => {
        if (err) {
            return res.status(500).json({ error: 'Failed to retrieve deposits.' });
        }
        res.json({ success: true, deposits });
    });
});

// Serve a deposit proof only to authenticated administrators.
app.get('/api/admin/deposits/:id/proof', isAdmin, (req, res) => {
    db.get(`SELECT proof_filename, proof_mime_type FROM deposits WHERE id = ?`, [req.params.id], (err, deposit) => {
        if (err || !deposit || !deposit.proof_filename) {
            return res.status(404).json({ error: 'Payment screenshot not found.' });
        }
        if (!/^[a-f0-9]{48}\.(jpg|png|webp)$/.test(deposit.proof_filename)) {
            return res.status(404).json({ error: 'Payment screenshot not found.' });
        }

        const proofPath = path.join(proofUploadDir, deposit.proof_filename);
        fs.access(proofPath, fs.constants.R_OK, accessErr => {
            if (accessErr) {
                return res.status(404).json({ error: 'Payment screenshot is no longer available.' });
            }
            res.type(deposit.proof_mime_type || path.extname(proofPath));
            res.sendFile(proofPath);
        });
    });
});

// Approve a deposit
app.post('/api/admin/deposits/approve/:id', isAdmin, (req, res) => {
    const depositId = req.params.id;
    db.get(`SELECT * FROM deposits WHERE id = ?`, [depositId], (err, deposit) => {
        if (err || !deposit) {
            return res.status(404).json({ error: 'Deposit record not found.' });
        }
        if (deposit.status !== 'pending') {
            return res.status(400).json({ error: 'Deposit has already been processed.' });
        }
        
        // Check if user has any completed deposits
        db.get(`SELECT COUNT(*) as count FROM deposits WHERE user_id = ? AND status = 'completed'`, [deposit.user_id], (err, countRow) => {
            const isFirstDeposit = (!err && countRow && countRow.count === 0);
            
            db.serialize(() => {
                db.run('BEGIN IMMEDIATE TRANSACTION', beginErr => {
                    if (beginErr) {
                        return res.status(500).json({ error: 'Failed to approve deposit.' });
                    }

                    // Claim the pending deposit exactly once.
                    db.run(`UPDATE deposits SET status = 'completed' WHERE id = ? AND status = 'pending'`, [depositId], function(claimErr) {
                        if (claimErr || this.changes !== 1) {
                            return db.run('ROLLBACK', () => res.status(400).json({ error: 'Deposit has already been processed.' }));
                        }

                        db.run(`UPDATE users SET balance = balance + ? WHERE id = ?`, [deposit.amount, deposit.user_id], function(balanceErr) {
                            if (balanceErr || this.changes !== 1) {
                                return db.run('ROLLBACK', () => res.status(500).json({ error: 'Failed to credit user balance.' }));
                            }

                            db.run('COMMIT', commitErr => {
                                if (commitErr) {
                                    return db.run('ROLLBACK', () => res.status(500).json({ error: 'Failed to approve deposit.' }));
                                }

                                createNotification(
                                    deposit.user_id,
                                    'deposit_approved',
                                    'Deposit approved',
                                    `$${deposit.amount.toFixed(2)} has been verified and credited to your trading balance. You are ready to activate a tier or place Market Calls.`,
                                    (notificationErr) => {
                                        if (notificationErr) {
                                            return res.status(500).json({ error: 'Deposit approved but notification failed.' });
                                        }
                    
                                        // If it is their first deposit, process the one-time referral reward.
                                        if (isFirstDeposit) {
                                            db.get(`SELECT referrer_id, referral_bonus_awarded FROM users WHERE id = ?`, [deposit.user_id], (err, userRow) => {
                                                if (!err && userRow && userRow.referrer_id && !userRow.referral_bonus_awarded && userRow.referrer_id !== deposit.user_id) {
                                                    const referrerId = userRow.referrer_id;
                                                    db.run(`UPDATE users SET balance = balance + 5.00, earnings = earnings + 5.00,
                                                            invites_count = invites_count + 1 WHERE id = ?`,
                                                        [referrerId], function(referrerErr) {
                                                        if (!referrerErr && this.changes === 1) {
                                                            db.run(`UPDATE users SET referral_bonus_awarded = 1 WHERE id = ? AND referral_bonus_awarded = 0`, [deposit.user_id]);
                                                            db.get(`SELECT invites_count FROM users WHERE id = ?`, [referrerId], (tierErr, row) => {
                                                                if (!tierErr && row) {
                                                                    const newCount = row.invites_count;
                                                                    let newTier = 'Level 1';
                                                                    if (newCount >= 12) newTier = 'Level 5';
                                                                    else if (newCount >= 8) newTier = 'Level 4';
                                                                    else if (newCount >= 4) newTier = 'Level 3';
                                                                    else if (newCount >= 1) newTier = 'Level 2';
                                                                    db.run(`UPDATE users SET tier_level = ? WHERE id = ?`, [newTier, referrerId]);
                                                                }
                                                            });
                                                            createNotification(referrerId, 'referral_bonus', 'Referral bonus credited',
                                                                '$5.00 has been added for your confirmed referral.', () => {});
                                                        }
                                                    });
                                                }
                                            });
                                        }
                    
                                        res.json({ success: true, message: `Deposit approved! $${deposit.amount} has been credited to the user.` });
                                    }
                                );
                            });
                        });
                    });
                });
            });
        });
    });
});

// Reject a deposit
app.post('/api/admin/deposits/reject/:id', isAdmin, (req, res) => {
    const depositId = req.params.id;
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
    if (!reason) {
        return res.status(400).json({ error: 'A rejection reason is required.' });
    }

    db.get(`SELECT * FROM deposits WHERE id = ?`, [depositId], (err, deposit) => {
        if (err || !deposit) {
            return res.status(404).json({ error: 'Deposit record not found.' });
        }
        if (deposit.status !== 'pending') {
            return res.status(400).json({ error: 'Deposit has already been processed.' });
        }
        
        db.run(`UPDATE deposits SET status = 'rejected', rejection_reason = ? WHERE id = ?`, [reason, depositId], function(err) {
            if (err) {
                return res.status(500).json({ error: 'Failed to reject deposit.' });
            }
            createNotification(
                deposit.user_id,
                'deposit_rejected',
                'Deposit rejected',
                `Your $${deposit.amount.toFixed(2)} deposit was rejected. Reason: ${reason}`,
                (notificationErr) => {
                    if (notificationErr) {
                        return res.status(500).json({ error: 'Failed to create deposit notification.' });
                    }
                    res.json({ success: true, message: 'Deposit confirmation rejected successfully.' });
                }
            );
        });
    });
});

// Get all withdrawal requests
app.get('/api/admin/withdrawals', isAdmin, (req, res) => {
    const sql = `
        SELECT withdrawals.*, users.name as user_name, users.email as user_email
        FROM withdrawals
        JOIN users ON withdrawals.user_id = users.id
        ORDER BY withdrawals.date_created DESC
    `;
    db.all(sql, (err, withdrawals) => {
        if (err) {
            return res.status(500).json({ error: 'Failed to retrieve withdrawals.' });
        }
        res.json({ success: true, withdrawals });
    });
});

// Approve a withdrawal whose balance was reserved at request time.
app.post('/api/admin/withdrawals/approve/:id', isAdmin, (req, res) => {
    db.get(`SELECT * FROM withdrawals WHERE id = ?`, [req.params.id], (err, withdrawal) => {
        if (err || !withdrawal) {
            return res.status(404).json({ error: 'Withdrawal request not found.' });
        }
        if (withdrawal.status !== 'pending') {
            return res.status(400).json({ error: 'Withdrawal has already been processed.' });
        }

        db.run(`UPDATE withdrawals SET status = 'completed' WHERE id = ? AND status = 'pending'`, [req.params.id], function(updateErr) {
            if (updateErr || this.changes !== 1) {
                return res.status(400).json({ error: 'Withdrawal has already been processed.' });
            }
            const destinationLabel = withdrawal.payment_type === 'mobile_money'
                ? `Mobile Money account (${withdrawal.recipient_phone || 'saved number'})`
                : 'crypto wallet';
            createNotification(withdrawal.user_id, 'withdrawal_approved', 'Withdrawal approved',
                `$${withdrawal.amount.toFixed(2)} has been approved and is being sent to your ${destinationLabel}.`, notificationErr => {
                    if (notificationErr) return res.status(500).json({ error: 'Withdrawal approved but notification failed.' });
                    res.json({ success: true, message: 'Withdrawal approved successfully.' });
                });
        });
    });
});

// Reject a withdrawal and return its reserved balance.
app.post('/api/admin/withdrawals/reject/:id', isAdmin, (req, res) => {
    const reason = typeof req.body.reason === 'string' ? req.body.reason.trim() : '';
    if (!reason) {
        return res.status(400).json({ error: 'A rejection reason is required.' });
    }

    db.get(`SELECT * FROM withdrawals WHERE id = ?`, [req.params.id], (err, withdrawal) => {
        if (err || !withdrawal) {
            return res.status(404).json({ error: 'Withdrawal request not found.' });
        }
        if (withdrawal.status !== 'pending') {
            return res.status(400).json({ error: 'Withdrawal has already been processed.' });
        }

        db.serialize(() => {
            db.run('BEGIN IMMEDIATE TRANSACTION', beginErr => {
                if (beginErr) return res.status(500).json({ error: 'Failed to reject withdrawal.' });
                db.run(`UPDATE withdrawals SET status = 'rejected', rejection_reason = ? WHERE id = ? AND status = 'pending'`, [reason, req.params.id], function(updateErr) {
                    if (updateErr || this.changes !== 1) {
                        return db.run('ROLLBACK', () => res.status(400).json({ error: 'Withdrawal has already been processed.' }));
                    }
                    db.run(`UPDATE users SET balance = balance + ? WHERE id = ?`, [withdrawal.amount, withdrawal.user_id], function(balanceErr) {
                        if (balanceErr || this.changes !== 1) {
                            return db.run('ROLLBACK', () => res.status(500).json({ error: 'Failed to restore withdrawal balance.' }));
                        }
                        db.run('COMMIT', commitErr => {
                            if (commitErr) return db.run('ROLLBACK', () => res.status(500).json({ error: 'Failed to reject withdrawal.' }));
                            createNotification(withdrawal.user_id, 'withdrawal_rejected', 'Withdrawal rejected',
                                `Your $${withdrawal.amount.toFixed(2)} withdrawal was rejected. Reason: ${reason}`, notificationErr => {
                                if (notificationErr) return res.status(500).json({ error: 'Withdrawal rejected but notification failed.' });
                                res.json({ success: true, message: 'Withdrawal rejected and the reserved balance was restored.' });
                            });
                        });
                    });
                });
            });
        });
    });
});

// Return the branded not-found page for unknown browser routes.
app.use((req, res) => {
    if (req.path.startsWith('/api/')) {
        return res.status(404).json({ error: 'API route not found.' });
    }
    res.status(404).sendFile(path.join(__dirname, '404.html'));
});

// Start Server
app.listen(PORT, () => {
    console.log(`Server is running at http://localhost:${PORT}`);
});
