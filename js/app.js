// Common client-side script for Side Hustle Trader
function applyAppPreferences() {
    const theme = localStorage.getItem('sht_theme') || 'light';
    document.body.classList.toggle('dark-mode', theme === 'dark');

    const textSize = localStorage.getItem('sht_text_size') || 'default';
    document.body.classList.remove('text-size-compact', 'text-size-large');
    if (textSize === 'compact') document.body.classList.add('text-size-compact');
    if (textSize === 'large') document.body.classList.add('text-size-large');

    const lang = localStorage.getItem('sht_language') || 'en';
    document.documentElement.lang = lang;

    // Dashboard section toggles (when on home.html)
    const tickerEl = document.querySelector('.market-ticker-bar');
    if (tickerEl) tickerEl.hidden = localStorage.getItem('sht_show_ticker') === 'false';

    const watchlistEl = document.getElementById('global-watchlist-grid')?.closest('.pt-3');
    if (watchlistEl) watchlistEl.hidden = localStorage.getItem('sht_show_watchlist') === 'false';

    const depHist = document.getElementById('deposit-history-list')?.closest('.row');
    if (depHist) depHist.hidden = localStorage.getItem('sht_show_history') === 'false';

    if (localStorage.getItem('sht_external_newtab') === 'false') {
        document.querySelectorAll('a[target="_blank"]').forEach(a => a.removeAttribute('target'));
    }
}

window.applyAppPreferences = applyAppPreferences;

window.playAppAlertSound = function (toneOverride) {
    if (localStorage.getItem('sht_sound_enabled') === 'false') return;
    try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return;
        const ctx = new AudioCtx();
        const tone = toneOverride || localStorage.getItem('sht_alert_tone') || 'chime';
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = tone === 'classic' ? 'triangle' : 'sine';
        osc.frequency.setValueAtTime(tone === 'subtle' ? 520 : tone === 'classic' ? 880 : 660, ctx.currentTime);
        if (tone === 'chime') {
            osc.frequency.exponentialRampToValueAtTime(990, ctx.currentTime + 0.14);
        }
        gain.gain.setValueAtTime(0.08, ctx.currentTime);
        gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start();
        osc.stop(ctx.currentTime + 0.26);
    } catch (e) { /* audio context blocked */ }
};

window.triggerAppHaptic = function (ms = 20) {
    if (localStorage.getItem('sht_haptics_enabled') === 'false') return;
    if (typeof navigator.vibrate === 'function') {
        navigator.vibrate(ms);
    }
};

function enforceAppPinLock() {
    if (localStorage.getItem('sht_pin_enabled') !== 'true') return;
    const savedPin = localStorage.getItem('sht_pin_code');
    if (!savedPin || savedPin.length !== 4) return;
    if (sessionStorage.getItem('sht_pin_unlocked') === 'true') return;
    if (document.getElementById('app-lock-overlay')) return;

    const overlay = document.createElement('div');
    overlay.id = 'app-lock-overlay';
    overlay.className = 'app-lock-overlay';
    overlay.innerHTML = `
        <div class="card p-4 shadow-lg text-center" style="max-width: 360px; width: 100%; border-radius: 16px;">
            <div class="text-primary mb-2"><i class="fas fa-lock fa-2x"></i></div>
            <h5 class="fw-bold mb-1">App Locked</h5>
            <p class="small text-muted mb-3">Enter your 4-digit PIN to continue.</p>
            <input type="password" inputmode="numeric" maxlength="4" id="app-lock-pin-input" class="form-control text-center fs-4 mb-3" placeholder="••••" autofocus>
            <div id="app-lock-error" class="small text-danger mb-2" hidden>Incorrect PIN. Try again.</div>
            <button type="button" id="app-lock-unlock-btn" class="btn btn-primary rounded-pill w-100 ui-hit-target">Unlock</button>
        </div>
    `;
    document.body.appendChild(overlay);

    const input = overlay.querySelector('#app-lock-pin-input');
    const errEl = overlay.querySelector('#app-lock-error');
    const attemptUnlock = () => {
        if (input.value === savedPin) {
            sessionStorage.setItem('sht_pin_unlocked', 'true');
            overlay.remove();
            window.triggerAppHaptic(15);
        } else {
            errEl.hidden = false;
            input.value = '';
            input.focus();
        }
    };
    overlay.querySelector('#app-lock-unlock-btn').addEventListener('click', attemptUnlock);
    input.addEventListener('keydown', e => { if (e.key === 'Enter') attemptUnlock(); });
}

