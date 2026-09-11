function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

document.addEventListener('DOMContentLoaded', () => {
    loadProfileDetails();
    setupPaymentTypeToggle();

    // Copy Crypto Wallet Address
    const copyWalletBtn = document.getElementById('copy-wallet-btn');
    if (copyWalletBtn) {
        copyWalletBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const walletInput = document.getElementById('company-wallet-addr');
            walletInput.select();
            navigator.clipboard.writeText(walletInput.value)
                .then(() => {
                    showToast('Wallet address copied to clipboard!', 'success');
                })
                .catch(err => {
                    showToast('Failed to copy address.', 'error');
                });
        });
    }

    // Identity Info Save Button
    const saveIdentityBtn = document.getElementById('save-identity-btn');
    if (saveIdentityBtn) {
        saveIdentityBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const firstName = document.getElementById('first-name').value;
            const lastName = document.getElementById('last-name').value;
            const phone = document.getElementById('phone').value;
            const dob = document.getElementById('DoB').value;
            const countrySelect = document.querySelector('select[name="country"]');
            const country = countrySelect ? countrySelect.value : '';
            const nickname = document.getElementById('nick-name').value;

            updateProfile({
                first_name: firstName,
                last_name: lastName,
                phone: phone,
                dob: dob,
                country: country,
                nickname: nickname
            });
        });
    }

    const saveCryptoWalletBtn = document.getElementById('crypto-save-wallet-btn');
    if (saveCryptoWalletBtn) {
        saveCryptoWalletBtn.addEventListener('click', event => {
            event.preventDefault();
            const wallet = document.getElementById('crypto-wallet-address').value.trim();
            const label = document.getElementById('crypto-wallet-name').value.trim() || 'Crypto wallet';
            if (wallet.length < 20) {
                showToast('Please enter a valid crypto wallet address.', 'warning');
                return;
            }
            savePaymentMethod({
                method_type: 'crypto',
                provider: 'USDT TRC-20',
                account_number: wallet,
                account_name: label
            });
        });
    }

    // Confirm Cryptocurrency Deposit ("I have paid")
    const cryptoConfirmBtn = document.getElementById('crypto-confirm-btn');
    if (cryptoConfirmBtn) {
        cryptoConfirmBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const amount = parseFloat(document.getElementById('crypto-amount').value);
            const wallet = document.getElementById('company-wallet-addr').value;
            const proof = document.getElementById('crypto-proof').files[0];

            if (isNaN(amount) || amount < 20) {
                showToast('The minimum deposit is $20.00.', 'warning');
                return;
            }
            if (!proof) {
                showToast('Please upload your payment screenshot.', 'warning');
                return;
            }

            const formData = new FormData();
            formData.append('amount', amount);
            formData.append('wallet_address', wallet);
            formData.append('proof', proof);
            fetch('/api/deposit/crypto', {
                method: 'POST',
                body: formData
            })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    showToast(data.message, 'success');
                    document.getElementById('crypto-amount').value = '';
                    document.getElementById('crypto-proof').value = '';
                    loadProfileDetails();
                } else {
                    showToast(data.error || 'Failed to submit deposit confirmation.', 'error');
                }
            })
            .catch(err => {
                console.error(err);
                showToast('Failed to process crypto deposit.', 'error');
            });
        });
    }

    const changePasswordForm = document.getElementById('profile-change-password-form');
    if (changePasswordForm) {
        changePasswordForm.addEventListener('submit', event => {
            event.preventDefault();
            const current_password = document.getElementById('profile-current-password').value;
            const new_password = document.getElementById('profile-new-password').value;
            const confirmPassword = document.getElementById('profile-confirm-password').value;
            if (new_password !== confirmPassword) {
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
                        showToast(data.message, 'success');
                        changePasswordForm.reset();
                    } else {
                        showToast(data.error || 'Failed to change password.', 'error');
                    }
                })
                .catch(() => showToast('Failed to change password.', 'error'));
        });
    }

    const deleteAccountBtn = document.getElementById('delete-account-btn');
    if (deleteAccountBtn) {
        deleteAccountBtn.addEventListener('click', () => {
            confirmDialog('Delete your account permanently? This cannot be undone.').then(confirmed => {
                if (!confirmed) return;
                fetch('/api/profile/account', { method: 'DELETE' })
                    .then(res => res.json())
                    .then(data => {
                        if (data.success) {
                            showToast(data.message, 'success');
                            window.location.href = '/login.html';
                        } else {
                            showToast(data.error || 'Failed to delete account.', 'error');
                        }
                    })
                    .catch(() => showToast('Failed to delete account.', 'error'));
            });
        });
    }
});

function setupPaymentTypeToggle() {
    const cryptoFields = document.getElementById('crypto-fields');
    if (cryptoFields) cryptoFields.style.display = 'block';
}

