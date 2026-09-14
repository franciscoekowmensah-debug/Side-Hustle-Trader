function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

let profileIsGhana = false;
let profileDepositPaymentType = 'crypto';
let profileUsdGhsRate = null;
const PROFILE_FALLBACK_USD_GHS_RATE = 11.6;

document.addEventListener('DOMContentLoaded', () => {
    loadProfileDetails();
    setupPaymentTypeToggle();
    setupProfileCopyButton('profile-copy-mobile-money-number', 'profile-mobile-money-agent-number');
    setupProfileScreenshotDropZones();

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

    const saveMobileMoneyBtn = document.getElementById('mobile-money-save-btn');
    if (saveMobileMoneyBtn) {
        saveMobileMoneyBtn.addEventListener('click', event => {
            event.preventDefault();
            const phone = document.getElementById('mobile-money-number').value.trim();
            const name = document.getElementById('mobile-money-name').value.trim();
            if (!/^((\+?233)|0)\d{9}$/.test(phone.replace(/[\s-]/g, '')) || name.length < 2) {
                showToast('Enter a valid Ghana mobile-money number and account name.', 'warning');
                return;
            }
            savePaymentMethod({ method_type: 'mobile_money', provider: 'Ghana Mobile Money', account_number: phone, account_name: name });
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
            formData.append('payment_type', 'crypto');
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

    const mobileMoneyConfirmBtn = document.getElementById('mobile-money-confirm-btn');
    if (mobileMoneyConfirmBtn) {
        mobileMoneyConfirmBtn.addEventListener('click', event => {
            event.preventDefault();
            submitProfileDeposit('mobile_money', 'mobile-money-amount', 'mobile-money-proof');
        });
    }

    document.getElementById('profile-deposit-crypto-tab')?.addEventListener('click', () => setProfileDepositType('crypto'));
    document.getElementById('profile-deposit-mobile-tab')?.addEventListener('click', () => setProfileDepositType('mobile_money'));
    document.getElementById('mobile-money-amount')?.addEventListener('input', updateProfileFxSummary);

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
    const mobileFields = document.getElementById('mobile-money-fields');
    if (mobileFields) mobileFields.hidden = !profileIsGhana;
    const mobileTab = document.getElementById('profile-deposit-mobile-tab');
    if (mobileTab) mobileTab.hidden = !profileIsGhana;
}

function setProfileDepositType(type) {
    profileDepositPaymentType = type;
    document.getElementById('profile-deposit-crypto-tab').classList.toggle('active', type === 'crypto');
    document.getElementById('profile-deposit-mobile-tab').classList.toggle('active', type === 'mobile_money');
    document.getElementById('profile-deposit-crypto-fields').hidden = type !== 'crypto';
    document.getElementById('profile-deposit-mobile-fields').hidden = type !== 'mobile_money';
    loadProfileUsdGhsRate();
    updateProfileFxSummary();
}

function loadProfileUsdGhsRate() {
    if (profileUsdGhsRate) return Promise.resolve(profileUsdGhsRate);
    return fetch('/api/fx/usd-ghs')
        .then(res => res.json().then(data => ({ ok: res.ok, data })))
        .then(({ ok, data }) => {
            if (!ok || !data.success) throw new Error(data.error || 'Rate unavailable');
            profileUsdGhsRate = Number(data.rate);
            updateProfileFxSummary();
        })
        .catch(() => {
            profileUsdGhsRate = PROFILE_FALLBACK_USD_GHS_RATE;
            const summary = document.getElementById('profile-deposit-fx-summary');
            if (summary) summary.textContent = 'Estimated rate: $1 = GHS 11.60 (fallback rate).';
        });
}

function updateProfileFxSummary() {
    const summary = document.getElementById('profile-deposit-fx-summary');
    if (!summary || profileDepositPaymentType !== 'mobile_money') return;
    const amount = Number(document.getElementById('mobile-money-amount').value);
    summary.textContent = profileUsdGhsRate && Number.isFinite(amount) && amount > 0
        ? `Live rate: $1 = GHS ${profileUsdGhsRate.toFixed(2)}. You should send approximately GHS ${(amount * profileUsdGhsRate).toFixed(2)}.`
        : profileUsdGhsRate ? `$1 = GHS ${profileUsdGhsRate.toFixed(2)}${profileUsdGhsRate === PROFILE_FALLBACK_USD_GHS_RATE ? ' (fallback rate)' : ''}` : 'Loading live USD/GHS rate...';
}

function submitProfileDeposit(paymentType, amountId, proofId) {
    const amount = parseFloat(document.getElementById(amountId).value);
    const proof = document.getElementById(proofId).files[0];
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
    formData.append('payment_type', paymentType);
    formData.append('wallet_address', '');
    formData.append('mobile_money_number', '0207573548');
    const depositRate = profileUsdGhsRate || PROFILE_FALLBACK_USD_GHS_RATE;
    formData.append('exchange_rate', depositRate);
    formData.append('amount_ghs', (amount * depositRate).toFixed(2));
    formData.append('proof', proof);
    fetch('/api/deposit/crypto', { method: 'POST', body: formData })
        .then(res => res.json())
        .then(data => {
            if (!data.success) {
                showToast(data.error || 'Failed to submit deposit confirmation.', 'error');
                return;
            }
            showToast(data.message, 'success');
            document.getElementById(amountId).value = '';
            document.getElementById(proofId).value = '';
            loadProfileDetails();
        })
        .catch(() => showToast('Failed to process mobile-money deposit.', 'error'));
}

function setupProfileCopyButton(buttonId, inputId) {
    const button = document.getElementById(buttonId);
    const input = document.getElementById(inputId);
    if (!button || !input) return;
    button.addEventListener('click', () => {
        navigator.clipboard.writeText(input.value)
            .then(() => showToast('Mobile money number copied to clipboard!', 'success'))
            .catch(() => {
                input.select();
                showToast('Select and copy the mobile money number.', 'warning');
            });
    });
}

function setupProfileScreenshotDropZones() {
    document.querySelectorAll('.screenshot-drop-zone').forEach(zone => {
        const input = document.getElementById(zone.dataset.fileInput);
        const browseButton = zone.querySelector('.screenshot-browse-button');
        const fileName = zone.querySelector('.selected-file-name');
        if (!input) return;

        const setFile = file => {
            if (!file) return;
            const accepted = ['image/jpeg', 'image/png', 'image/webp'];
            if (!accepted.includes(file.type) || file.size > 5 * 1024 * 1024) {
                showToast('Upload a JPG, PNG, or WebP image up to 5 MB.', 'warning');
                return;
            }
            const transfer = new DataTransfer();
            transfer.items.add(file);
            input.files = transfer.files;
            if (fileName) fileName.textContent = file.name;
        };

        browseButton?.addEventListener('click', event => {
            event.stopPropagation();
            input.click();
        });
        input.addEventListener('change', () => setFile(input.files[0]));
        zone.addEventListener('click', () => input.click());
        zone.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') input.click();
        });
        zone.addEventListener('dragover', event => {
            event.preventDefault();
            zone.classList.add('border-primary', 'bg-light');
        });
        zone.addEventListener('dragleave', () => zone.classList.remove('border-primary', 'bg-light'));
        zone.addEventListener('drop', event => {
            event.preventDefault();
            zone.classList.remove('border-primary', 'bg-light');
            setFile(event.dataTransfer.files[0]);
        });
    });
}

function loadProfileDetails() {
    fetch('/api/auth/me')
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                const user = data.user;
                profileIsGhana = String(user.country || '').toUpperCase() === 'GH';
                setupPaymentTypeToggle();
                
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
            } else if (payload.method_type === 'mobile_money') {
                document.getElementById('mobile-money-number').value = '';
                document.getElementById('mobile-money-name').value = '';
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

    const savedMethods = (methods || []).filter(method => ['crypto', 'mobile_money'].includes(method.method_type));
    if (savedMethods.length === 0) {
        listDiv.innerHTML = '<p class="text-muted">No saved payment methods yet.</p>';
        return;
    }

    let html = '<div class="list-group">';
    savedMethods.forEach(method => {
        const typeLabel = method.method_type === 'mobile_money'
            ? 'Mobile money account'
            : `Crypto wallet (${escapeHtml(method.provider)})`;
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
                    <span class="text-muted">Requested on ${dateStr} | ${escapeHtml(w.payment_type === 'mobile_money' ? 'Mobile Money' : 'Crypto')}: ${escapeHtml(w.payment_type === 'mobile_money' ? (w.recipient_phone || 'Not provided') : (w.wallet_address || 'Not provided'))}</span>
                </div>
                <span class="badge bg-info rounded-pill">${escapeHtml(String(w.status || 'pending').toUpperCase())}</span>
            </li>
        `;
    });
    html += '</ul>';
    listDiv.innerHTML = html;
}

window.deletePaymentMethod = deletePaymentMethod;