document.addEventListener('DOMContentLoaded', () => {
    applyAppPreferences();
    addSupportModal();
    addContactMenu();

    // Check if we are on a login/landing page, if so we don't force auth
    const path = window.location.pathname;
    const isPublicPage = path.endsWith('login.html') || path.endsWith('index.html') || path.endsWith('about.html') || path.endsWith('contact.html') || path.endsWith('service.html') || path.endsWith('team.html') || path.endsWith('testimonial.html') || path === '/' || path === '';
    if (!isPublicPage) {
        enforceAppPinLock();
    }
    
    // Add logout hook to navbar if we are logged in
    fetch('/api/auth/me')
        .then(res => {
            if (!res.ok) {
                if (!isPublicPage) {
                    window.location.href = '/login.html';
                }
                throw new Error('Not logged in');
            }
            return res.json();
        })
        .then(data => {
            if (data.success) {
                window.currentUser = data.user;
                updateCommonUI(data.user);
            }
        })
        .catch(err => {
            console.log('Session status: Guest');
        });
});

function addSupportModal() {
    if (document.getElementById('supportModal')) return;

    const modal = document.createElement('div');
    modal.id = 'supportModal';
    modal.className = 'modal fade';
    modal.tabIndex = '-1';
    modal.setAttribute('aria-hidden', 'true');
    modal.innerHTML = `
        <div class="modal-dialog modal-dialog-centered modal-lg">
            <div class="modal-content">
                <div class="modal-header bg-primary text-white">
                    <h5 class="modal-title text-white"><i class="fas fa-envelope me-2"></i>Enquiries & Complaints</h5>
                    <button type="button" class="btn-close btn-close-white" data-bs-dismiss="modal" aria-label="Close"></button>
                </div>
                <form id="support-message-form">
                    <div class="modal-body">
                        <div class="row g-3">
                            <div class="col-md-6">
                                <label for="support-name" class="form-label">Your Name</label>
                                <input type="text" class="form-control" id="support-name" name="name" required>
                            </div>
                            <div class="col-md-6">
                                <label for="support-email" class="form-label">Email</label>
                                <input type="email" class="form-control" id="support-email" name="email" required>
                            </div>
                            <div class="col-md-6">
                                <label for="support-subject" class="form-label">Subject</label>
                                <input type="text" class="form-control" id="support-subject" name="subject" placeholder="Optional subject">
                            </div>
                            <div class="col-md-6">
                                <label for="support-category" class="form-label">Type</label>
                                <select class="form-select" id="support-category" name="category">
                                    <option value="enquiry">Enquiry</option>
                                    <option value="complaint">Complaint</option>
                                    <option value="technical">Technical Issue</option>
                                    <option value="payment">Payment Question</option>
                                    <option value="general">General</option>
                                </select>
                            </div>
                            <div class="col-12">
                                <label for="support-message" class="form-label">Message</label>
                                <textarea class="form-control" id="support-message" name="message" rows="6" required placeholder="Tell us what you need help with or what you want to report."></textarea>
                            </div>
                        </div>
                    </div>
                    <div class="modal-footer">
                        <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Close</button>
                        <button type="submit" class="btn btn-primary">Send Message</button>
                    </div>
                </form>
            </div>
        </div>
    `;
    document.body.appendChild(modal);

    // Fill in user data when modal is shown
    const modalElement = document.getElementById('supportModal');
    if (modalElement) {
        modalElement.addEventListener('show.bs.modal', () => {
            if (window.currentUser) {
                const nameField = document.getElementById('support-name');
                const emailField = document.getElementById('support-email');
                if (nameField && emailField) {
                    nameField.value = window.currentUser.name || '';
                    emailField.value = window.currentUser.email || '';
                }
            }
        });
    }

    const form = document.getElementById('support-message-form');
    if (form) {
        form.addEventListener('submit', async (event) => {
            event.preventDefault();
            const formData = new FormData(form);
            const payload = {
                name: formData.get('name')?.toString().trim(),
                email: formData.get('email')?.toString().trim(),
                subject: formData.get('subject')?.toString().trim() || 'General enquiry',
                category: formData.get('category')?.toString() || 'enquiry',
                message: formData.get('message')?.toString().trim()
            };

            if (!payload.name || !payload.email || !payload.message) {
                if (window.showToast) {
                    showToast('Please complete all required fields.', 'warning');
                } else {
                    alert('Please complete all required fields.');
                }
                return;
            }

            try {
                const response = await fetch('/api/support/messages', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify(payload)
                });
                const data = await response.json();

                if (!response.ok) {
                    throw new Error(data.error || 'Unable to send message.');
                }

                form.reset();
                const modalElement = document.getElementById('supportModal');
                if (modalElement) {
                    const bootstrapModal = bootstrap.Modal.getInstance(modalElement) || new bootstrap.Modal(modalElement);
                    bootstrapModal.hide();
                }

                if (window.showToast) {
                    showToast('Your message was sent successfully. Our team will get back to you soon.', 'success');
                } else {
                    alert('Your message was sent successfully. Our team will get back to you soon.');
                }
            } catch (error) {
                if (window.showToast) {
                    showToast(error.message || 'Unable to send message.', 'error');
                } else {
                    alert(error.message || 'Unable to send message.');
                }
            }
        });
    }
}

