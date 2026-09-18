function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

document.addEventListener('DOMContentLoaded', () => {
    // Hide spinner once loaded
    const spinner = document.getElementById('spinner');
    if (spinner) {
        spinner.classList.remove('show');
    }

    // Verify Admin Status
    fetch('/api/admin/check')
        .then(res => {
            if (!res.ok) {
                window.location.href = '/home.html';
            }
            return res.json();
        })
        .then(data => {
            if (data.success) {
                loadDashboardData();
            }
        })
        .catch(err => {
            console.error(err);
            window.location.href = '/home.html';
        });

    // Handle Change Password Form
    const changePasswordForm = document.getElementById('change-password-form');
    if (changePasswordForm) {
        changePasswordForm.addEventListener('submit', (e) => {
            e.preventDefault();
            const current_password = document.getElementById('current-password').value;
            const new_password = document.getElementById('new-password').value;
            const confirm_password = document.getElementById('confirm-password').value;

            if (new_password !== confirm_password) {
                showToast('New passwords do not match.', 'warning');
                return;
            }

            fetch('/api/profile/change-password', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ current_password, new_password })
            })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    showToast('Password changed successfully!', 'success');
                    changePasswordForm.reset();
                } else {
                    showToast(data.error || 'Failed to update password.', 'error');
                }
            })
            .catch(err => {
                console.error(err);
                showToast('Error updating password.', 'error');
            });
        });
    }

    const clearSupportMessagesButton = document.getElementById('clear-support-messages-btn');
    if (clearSupportMessagesButton) {
        clearSupportMessagesButton.addEventListener('click', clearSupportMessages);
    }

    const notificationForm = document.getElementById('admin-notification-form');
    const notificationRecipient = document.getElementById('admin-notification-recipient');
    if (notificationForm && notificationRecipient) {
        notificationRecipient.addEventListener('change', updateNotificationRecipientVisibility);
        notificationForm.addEventListener('submit', sendAdminNotification);
        updateNotificationRecipientVisibility();
    }
});

function loadDashboardData() {
    loadUsers();
    loadDeposits();
    loadWithdrawals();
    loadSupportMessages();
}

function loadSupportMessages() {
    const tableBody = document.getElementById('support-messages-table-body');
    if (!tableBody) return;

    fetch('/api/admin/support')
        .then(res => res.json())
        .then(data => {
            if (!data.success) {
                tableBody.innerHTML = `<tr><td colspan="8" class="text-center text-danger">Failed to load support messages: ${escapeHtml(data.error)}</td></tr>`;
                return;
            }

            const messages = data.messages || [];
            const newMessages = messages.filter(msg => msg.status === 'new').length;
            document.getElementById('stat-new-support-messages').innerText = newMessages;
            
            if (messages.length === 0) {
                tableBody.innerHTML = '<tr><td colspan="8" class="text-center">No support messages yet.</td></tr>';
                const detail = document.getElementById('support-message-detail');
                if (detail) detail.innerHTML = '<p class="text-muted mb-0">No message selected yet.</p>';
                return;
            }

            tableBody.innerHTML = messages.map(message => {
                const statusClass = message.status === 'replied' ? 'bg-success' : 'bg-warning text-dark';
                return `
                    <tr>
                        <td>#${message.id}</td>
                        <td>${escapeHtml(message.sender_name)}</td>
                        <td>${escapeHtml(message.sender_email)}</td>
                        <td><span class="badge bg-secondary text-capitalize">${escapeHtml(message.category || 'enquiry')}</span></td>
                        <td>${escapeHtml((message.subject || 'General enquiry').slice(0, 28))}${((message.subject || 'General enquiry').length > 28 ? '...' : '')}</td>
                        <td>${new Date(message.created_at).toLocaleString()}</td>
                        <td><span class="badge ${statusClass}">${message.status || 'new'}</span></td>
                        <td class="text-end"><button class="btn btn-sm btn-primary" onclick="viewSupportMessage(${message.id})">Reply</button></td>
                    </tr>
                `;
            }).join('');
        })
        .catch(err => {
            console.error(err);
            tableBody.innerHTML = '<tr><td colspan="8" class="text-center text-danger">Error retrieving support messages.</td></tr>';
        });
}

