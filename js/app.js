// Common client-side script for Side Hustle Trader
document.addEventListener('DOMContentLoaded', () => {
    addSupportModal();
    addContactMenu();

    // Check if we are on a login/landing page, if so we don't force auth
    const path = window.location.pathname;
    const isPublicPage = path.endsWith('login.html') || path.endsWith('index.html') || path.endsWith('about.html') || path.endsWith('contact.html') || path.endsWith('service.html') || path.endsWith('team.html') || path.endsWith('testimonial.html') || path === '/' || path === '';
    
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
            href: 'profile.html', label: 'Profile', page: 'profile.html',
            icon: '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'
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
        <button class="btn btn-info btn-md-square position-relative rounded-circle text-white" type="button" id="notifications-toggle" data-bs-toggle="dropdown" aria-expanded="false" aria-label="Notifications" style="width: 42px; height: 42px; padding: 0;">
            <i class="fas fa-bell"></i>
            <span id="notifications-count" class="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger d-none">0</span>
        </button>
        <div id="notifications-menu" class="dropdown-menu dropdown-menu-end shadow border-0" aria-labelledby="notifications-toggle">
            <div class="px-3 py-2 border-bottom fw-bold text-secondary">Notifications</div>
            <div id="notifications-list" class="overflow-auto" style="max-height: 350px;">
                <span class="text-muted d-block p-3 text-center">Loading notifications...</span>
            </div>
        </div>
    `;
    accountNav.insertBefore(item, accountNav.firstChild);

    item.querySelector('#notifications-toggle').addEventListener('click', loadNotifications);
    loadNotifications();
}

function loadNotifications() {
    fetch('/api/notifications')
        .then(res => res.json())
        .then(data => {
            if (!data.success) return;

            const count = document.getElementById('notifications-count');
            const list = document.getElementById('notifications-list');
            if (!count || !list) return;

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
                
                // --- NEW: Sift for titles to assign matching layout classes ---
                const lowerTitle = notification.title.toLowerCase();
                let statusClass = 'status-default';
                
                if (lowerTitle.includes('rejected')) {
                    statusClass = 'status-rejected';
                } else if (lowerTitle.includes('approved') || lowerTitle.includes('success')) {
                    statusClass = 'status-approved';
                } else if (lowerTitle.includes('support') || lowerTitle.includes('update')) {
                    statusClass = 'status-support';
                }

                // Updated classes: added 'notification-item' and our context colors
                entry.className = `dropdown-item text-wrap notification-item ${statusClass} ${notification.is_read ? '' : 'unread-highlight'}`;
                entry.addEventListener('click', () => markNotificationRead(notification.id));

                const title = document.createElement('strong');
                title.className = 'd-block text-dark'; // Clear text hierarchy
                title.textContent = notification.title;
                
                const message = document.createElement('span');
                message.className = 'd-block small text-muted mt-1';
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