function addContactMenu() {
    const navMenu = document.querySelector('.navbar-nav');
    if (!navMenu || document.getElementById('contact-nav-item')) return;

    const item = document.createElement('div');
    item.className = 'nav-item dropdown';
    item.id = 'contact-nav-item';
    item.innerHTML = `
        <a href="#" class="nav-link dropdown-toggle" data-bs-toggle="dropdown">Contact</a>
        <div class="dropdown-menu m-0 p-3" style="min-width: 340px;">
            <div class="d-flex align-items-center mb-3">
                <span class="btn btn-primary btn-md-square rounded-circle me-2"><i class="fab fa-telegram-plane"></i></span>
                <div>
                    <div class="fw-bold">Join our Telegram channel</div>
                    <small class="text-muted">for updates and discussion</small>
                </div>
            </div>
            <a class="btn btn-primary w-100 mb-3" href="https://t.me/+EnMud8XFaCQ3ZGI0" target="_blank" rel="noopener noreferrer">
                <i class="fab fa-telegram-plane me-2"></i>Join Telegram
            </a>
            <button class="btn btn-outline-primary w-100" type="button" data-bs-toggle="modal" data-bs-target="#supportModal">
                <i class="fas fa-envelope me-2"></i>Send enquiry / complaint
            </button>
        </div>
    `;
    navMenu.appendChild(item);
}

