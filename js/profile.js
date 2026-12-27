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
    window.loadLegalDocuments().catch(error => {
        console.error('Failed to load legal documents.', error);
        showToast('Unable to load legal documents. Please try again.', 'error');
    });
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
            const txHash = (document.getElementById('crypto-tx-hash')?.value || '').trim();
            const proof = document.getElementById('crypto-proof').files[0];

            if (txHash && !/^[0-9a-fA-F]{64}$/.test(txHash)) {
                showToast('Invalid TRON Transaction Hash. It must be 64 hex characters.', 'warning');
                return;
            }
            if (!txHash && (isNaN(amount) || amount < 20)) {
                showToast('The minimum deposit is $20.00.', 'warning');
                return;
            }
            if (!txHash && !proof) {
                showToast('Enter your TRON TXID for instant verification or upload a payment screenshot.', 'warning');
                return;
            }

            const formData = new FormData();
            if (!isNaN(amount)) formData.append('amount', amount);
            formData.append('payment_type', 'crypto');
            formData.append('wallet_address', wallet);
            if (txHash) formData.append('tx_hash', txHash);
            if (proof) formData.append('proof', proof);

            const originalText = cryptoConfirmBtn.textContent;
            cryptoConfirmBtn.disabled = true;
            cryptoConfirmBtn.textContent = txHash ? 'Verifying on TRON...' : 'Submitting...';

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
                    if (document.getElementById('crypto-tx-hash')) document.getElementById('crypto-tx-hash').value = '';
                    loadProfileDetails();
                } else {
                    showToast(data.error || 'Failed to submit deposit confirmation.', 'error');
                }
            })
            .catch(err => {
                console.error(err);
                showToast('Failed to process crypto deposit.', 'error');
            })
            .finally(() => {
                cryptoConfirmBtn.disabled = false;
                cryptoConfirmBtn.textContent = originalText;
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
        const isExpired = inv.is_expired;
        html += `
            <li class="list-group-item d-flex justify-content-between align-items-center">
                <div>
                    <strong>${escapeHtml(inv.plan_name)} Plan</strong><br>
                    <span class="text-muted">Invested: $${Number(inv.amount).toFixed(2)} | Yield Return: $${Number(inv.daily_return).toFixed(2)}/daily | Calls: ${Number(inv.calls_completed || 0)}/50</span>
                </div>
                <span class="badge ${isExpired ? 'bg-secondary' : 'bg-success'} rounded-pill">${isExpired ? 'Expired' : 'Active'} (${dateStr})</span>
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


// --- Extended Settings Controls (Theme, PIN Lock, Notifications, Permissions, Storage, Data) ---
document.addEventListener('DOMContentLoaded', () => {
    initAppSettingsControls();
});

function initAppSettingsControls() {
    // Keep newly opened accordion section visible when a previously open one collapses above it
    const settingsAccordion = document.getElementById('accordionExample');
    if (settingsAccordion) {
        settingsAccordion.addEventListener('shown.bs.collapse', event => {
            const item = event.target.closest('.accordion-item');
            if (!item) return;
            const nav = document.querySelector('.sticky-top');
            const navOffset = nav ? nav.getBoundingClientRect().height + 16 : 90;
            const itemTop = item.getBoundingClientRect().top + window.scrollY;
            if (item.getBoundingClientRect().top < navOffset || item.getBoundingClientRect().top > window.innerHeight * 0.7) {
                window.scrollTo({ top: Math.max(0, itemTop - navOffset), behavior: 'smooth' });
            }
        });
    }

    const darkToggle = document.getElementById('setting-dark-mode');
    if (!darkToggle) return;

    // 1. Appearance & Behavior
    darkToggle.checked = (localStorage.getItem('sht_theme') || 'light') === 'dark';
    darkToggle.addEventListener('change', () => {
        localStorage.setItem('sht_theme', darkToggle.checked ? 'dark' : 'light');
        if (typeof window.applyAppPreferences === 'function') window.applyAppPreferences();
        window.dispatchEvent(new CustomEvent('sht:theme-change'));
        showToast(darkToggle.checked ? 'Dark mode enabled.' : 'Light mode enabled.', 'success');
    });

    const bindSelect = (id, key, defVal, onChange) => {
        const el = document.getElementById(id);
        if (!el) return;
        el.value = localStorage.getItem(key) || defVal;
        el.addEventListener('change', () => {
            localStorage.setItem(key, el.value);
            if (typeof window.applyAppPreferences === 'function') window.applyAppPreferences();
            if (onChange) onChange(el.value);
        });
    };

    const bindSwitch = (id, key, defBool, onChange) => {
        const el = document.getElementById(id);
        if (!el) return;
        const stored = localStorage.getItem(key);
        el.checked = stored === null ? defBool : stored === 'true';
        el.addEventListener('change', () => {
            localStorage.setItem(key, String(el.checked));
            if (typeof window.applyAppPreferences === 'function') window.applyAppPreferences();
            if (onChange) onChange(el.checked);
        });
    };

    bindSelect('setting-text-size', 'sht_text_size', 'default', () => showToast('Text size updated.', 'success'));
    bindSelect('setting-time-format', 'sht_time_format', '12h', () => showToast('Time format saved.', 'success'));
    bindSelect('setting-language', 'sht_language', 'en', () => showToast('Language preference saved.', 'success'));
    bindSelect('setting-alert-tone', 'sht_alert_tone', 'chime');

    bindSwitch('setting-show-ticker', 'sht_show_ticker', true);
    bindSwitch('setting-show-watchlist', 'sht_show_watchlist', true);
    bindSwitch('setting-show-history', 'sht_show_history', true);
    bindSwitch('setting-external-newtab', 'sht_external_newtab', true);
    bindSwitch('setting-low-data', 'sht_low_data', false, val => {
        showToast(val ? 'Low Data Mode enabled (reduced background polling).' : 'Standard real-time polling restored.', 'info');
    });

    // 2. Notifications, Sound & Haptics
    const pushToggle = document.getElementById('setting-push-enabled');
    if (pushToggle) {
        pushToggle.checked = typeof Notification !== 'undefined' &&
            Notification.permission === 'granted' &&
            localStorage.getItem('sht_push_enabled') !== 'false';
        pushToggle.addEventListener('change', async () => {
            if (typeof Notification === 'undefined') {
                pushToggle.checked = false;
                showToast('Push notifications are not supported on this browser.', 'warning');
                return;
            }
            if (pushToggle.checked) {
                const perm = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
                if (perm === 'granted') {
                    localStorage.setItem('sht_push_enabled', 'true');
                    showToast('Push notifications enabled!', 'success');
                } else {
                    pushToggle.checked = false;
                    showToast('Browser notification permission denied.', 'warning');
                }
            } else {
                localStorage.setItem('sht_push_enabled', 'false');
                showToast('Push notifications paused.', 'info');
            }
        });
    }

    bindSwitch('setting-cat-calls', 'sht_cat_calls', true);
    bindSwitch('setting-cat-billing', 'sht_cat_billing', true);
    bindSwitch('setting-cat-security', 'sht_cat_security', true);
    bindSwitch('setting-cat-promos', 'sht_cat_promos', true);
    bindSwitch('setting-quiet-enabled', 'sht_quiet_enabled', false);
    bindSelect('setting-quiet-start', 'sht_quiet_start', '22:00');
    bindSelect('setting-quiet-end', 'sht_quiet_end', '07:00');
    bindSwitch('setting-sound-enabled', 'sht_sound_enabled', true);
    bindSwitch('setting-haptics-enabled', 'sht_haptics_enabled', true);

    document.getElementById('test-sound-btn')?.addEventListener('click', () => {
        if (typeof window.playAppAlertSound === 'function') {
            window.playAppAlertSound(document.getElementById('setting-alert-tone')?.value);
        }
        if (typeof window.triggerAppHaptic === 'function') window.triggerAppHaptic(35);
    });

    // 3. App Lock / PIN
    const pinSwitch = document.getElementById('setting-pin-enabled');
    const pinInput = document.getElementById('setting-pin-code');
    if (pinSwitch && pinInput) {
        pinSwitch.checked = localStorage.getItem('sht_pin_enabled') === 'true';
        if (localStorage.getItem('sht_pin_code')) pinInput.value = localStorage.getItem('sht_pin_code');

        document.getElementById('save-pin-btn')?.addEventListener('click', () => {
            const pin = pinInput.value.trim();
            if (pinSwitch.checked && !/^\d{4}$/.test(pin)) {
                showToast('Enter a valid 4-digit numeric PIN.', 'warning');
                return;
            }
            if (/^\d{4}$/.test(pin)) localStorage.setItem('sht_pin_code', pin);
            localStorage.setItem('sht_pin_enabled', String(pinSwitch.checked));
            sessionStorage.setItem('sht_pin_unlocked', 'true');
            showToast(pinSwitch.checked ? '4-digit App PIN lock enabled.' : 'App PIN lock disabled.', 'success');
        });
    }

    document.getElementById('settings-signout-btn')?.addEventListener('click', () => {
        if (typeof window.logoutUser === 'function') window.logoutUser();
    });

    // 4. Device Permissions
    const checkPermission = async (permName, badgeId) => {
        const badge = document.getElementById(badgeId);
        if (!badge) return;
        if (permName === 'notifications') {
            const state = typeof Notification !== 'undefined' ? Notification.permission : 'unsupported';
            badge.textContent = state.toUpperCase();
            badge.className = `badge ${state === 'granted' ? 'bg-success' : state === 'denied' ? 'bg-danger' : 'bg-secondary'}`;
            return;
        }
        if (!navigator.permissions || !navigator.permissions.query) {
            badge.textContent = 'BROWSER MANAGED';
            return;
        }
        try {
            const res = await navigator.permissions.query({ name: permName });
            badge.textContent = res.state.toUpperCase();
            badge.className = `badge ${res.state === 'granted' ? 'bg-success' : res.state === 'denied' ? 'bg-danger' : 'bg-secondary'}`;
        } catch {
            badge.textContent = 'PROMPT / BROWSER';
        }
    };
    checkPermission('notifications', 'perm-status-notifications');
    checkPermission('camera', 'perm-status-camera');
    checkPermission('microphone', 'perm-status-microphone');
    checkPermission('geolocation', 'perm-status-geolocation');

    // 5. Storage & Cache
    const storageSummary = document.getElementById('storage-usage-summary');
    if (storageSummary) {
        const lsBytes = Object.keys(localStorage).reduce((sum, k) => sum + ((localStorage.getItem(k) || '').length + k.length) * 2, 0);
        if (navigator.storage && navigator.storage.estimate) {
            navigator.storage.estimate().then(est => {
                const usedKb = Math.max(1, Math.round(((est.usage || 0) + lsBytes) / 1024));
                storageSummary.textContent = `Local app data & cache: ~${usedKb} KB used on this browser.`;
            }).catch(() => {
                storageSummary.textContent = `Local settings storage: ${(lsBytes / 1024).toFixed(1)} KB used.`;
            });
        } else {
            storageSummary.textContent = `Local settings storage: ${(lsBytes / 1024).toFixed(1)} KB used.`;
        }
    }

    document.getElementById('clear-cache-btn')?.addEventListener('click', async () => {
        if ('caches' in window) {
            const keys = await caches.keys();
            await Promise.all(keys.map(k => caches.delete(k)));
        }
        showToast('Cached browser files cleared.', 'success');
    });

    document.getElementById('reset-local-settings-btn')?.addEventListener('click', () => {
        Object.keys(localStorage)
            .filter(k => k.startsWith('sht_'))
            .forEach(k => localStorage.removeItem(k));
        if (typeof window.applyAppPreferences === 'function') window.applyAppPreferences();
        window.dispatchEvent(new CustomEvent('sht:theme-change'));
        showToast('Local preferences reset to defaults.', 'info');
        setTimeout(() => window.location.reload(), 500);
    });

}
