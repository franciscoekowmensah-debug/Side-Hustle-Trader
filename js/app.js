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
    
    // Check if we should add an Admin and Logout link/button to the nav menu
    const navCollapse = document.getElementById('navbarCollapse');
    if (navCollapse) {
        const navMenu = navCollapse.querySelector('.navbar-nav');
        let accountNav = navCollapse.querySelector('#account-nav');
        if (!accountNav) {
            accountNav = document.createElement('div');
            accountNav.id = 'account-nav';
            accountNav.className = 'd-flex align-items-center flex-nowrap pt-xl-0 ms-lg-3';
            navCollapse.appendChild(accountNav);
        }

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
                logoutLi.innerHTML = '<i class="fas fa-sign-out-alt me-1"></i>Logout';
                logoutLi.addEventListener('click', (e) => {
                    e.preventDefault();
                    logoutUser();
                });
                accountNav.appendChild(logoutLi);
            }
        }
    }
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