function updateCommonUI(user) {
    // Replace "User" or "Log In" navbar text with User's Nickname or Name
    const userNavBtn = document.querySelector('a[href="profile.html"], a[href="login.html"]');
    if (userNavBtn) {
        userNavBtn.textContent = user.nickname || user.name;
        userNavBtn.setAttribute('href', 'profile.html');
    }
    
    // Keep authenticated actions outside the collapsible menu so they stay visible on mobile.
    const navCollapse = document.getElementById('navbarCollapse');
    if (navCollapse) {
        const navMenu = navCollapse.querySelector('.navbar-nav');
        const navbar = navCollapse.closest('.navbar');
        let accountNav = navCollapse.querySelector('#account-nav') || document.getElementById('account-nav');
        if (!accountNav) {
            accountNav = document.createElement('div');
            accountNav.id = 'account-nav';
            accountNav.className = 'd-flex align-items-center flex-nowrap pt-xl-0 ms-lg-3';
        }
        if (navbar && accountNav.parentElement !== navbar) navbar.appendChild(accountNav);

        addNotificationsButton(accountNav);

        if (navMenu) {
            // Add Admin link if user is admin
            if (user.is_admin && !document.getElementById('admin-nav-item')) {
                const adminLink = document.createElement('a');
                adminLink.className = 'nav-item nav-link text-warning';
                adminLink.id = 'admin-nav-item';
                adminLink.href = 'admin.html';
                adminLink.innerHTML = '<i class="fas fa-shield-alt me-1"></i>Admin';
                navMenu.appendChild(adminLink);
            }

            // Add Logout link
            if (!document.getElementById('logout-nav-item')) {
                const logoutLi = document.createElement('a');
                logoutLi.className = 'nav-item nav-link text-danger';
                logoutLi.id = 'logout-nav-item';
                logoutLi.href = '#';
                logoutLi.setAttribute('aria-label', 'Log out');
                logoutLi.title = 'Log out';
                logoutLi.innerHTML = '<i class="fas fa-sign-out-alt me-1" aria-hidden="true"></i><span>Logout</span>';
                logoutLi.addEventListener('click', (e) => {
                    e.preventDefault();
                    logoutUser();
                });
                accountNav.appendChild(logoutLi);
            }
        }
    }

    addMobileBottomNavigation(user);
}