function clearSupportMessages() {
    confirmDialog('Clear all complaints and support messages? This action cannot be undone.').then(confirmed => {
        if (!confirmed) return;

        fetch('/api/admin/support', { method: 'DELETE' })
            .then(res => res.json())
            .then(data => {
                if (!data.success) {
                    showToast(data.error || 'Failed to clear complaints.', 'error');
                    return;
                }

                showToast(`${data.deleted || 0} complaint(s) cleared.`, 'success');
                const detail = document.getElementById('support-message-detail');
                if (detail) detail.innerHTML = '<p class="text-muted mb-0">No message selected yet.</p>';
                loadSupportMessages();
            })
            .catch(err => {
                console.error(err);
                showToast('Error clearing complaints.', 'error');
            });
    });
}

function viewSupportMessage(messageId) {
    fetch('/api/admin/support')
        .then(res => res.json())
        .then(data => {
            if (!data.success || !data.messages) return;
            const message = data.messages.find(entry => Number(entry.id) === Number(messageId));
            if (!message) return;

            const detail = document.getElementById('support-message-detail');
            if (!detail) return;

            const existingReply = message.reply ? `
                <div class="alert alert-light border mt-3">
                    <h6 class="fw-bold mb-2">Existing Admin Reply</h6>
                    <p class="mb-0">${escapeHtml(message.reply)}</p>
                </div>
            ` : '';

            detail.innerHTML = `
                <div class="mb-3">
                    <small class="text-uppercase text-muted">${escapeHtml(message.category || 'enquiry')}</small>
                    <h6 class="fw-bold mt-1 mb-0">${escapeHtml(message.subject || 'General enquiry')}</h6>
                </div>
                <div class="mb-3 small text-muted">
                    <div><strong>From:</strong> ${escapeHtml(message.sender_name)} (${escapeHtml(message.sender_email)})</div>
                    <div><strong>Submitted:</strong> ${new Date(message.created_at).toLocaleString()}</div>
                    <div><strong>Status:</strong> ${escapeHtml(message.status || 'new')}</div>
                </div>
                <div class="border rounded p-3 bg-light mb-3">
                    <p class="mb-0">${escapeHtml(message.message)}</p>
                </div>
                ${existingReply}
                <label for="support-reply-${message.id}" class="form-label fw-bold">Send reply</label>
                <textarea id="support-reply-${message.id}" class="form-control" rows="5" placeholder="Write a reply back to this user..."></textarea>
                <button class="btn btn-primary mt-3 w-100" onclick="sendSupportReply(${Number(message.id)})">Send Reply</button>
            `;
        })
        .catch(err => console.error(err));
}

function sendSupportReply(messageId) {
    const textarea = document.getElementById(`support-reply-${messageId}`);
    if (!textarea) return;

    const reply = textarea.value.trim();
    if (!reply) {
        showToast('Reply message cannot be empty.', 'warning');
        return;
    }

    fetch(`/api/admin/support/${messageId}/reply`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ reply })
    })
    .then(res => res.json())
    .then(data => {
        if (!data.success) {
            showToast(data.error || 'Failed to send reply.', 'error');
            return;
        }

        showToast('Reply sent successfully.', 'success');
        loadSupportMessages();
        viewSupportMessage(messageId);
    })
    .catch(err => {
        console.error(err);
        showToast('Error sending reply.', 'error');
    });
}

window.viewSupportMessage = viewSupportMessage;
window.sendSupportReply = sendSupportReply;
window.clearSupportMessages = clearSupportMessages;