function loadProfileDetails() {
    fetch('/api/auth/me')
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                const user = data.user;
                
                // Populate Identity fields
                document.getElementById('first-name').value = user.first_name || '';
                document.getElementById('last-name').value = user.last_name || '';
                document.getElementById('e-mail').value = user.email || '';
                document.getElementById('e-mail').readOnly = true;
                document.getElementById('phone').value = user.phone || '';
                document.getElementById('DoB').value = user.dob || '';
                
                const countrySelect = document.querySelector('select[name="country"]');
                if (countrySelect && user.country) {
                    countrySelect.value = user.country;
                }

                // Populate Social fields
                document.getElementById('nick-name').value = user.nickname || '';

                // Populate Payment methods
                renderPaymentMethods(user.payment_methods);

                // Populate Investments & Withdrawals
                renderInvestments(user.investments);
                renderWithdrawals(user.withdrawals);
            }
        })
        .catch(err => console.error('Error loading profile details:', err));
}

function updateProfile(fields) {
    fetch('/api/profile/update', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(fields)
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            showToast('Profile settings saved successfully!', 'success');
            loadProfileDetails();
        } else {
            showToast(data.error || 'Failed to update profile.', 'error');
        }
    })
    .catch(err => console.error(err));
}

function savePaymentMethod(payload) {
    fetch('/api/payment/save', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload)
    })
    .then(res => res.json())
    .then(data => {
        if (data.success) {
            showToast('Payment method saved!', 'success');
            // Clear inputs
            if (payload.method_type === 'crypto') {
                document.getElementById('crypto-wallet-address').value = '';
                document.getElementById('crypto-wallet-name').value = '';
            }
            loadProfileDetails();
        } else {
            showToast(data.error || 'Failed to save payment option.', 'error');
        }
    })
    .catch(err => console.error(err));
}

function renderPaymentMethods(methods) {
    const listDiv = document.getElementById('saved-payment-methods');
    if (!listDiv) return;

    const cryptoMethods = (methods || []).filter(method => method.method_type === 'crypto');
    if (cryptoMethods.length === 0) {
        listDiv.innerHTML = '<p class="text-muted">No saved payment methods yet.</p>';
        return;
    }

    let html = '<div class="list-group">';
    cryptoMethods.forEach(method => {
        const typeLabel = `Crypto wallet (${escapeHtml(method.provider)})`;
        const detailsStr = `${escapeHtml(method.account_name)}: ${escapeHtml(method.account_number)}`;
        
        html += `
            <div class="list-group-item d-flex justify-content-between align-items-center">
                <div>
                                <strong>${typeLabel}</strong><br>
                    <span class="text-muted">${detailsStr}</span>
                </div>
                <button class="btn btn-sm btn-outline-danger rounded-pill" onclick="deletePaymentMethod(${method.id})">
                    <i class="fas fa-trash-alt"></i> Delete
                </button>
            </div>
        `;
    });
    html += '</div>';
    listDiv.innerHTML = html;
}

function deletePaymentMethod(id) {
    // Use UI confirm dialog instead of native confirm
    confirmDialog('Are you sure you want to delete this payment method?').then(confirmed => {
        if (!confirmed) return;

        fetch(`/api/payment/delete/${id}`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' }
        })
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                showToast('Payment method deleted.', 'success');
                loadProfileDetails();
            } else {
                showToast(data.error || 'Failed to delete payment method.', 'error');
            }
        })
        .catch(err => console.error(err));
    });
}

function renderInvestments(investments) {
    const listDiv = document.getElementById('investments-list');
    if (!listDiv) return;

    if (!investments || investments.length === 0) {
        listDiv.innerHTML = '<p class="text-muted">No active investments yet. Go to the Invest page to begin.</p>';
        return;
    }

    let html = '<ul class="list-group">';
    investments.forEach(inv => {
        const dateStr = new Date(inv.date_created).toLocaleDateString();
        html += `
            <li class="list-group-item d-flex justify-content-between align-items-center">
                <div>
                    <strong>${escapeHtml(inv.plan_name)} Plan</strong><br>
                    <span class="text-muted">Invested: $${Number(inv.amount).toFixed(2)} | Yield Return: $${Number(inv.daily_return).toFixed(2)}/daily</span>
                </div>
                <span class="badge bg-success rounded-pill">Active (${dateStr})</span>
            </li>
        `;
    });
    html += '</ul>';
    listDiv.innerHTML = html;
}

function renderWithdrawals(withdrawals) {
    const listDiv = document.getElementById('withdrawals-list');
    if (!listDiv) return;

    if (!withdrawals || withdrawals.length === 0) {
        listDiv.innerHTML = '<p class="text-muted">No withdrawals requested yet.</p>';
        return;
    }

    let html = '<ul class="list-group">';
    withdrawals.forEach(w => {
        const dateStr = new Date(w.date_created).toLocaleDateString();
        html += `
            <li class="list-group-item d-flex justify-content-between align-items-center">
                <div>
                    <strong>Withdrew $${Number(w.amount).toFixed(2)}</strong><br>
                    <span class="text-muted">Requested on ${dateStr} | Wallet: ${escapeHtml(w.wallet_address || 'Not provided')}</span>
                </div>
                <span class="badge bg-info rounded-pill">${escapeHtml(String(w.status || 'pending').toUpperCase())}</span>
            </li>
        `;
    });
    html += '</ul>';
    listDiv.innerHTML = html;
}

window.deletePaymentMethod = deletePaymentMethod;