function addMobileBottomNavigation(user) {
    if (document.getElementById('mobile-bottom-nav')) return;

    const currentPage = window.location.pathname.split('/').pop() || 'home.html';
    if (!['home.html', 'invest.html', 'invite.html', 'profile.html', 'admin.html'].includes(currentPage)) return;

    const isAdminPage = currentPage === 'admin.html' && user && user.is_admin;
    const links = isAdminPage ? [
        {
            target: '#users-pane', tabId: 'users-tab', label: 'User Accounts',
            icon: '<path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2z"/><circle cx="10" cy="7" r="4"/><path d="M20 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/>'
        },
        {
            target: '#deposits-pane', tabId: 'deposits-tab', label: 'Deposit Approvals',
            icon: '<path d="M12 3v18M17 7H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>'
        },
        {
            target: '#withdrawals-pane', tabId: 'withdrawals-tab', label: 'Withdrawal Approvals',
            icon: '<path d="M12 3v18M17 7H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/><path d="m4 7 3-3 3 3M20 17l-3 3-3-3"/>'
        },
        {
            target: '#support-pane', tabId: 'support-tab', label: 'Support Messages',
            icon: '<path d="M21 11.5a8.4 8.4 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.4 8.4 0 0 1-3.8-.9L3 21l1.9-5.7a8.4 8.4 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.4 8.4 0 0 1 3.8-.9h.5a8.5 8.5 0 0 1 8 8z"/>'
        },
        {
            target: '#security-pane', tabId: 'security-tab', label: 'Security',
            icon: '<path d="M12 3 20 6v5c0 5-3.4 8.2-8 10-4.6-1.8-8-5-8-10V6z"/><path d="m9 12 2 2 4-4"/>'
        }
    ] : [
        {
            href: 'home.html', label: 'Home', page: 'home.html',
            icon: '<path d="m3 10 9-7 9 7v10a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z"/><path d="M9 21v-6h6v6"/>'
        },
        {
            href: 'invest.html', label: 'Invest', page: 'invest.html',
            icon: '<path d="M3 3v18h18"/><path d="m7 14 4-4 4 3 6-7"/><path d="M17 6h4v4"/>'
        },
        {
            href: 'invite.html', label: 'Invite', page: 'invite.html',
            icon: '<circle cx="9" cy="8" r="3"/><path d="M3 20v-1a6 6 0 0 1 12 0v1z"/><path d="M16 5.2a3 3 0 0 1 0 5.6M18 14a5 5 0 0 1 3 4.6V20h-4"/>'
        },
        {
            href: 'profile.html', label: 'Settings', page: 'profile.html',
            icon: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9c.26.604.852.997 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"/>'
        }
    ];

    if (!isAdminPage && user && user.is_admin) {
        links.push({
            href: 'admin.html', label: 'Admin', page: 'admin.html',
            icon: '<path d="M12 3 20 6v5c0 5-3.4 8.2-8 10-4.6-1.8-8-5-8-10V6z"/><path d="m9 12 2 2 4-4"/>'
        });
    }

    const nav = document.createElement('nav');
    nav.id = 'mobile-bottom-nav';
    nav.className = `mobile-bottom-nav${isAdminPage ? ' nav mobile-bottom-nav--admin' : ''}`;
    nav.setAttribute('aria-label', 'Primary navigation');
    if (isAdminPage) nav.setAttribute('role', 'tablist');

    links.forEach(link => {
        const anchor = document.createElement(isAdminPage ? 'button' : 'a');
        anchor.className = `mobile-bottom-nav__link${isAdminPage ? ' nav-link' : ''}`;
        if (isAdminPage) {
            const sourceTab = document.getElementById(link.tabId);
            anchor.type = 'button';
            anchor.dataset.bsToggle = 'tab';
            anchor.dataset.bsTarget = link.target;
            anchor.setAttribute('role', 'tab');
            anchor.setAttribute('aria-controls', link.target.slice(1));
            anchor.setAttribute('aria-selected', String(Boolean(sourceTab && sourceTab.classList.contains('active'))));
            if (sourceTab && sourceTab.classList.contains('active')) anchor.classList.add('is-active');
        } else {
            anchor.href = link.href;
            if (currentPage === link.page) {
                anchor.classList.add('is-active');
                anchor.setAttribute('aria-current', 'page');
            }
        }
        anchor.innerHTML = `<svg class="mobile-bottom-nav__icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${link.icon}</svg><span class="mobile-bottom-nav__label">${link.label}</span>`;
        nav.appendChild(anchor);
    });

    document.body.classList.add('has-mobile-bottom-nav');
    if (isAdminPage) {
        document.body.classList.add('has-admin-mobile-bottom-nav');
        document.addEventListener('shown.bs.tab', event => {
            const activeTarget = event.target.getAttribute('data-bs-target');
            nav.querySelectorAll('.mobile-bottom-nav__link').forEach(tab => {
                const isActive = tab.dataset.bsTarget === activeTarget;
                tab.classList.toggle('is-active', isActive);
                tab.setAttribute('aria-selected', String(isActive));
            });
        });
    }
    document.body.appendChild(nav);
}