function loadWithdrawals() {
    const pendingTableBody = document.getElementById('pending-withdrawals-table-body');
    const completedTableBody = document.getElementById('completed-withdrawals-table-body');
    if (!pendingTableBody || !completedTableBody) return;
    fetch('/api/admin/withdrawals')
        .then(res => res.json())
        .then(data => {
            if (!data.success) {
                pendingTableBody.innerHTML = `<tr><td colspan="8" class="text-center text-danger">Failed to load withdrawals: ${escapeHtml(data.error)}</td></tr>`;
                completedTableBody.innerHTML = `<tr><td colspan="7" class="text-center text-danger">Failed to load withdrawals: ${escapeHtml(data.error)}</td></tr>`;
                return;
            }
            const pending = data.withdrawals.filter(withdrawal => withdrawal.status === 'pending');
            const completed = data.withdrawals.filter(withdrawal => withdrawal.status === 'completed');
            document.getElementById('stat-pending-withdrawals').innerText = pending.length;
            document.getElementById('stat-completed-withdrawals').innerText = completed.length;
            pendingTableBody.innerHTML = pending.length ? pending.map(withdrawal => withdrawalRow(withdrawal, true)).join('') : '<tr><td colspan="8" class="text-center">No pending withdrawal approvals.</td></tr>';
            completedTableBody.innerHTML = completed.length ? completed.map(withdrawal => withdrawalRow(withdrawal, false)).join('') : '<tr><td colspan="7" class="text-center">No completed withdrawals.</td></tr>';
        })
        .catch(err => {
            console.error(err);
            pendingTableBody.innerHTML = '<tr><td colspan="8" class="text-center text-danger">Error retrieving withdrawal list.</td></tr>';
            completedTableBody.innerHTML = '<tr><td colspan="7" class="text-center text-danger">Error retrieving withdrawal list.</td></tr>';
        });
}

function withdrawalRow(withdrawal, pending) {
    const status = pending ? '<span class="badge bg-warning text-dark">Pending</span>' : '<span class="badge bg-success">Approved</span>';
    const actions = pending ? `<td class="text-end"><button class="btn btn-sm btn-success me-1" onclick="approveWithdrawal(${withdrawal.id})"><i class="fa fa-check"></i> Approve</button><button class="btn btn-sm btn-danger" onclick="rejectWithdrawal(${withdrawal.id})"><i class="fa fa-times"></i> Reject</button></td>` : '';
    const destination = withdrawal.payment_type === 'mobile_money'
        ? `Mobile Money: ${escapeHtml(withdrawal.recipient_phone || withdrawal.wallet_address)}${withdrawal.recipient_name ? ` (${escapeHtml(withdrawal.recipient_name)})` : ''}`
        : `Crypto: ${escapeHtml(withdrawal.wallet_address)}`;
    return `<tr><td>#${Number(withdrawal.id)}</td><td>${escapeHtml(withdrawal.user_name)}</td><td>${escapeHtml(withdrawal.user_email)}</td><td>$${Number(withdrawal.amount).toFixed(2)}</td><td>${destination}</td><td>${escapeHtml(new Date(withdrawal.date_created).toLocaleString())}</td><td>${status}</td>${actions}</tr>`;
}

function loadUsers() {
    const tableBody = document.getElementById('users-table-body');
    fetch('/api/admin/users')
        .then(res => res.json())
        .then(data => {
            if (!data.success) {
                tableBody.innerHTML = `<tr><td colspan="8" class="text-center text-danger">Failed to load users: ${escapeHtml(data.error)}</td></tr>`;
                return;
            }

            const users = data.users;
            document.getElementById('stat-total-users').innerText = users.length;
            populateNotificationUsers(users);

            if (users.length === 0) {
                tableBody.innerHTML = `<tr><td colspan="8" class="text-center">No registered users found.</td></tr>`;
                return;
            }

            let html = '';
            users.forEach(user => {
                const roleBadge = user.is_admin 
                    ? `<span class="badge bg-danger">Admin</span>` 
                    : `<span class="badge bg-secondary">User</span>`;
                
                html += `
                    <tr>
                        <td><strong>#${escapeHtml(user.id)}</strong></td>
                        <td>${escapeHtml(user.name)}</td>
                        <td>${escapeHtml(user.email)}</td>
                        <td>$${user.balance.toFixed(2)}</td>
                        <td>$${user.earnings.toFixed(2)}</td>
                        <td>${user.invites_count}</td>
                        <td>${roleBadge}</td>
                        <td class="text-end">
                            <button class="btn btn-sm btn-info text-white me-1" onclick="viewUserDetails(${escapeHtml(JSON.stringify(String(user.id)))})">
                                <i class="fa fa-eye"></i> Details
                            </button>
                            <button class="btn btn-sm btn-danger" onclick="deleteUserAccount(${escapeHtml(JSON.stringify(String(user.id)))}, ${escapeHtml(JSON.stringify(String(user.name)))})">
                                <i class="fa fa-trash"></i> Delete
                            </button>
                        </td>
                    </tr>
                `;
            });
            tableBody.innerHTML = html;
        })
        .catch(err => {
            console.error(err);
            tableBody.innerHTML = `<tr><td colspan="8" class="text-center text-danger">Error retrieving user list.</td></tr>`;
        });
}

