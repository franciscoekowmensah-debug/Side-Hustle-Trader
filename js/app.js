// Common client-side script for Side Hustle Trader
document.addEventListener('DOMContentLoaded', () => {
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
        <button class="btn btn-primary btn-md-square position-relative" type="button" id="notifications-toggle" data-bs-toggle="dropdown" aria-expanded="false" aria-label="Notifications">
            <i class="fas fa-bell"></i>
            <span id="notifications-count" class="position-absolute top-0 start-100 translate-middle badge rounded-pill bg-danger d-none">0</span>
        </button>
        <div id="notifications-menu" class="dropdown-menu dropdown-menu-end p-0" aria-labelledby="notifications-toggle">
            <div class="px-3 py-2 border-bottom fw-bold">Notifications</div>
            <div id="notifications-list" class="p-2"><span class="text-muted">Loading notifications...</span></div>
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
                entry.className = `dropdown-item text-wrap py-2 ${notification.is_read ? '' : 'bg-light'}`;
                entry.addEventListener('click', () => markNotificationRead(notification.id));

                const title = document.createElement('strong');
                title.className = 'd-block';
                title.textContent = notification.title;
                const message = document.createElement('span');
                message.className = 'd-block small text-muted';
                message.textContent = notification.message;
                const date = document.createElement('small');
                date.className = 'd-block text-muted mt-1';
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