function addNotificationsButton(accountNav) {
    if (document.getElementById('notifications-nav-item')) return;

    const item = document.createElement('div');
    item.id = 'notifications-nav-item';
    item.className = 'dropdown ms-2 notifications-nav-item';
    item.innerHTML = `
        <button class="btn btn-info btn-md-square position-relative rounded-circle text-white ui-hit-target" type="button" id="notifications-toggle" data-bs-toggle="dropdown" data-bs-auto-close="outside" aria-expanded="false" aria-label="Notifications" style="width: 44px; height: 44px; padding: 0;">
            <i class="fas fa-bell icon-crossfade"></i>
            <span id="notifications-count" class="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger d-none">0</span>
        </button>
        <div id="notifications-menu" class="dropdown-menu dropdown-menu-end shadow border-0 p-0" aria-labelledby="notifications-toggle" style="min-width: 340px; max-width: 92vw;">
            <div class="px-3 py-2 border-bottom d-flex justify-content-between align-items-center gap-2 bg-light rounded-top">
                <span class="fw-bold text-secondary">Notifications</span>
                <div class="d-flex align-items-center gap-1">
                    <button type="button" id="push-notifications-toggle" class="btn btn-sm btn-outline-primary rounded-pill px-2 py-1" title="Toggle push alerts">
                        <i class="fas fa-bell-slash icon-crossfade me-1"></i><span>Push Off</span>
                    </button>
                    <button type="button" id="mark-all-notifications-read" class="btn btn-sm btn-link text-decoration-none p-1">Mark all read</button>
                </div>
            </div>
            <div id="notifications-list" class="overflow-auto" style="max-height: 360px;">
                <span class="text-muted d-block p-3 text-center">Loading notifications...</span>
            </div>
        </div>
    `;
    accountNav.insertBefore(item, accountNav.firstChild);

    registerPushServiceWorker();
    updatePushToggleButton();

    item.querySelector('#notifications-toggle').addEventListener('click', loadNotifications);
    item.querySelector('#push-notifications-toggle').addEventListener('click', togglePushNotifications);
    item.querySelector('#mark-all-notifications-read').addEventListener('click', markAllNotificationsRead);

    loadNotifications();
    if (!window.__notificationPollTimer) {
        const pollMs = localStorage.getItem('sht_low_data') === 'true' ? 120000 : 25000;
        window.__notificationPollTimer = setInterval(loadNotifications, pollMs);
    }
}

let lastKnownNotificationIds = null;

function isPushEnabled() {
    return typeof Notification !== 'undefined' &&
        Notification.permission === 'granted' &&
        localStorage.getItem('sht_push_enabled') !== 'false';
}

function registerPushServiceWorker() {
    if ('serviceWorker' in navigator) {
        navigator.serviceWorker.register('/sw.js').catch(() => {});
    }
}

function updatePushToggleButton() {
    const btn = document.getElementById('push-notifications-toggle');
    if (!btn) return;
    const enabled = isPushEnabled();
    btn.className = `btn btn-sm rounded-pill px-2 py-1 ${enabled ? 'btn-success' : 'btn-outline-primary'}`;
    btn.innerHTML = enabled
        ? '<i class="fas fa-bell icon-crossfade me-1"></i><span>Push On</span>'
        : '<i class="fas fa-bell-slash icon-crossfade me-1"></i><span>Enable Push</span>';
}

async function togglePushNotifications() {
    if (typeof Notification === 'undefined') {
        if (window.showToast) showToast('Push notifications are not supported in this browser.', 'warning');
        return;
    }

    if (isPushEnabled()) {
        localStorage.setItem('sht_push_enabled', 'false');
        updatePushToggleButton();
        if (window.showToast) showToast('Push alerts paused.', 'info');
        return;
    }

    let permission = Notification.permission;
    if (permission === 'default') {
        permission = await Notification.requestPermission();
    }

    if (permission === 'granted') {
        localStorage.setItem('sht_push_enabled', 'true');
        updatePushToggleButton();
        if (window.showToast) showToast('Push notifications enabled!', 'success');
        dispatchBrowserPush('Side Hustle Trader', 'Real-time push alerts are now active for your Market Calls and account updates.');
    } else {
        if (window.showToast) showToast('Browser notification permission was denied. Enable it in your site settings.', 'warning');
    }
}

function isInQuietHours() {
    if (localStorage.getItem('sht_quiet_enabled') !== 'true') return false;
    const start = localStorage.getItem('sht_quiet_start') || '22:00';
    const end = localStorage.getItem('sht_quiet_end') || '07:00';
    const now = new Date();
    const cur = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
    return start <= end ? (cur >= start && cur <= end) : (cur >= start || cur <= end);
}

async function dispatchBrowserPush(title, body) {
    if (!isPushEnabled() || isInQuietHours()) return;
    window.playAppAlertSound();
    window.triggerAppHaptic(30);
    try {
        if ('serviceWorker' in navigator) {
            const reg = await navigator.serviceWorker.getRegistration();
            if (reg && reg.showNotification) {
                await reg.showNotification(title, {
                    body,
                    icon: '/img/icon.png',
                    badge: '/img/icon.png',
                    data: { url: '/home.html' }
                });
                return;
            }
        }
        new Notification(title, { body, icon: '/img/icon.png' });
    } catch (err) {
        // Silent fallback if browser blocks background notification
    }
}