function populateNotificationUsers(users) {
    const select = document.getElementById('admin-notification-user');
    if (!select) return;

    select.innerHTML = '<option value="">Select a user</option>';
    users.filter(user => !user.is_admin).forEach(user => {
        const option = document.createElement('option');
        option.value = user.id;
        option.textContent = `${user.name} (${user.email})`;
        select.appendChild(option);
    });
}

function updateNotificationRecipientVisibility() {
    const recipient = document.getElementById('admin-notification-recipient');
    const userGroup = document.getElementById('admin-notification-user-group');
    const userSelect = document.getElementById('admin-notification-user');
    if (!recipient || !userGroup || !userSelect) return;

    const isIndividual = recipient.value === 'user';
    userGroup.hidden = !isIndividual;
    userSelect.required = isIndividual;
    if (!isIndividual) userSelect.value = '';
}

function sendAdminNotification(event) {
    event.preventDefault();

    const form = event.currentTarget;
    const submitButton = document.getElementById('admin-notification-submit');
    const recipient = document.getElementById('admin-notification-recipient').value;
    const userId = document.getElementById('admin-notification-user').value;
    const title = document.getElementById('admin-notification-title').value.trim();
    const message = document.getElementById('admin-notification-message').value.trim();

    if (recipient === 'user' && !userId) {
        showToast('Select a user to receive the message.', 'warning');
        return;
    }
    if (!title || !message) {
        showToast('A title and message are required.', 'warning');
        return;
    }

    submitButton.disabled = true;
    fetch('/api/admin/notifications', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ recipient, user_id: userId, title, message })
    })
        .then(res => res.json())
        .then(data => {
            if (!data.success) {
                showToast(data.error || 'Failed to send message.', 'error');
                return;
            }

            showToast(data.message, 'success');
            form.reset();
            updateNotificationRecipientVisibility();
        })
        .catch(err => {
            console.error(err);
            showToast('Error sending message.', 'error');
        })
        .finally(() => {
            submitButton.disabled = false;
        });
}

function loadDeposits() {
    const tableBody = document.getElementById('deposits-table-body');
    fetch('/api/admin/deposits')
        .then(res => res.json())
        .then(data => {
            if (!data.success) {
                tableBody.innerHTML = `<tr><td colspan="9" class="text-center text-danger">Failed to load deposits: ${escapeHtml(data.error)}</td></tr>`;
                return;
            }

            const deposits = data.deposits;
            const pendingCount = deposits.filter(d => d.status === 'pending').length;
            const completedCount = deposits.filter(d => d.status === 'completed').length;

            document.getElementById('stat-pending-deposits').innerText = pendingCount;
            document.getElementById('stat-completed-deposits').innerText = completedCount;

            if (deposits.length === 0) {
                tableBody.innerHTML = `<tr><td colspan="9" class="text-center">No deposit transactions found.</td></tr>`;
                return;
            }

            let html = '';
            deposits.forEach(deposit => {
                let statusBadge = '';
                let actionButtons = '';

                if (deposit.status === 'pending') {
                    statusBadge = `<span class="badge bg-warning text-dark">Pending</span>`;
                    actionButtons = `
                        <button class="btn btn-sm btn-success text-white me-1" onclick="approveDeposit(${deposit.id})">
                            <i class="fa fa-check"></i> Approve
                        </button>
                        <button class="btn btn-sm btn-danger" onclick="rejectDeposit(${deposit.id})">
                            <i class="fa fa-times"></i> Reject
                        </button>
                    `;
                } else if (deposit.status === 'completed') {
                    statusBadge = `<span class="badge bg-success">Approved</span>`;
                    actionButtons = `<span class="text-muted">Approved</span>`;
                } else {
                    statusBadge = `<span class="badge bg-danger">Rejected</span>`;
                    actionButtons = `<span class="text-muted">Rejected</span>`;
                }

                const formattedDate = new Date(deposit.date_created).toLocaleString();
                const proof = deposit.proof_filename
                    ? `<a class="btn btn-sm btn-outline-primary" href="/api/admin/deposits/${Number(deposit.id)}/proof" target="_blank" rel="noopener"><i class="fa fa-image"></i> View</a>`
                    : '<span class="text-muted">Not provided</span>';

                html += `
                    <tr>
                        <td><strong>#${Number(deposit.id)}</strong></td>
                        <td>${escapeHtml(deposit.user_name)}</td>
                        <td>${escapeHtml(deposit.user_email)}</td>
                        <td><strong>$${deposit.amount.toFixed(2)}</strong></td>
                        <td>${escapeHtml(deposit.payment_type === 'mobile_money' ? `Mobile Money: ${deposit.mobile_money_number || 'Ghana agent'}` : `Crypto: ${deposit.wallet_address}`)}</td>
                        <td>${proof}</td>
                        <td>${escapeHtml(formattedDate)}</td>
                        <td>${statusBadge}</td>
                        <td class="text-end">${actionButtons}</td>
                    </tr>
                `;
            });
            tableBody.innerHTML = html;
        })
        .catch(err => {
            console.error(err);
            tableBody.innerHTML = `<tr><td colspan="8" class="text-center text-danger">Error retrieving deposit list.</td></tr>`;
        });
}

function viewUserDetails(userId) {
    const modalBody = document.getElementById('user-details-modal-body');
    modalBody.innerHTML = `
        <div class="text-center py-4">
            <div class="spinner-border text-primary" role="status"></div>
            <p class="mt-2">Fetching user details...</p>
        </div>
    `;

    const myModal = new bootstrap.Modal(document.getElementById('userDetailsModal'));
    myModal.show();

    fetch(`/api/admin/users/${userId}`)
        .then(res => res.json())
        .then(data => {
            if (!data.success) {
                modalBody.innerHTML = `<div class="alert alert-danger">Error: ${escapeHtml(data.error)}</div>`;
                return;
            }

            const user = data.user;
            
            // Format arrays
            const paymentMethodsHtml = user.payment_methods.length === 0 
                ? '<p class="text-muted">No saved payment methods.</p>' 
                : `<ul class="list-group">
                    ${user.payment_methods.map(m => `
                        <li class="list-group-item d-flex justify-content-between align-items-center">
                            <span><strong>${escapeHtml(m.method_type).toUpperCase()}</strong>: ${escapeHtml(m.provider)} - Acc: ${escapeHtml(m.account_number)} (${escapeHtml(m.account_name)})</span>
                        </li>
                    `).join('')}
                   </ul>`;

            const investmentsHtml = user.investments.length === 0 
                ? '<p class="text-muted">No investments made.</p>' 
                : `<ul class="list-group">
                    ${user.investments.map(i => `
                        <li class="list-group-item d-flex justify-content-between align-items-center">
                                <span><strong>${escapeHtml(i.plan_name)}</strong> - Amount: $${Number(i.amount).toFixed(2)} (Yield: $${Number(i.daily_return).toFixed(2)}/day)</span>
                            <span class="badge bg-primary rounded-pill">${new Date(i.date_created).toLocaleDateString()}</span>
                        </li>
                    `).join('')}
                   </ul>`;

            const withdrawalsHtml = user.withdrawals.length === 0 
                ? '<p class="text-muted">No withdrawal requests.</p>' 
                : `<ul class="list-group">
                    ${user.withdrawals.map(w => `
                        <li class="list-group-item d-flex justify-content-between align-items-center">
                            <span>Amount: $${Number(w.amount).toFixed(2)} - Status: <strong>${escapeHtml(w.status)}</strong></span>
                            <span class="badge bg-secondary rounded-pill">${new Date(w.date_created).toLocaleDateString()}</span>
                        </li>
                    `).join('')}
                   </ul>`;

            modalBody.innerHTML = `
                <div class="row g-3">
                    <div class="col-md-6">
                        <h6>Basic Details</h6>
                        <table class="table table-bordered">
                            <tr><th>Full Name</th><td>${escapeHtml([user.first_name, user.last_name].filter(Boolean).join(' ') || user.name)}</td></tr>
                            <tr><th>Username</th><td>${escapeHtml(user.name)}</td></tr>
                            <tr><th>Email</th><td>${escapeHtml(user.email)}</td></tr>
                            <tr><th>Nickname</th><td>${escapeHtml(user.nickname || '-')}</td></tr>
                            <tr><th>Phone</th><td>${escapeHtml(user.phone || '-')}</td></tr>
                            <tr><th>Country</th><td>${escapeHtml(user.country || '-')}</td></tr>
                            <tr><th>DOB</th><td>${escapeHtml(user.dob || '-')}</td></tr>
                            <tr><th>Tier Level</th><td>${escapeHtml(user.tier_level)}</td></tr>
                        </table>
                    </div>
                    <div class="col-md-6">
                        <h6>Financial Summary</h6>
                        <table class="table table-bordered">
                            <tr><th>Current Balance</th><td><strong>$${user.balance.toFixed(2)}</strong></td></tr>
                            <tr><th>Total Earnings</th><td>$${user.earnings.toFixed(2)}</td></tr>
                            <tr><th>Invites Count</th><td>${user.invites_count}</td></tr>
                        </table>
                        
                        <h6 class="mt-4">Payment Options</h6>
                        ${paymentMethodsHtml}
                    </div>
                    <div class="col-12 mt-3">
                        <hr>
                        <h6>Investments History</h6>
                        ${investmentsHtml}
                        
                        <h6 class="mt-4">Withdrawals History</h6>
                        ${withdrawalsHtml}
                    </div>
                </div>
            `;
        })
        .catch(err => {
            console.error(err);
            modalBody.innerHTML = `<div class="alert alert-danger">Failed to load user info.</div>`;
        });
}