function loadNotifications() {
    fetch('/api/notifications')
        .then(res => res.json())
        .then(data => {
            if (!data.success) return;

            const count = document.getElementById('notifications-count');
            const list = document.getElementById('notifications-list');
            if (!count || !list) return;

            // Fire browser push for newly arrived unread notifications after initial load
            const currentIds = new Set(data.notifications.map(n => n.id));
            if (lastKnownNotificationIds !== null) {
                data.notifications
                    .filter(n => !n.is_read && !lastKnownNotificationIds.has(n.id))
                    .slice(0, 3)
                    .forEach(n => dispatchBrowserPush(n.title, n.message));
            }
            lastKnownNotificationIds = currentIds;

            count.textContent = data.unread_count;
            count.classList.toggle('d-none', data.unread_count === 0);
            list.replaceChildren();

            if (data.notifications.length === 0) {
                const empty = document.createElement('div');
                empty.className = 'text-muted text-center py-3';
                empty.textContent = 'No notifications yet.';
                list.appendChild(empty);
                return;
            }

            data.notifications.forEach(notification => {
                const entry = document.createElement('button');
                entry.type = 'button';

                const lowerTitle = notification.title.toLowerCase();
                let statusClass = 'status-default';

                if (lowerTitle.includes('rejected')) {
                    statusClass = 'status-rejected';
                } else if (lowerTitle.includes('approved') || lowerTitle.includes('success') || lowerTitle.includes('won') || lowerTitle.includes('activated')) {
                    statusClass = 'status-approved';
                } else if (lowerTitle.includes('support') || lowerTitle.includes('update') || lowerTitle.includes('security')) {
                    statusClass = 'status-support';
                }

                entry.className = `dropdown-item text-wrap notification-item expandable-item ${statusClass} ${notification.is_read ? '' : 'unread-highlight'}`;
                entry.addEventListener('click', () => {
                    entry.classList.toggle('is-expanded');
                    if (!notification.is_read) {
                        markNotificationRead(notification.id);
                    }
                });

                const title = document.createElement('strong');
                title.className = 'd-block text-dark';
                title.textContent = notification.title;

                const message = document.createElement('span');
                message.className = 'd-block small text-muted mt-1 notification-msg-body';
                message.textContent = notification.message;

                const date = document.createElement('small');
                date.className = 'd-block text-secondary mt-1';
                date.textContent = new Date(notification.date_created).toLocaleString();

                entry.append(title, message, date);
                list.appendChild(entry);
            });
        })
        .catch(err => console.error('Error loading notifications:', err));
}

function markAllNotificationsRead() {
    fetch('/api/notifications/read-all', { method: 'POST' })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                loadNotifications();
                if (window.showToast) showToast('All notifications marked as read.', 'success');
            }
        })
        .catch(err => console.error('Error marking all notifications as read:', err));
}

function markNotificationRead(notificationId) {
    fetch(`/api/notifications/${notificationId}/read`, { method: 'POST' })
        .then(res => res.json())
        .then(data => {
            if (data.success) loadNotifications();
        })
        .catch(err => console.error('Error marking notification as read:', err));
}

function logoutUser() {
    fetch('/api/auth/logout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' }
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            window.location.href = '/index.html';
        }
    })
    .catch(err => console.error('Logout error:', err));
}

// Make globally available
window.logoutUser = logoutUser;

// Instant tactile pulse feedback on button clicks (Doherty threshold + Pulse to confirm)
document.addEventListener('click', (event) => {
    const btn = event.target.closest('.btn');
    if (!btn || btn.disabled) return;
    btn.classList.remove('btn-pulse-confirm');
    void btn.offsetWidth;
    btn.classList.add('btn-pulse-confirm');
    window.triggerAppHaptic(12);
});