function deleteUserAccount(userId, userName) {
    confirmDialog(`Are you absolutely sure you want to delete the account for "${userName}"? This action cannot be undone!`).then(confirmed => {
        if (!confirmed) return;
        fetch(`/api/admin/users/${userId}`, { method: 'DELETE' })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    showToast(data.message, 'success');
                    loadDashboardData();
                } else {
                    showToast(data.error || 'Failed to delete account.', 'error');
                }
            })
            .catch(err => {
                console.error(err);
                showToast('Error deleting account.', 'error');
            });
    });
}

function approveDeposit(depositId) {
    confirmDialog('Approve this deposit request? This will credit the user\'s balance.').then(confirmed => {
        if (!confirmed) return;
        fetch(`/api/admin/deposits/approve/${depositId}`, { method: 'POST' })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    showToast(data.message, 'success');
                    loadDashboardData();
                } else {
                    showToast(data.error || 'Approval failed.', 'error');
                }
            })
            .catch(err => {
                console.error(err);
                showToast('Error approving deposit.', 'error');
            });
    });
}

function rejectDeposit(depositId) {
    inputDialog('Why is this deposit being rejected?', 'Reject deposit', 'Enter the reason').then(reason => {
        if (!reason) {
            showToast('A rejection reason is required.', 'warning');
            return;
        }

        confirmDialog('Are you sure you want to reject this deposit request?').then(confirmed => {
            if (!confirmed) return;
            fetch(`/api/admin/deposits/reject/${depositId}`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ reason })
            })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    showToast(data.message, 'success');
                    loadDashboardData();
                } else {
                    showToast(data.error || 'Rejection failed.', 'error');
                }
            })
            .catch(err => {
                console.error(err);
                showToast('Error rejecting deposit.', 'error');
            });
        });
    });
}

function approveWithdrawal(withdrawalId) {
    confirmDialog('Approve this crypto withdrawal request?').then(confirmed => {
        if (!confirmed) return;
        fetch(`/api/admin/withdrawals/approve/${withdrawalId}`, { method: 'POST' })
            .then(res => res.json())
            .then(data => {
                if (data.success) { showToast(data.message, 'success'); loadDashboardData(); }
                else showToast(data.error || 'Approval failed.', 'error');
            })
            .catch(err => { console.error(err); showToast('Error approving withdrawal.', 'error'); });
    });
}

function rejectWithdrawal(withdrawalId) {
    inputDialog('Why is this withdrawal being rejected?', 'Reject withdrawal', 'Enter the reason').then(reason => {
        if (!reason) { showToast('A rejection reason is required.', 'warning'); return; }
        confirmDialog('Reject this withdrawal and return the reserved balance?').then(confirmed => {
            if (!confirmed) return;
            fetch(`/api/admin/withdrawals/reject/${withdrawalId}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reason }) })
                .then(res => res.json())
                .then(data => {
                    if (data.success) { showToast(data.message, 'success'); loadDashboardData(); }
                    else showToast(data.error || 'Rejection failed.', 'error');
                })
                .catch(err => { console.error(err); showToast('Error rejecting withdrawal.', 'error'); });
        });
    });
}
