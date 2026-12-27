function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

let dashboardUser = null;
let withdrawalPaymentType = 'crypto';
let depositPaymentType = 'crypto';
let usdGhsRate = null;
let dashboardPaymentModesInitialized = false;
const FALLBACK_USD_GHS_RATE = 11.6;

document.addEventListener('DOMContentLoaded', () => {
    loadDashboardDetails();

    setupDashboardPaymentModes();
    setupCopyButton('copy-mobile-money-number', 'mobile-money-agent-number');
    setupScreenshotDropZones();

    // Yield return simulation button
    const simulateYieldBtn = document.getElementById('simulate-yield-btn');
    if (simulateYieldBtn) {
        simulateYieldBtn.addEventListener('click', (e) => {
            e.preventDefault();
            fetch('/api/earnings/tick', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' }
            })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    showToast(data.message, 'success');
                    loadDashboardDetails();
                } else {
                    showToast(data.error || 'Simulation tick failed.', 'error');
                }
            })
            .catch(err => console.error(err));
        });
    }

    // Confirm withdrawal button
    const confirmWithdrawBtn = document.getElementById('confirm-withdraw-btn');
    if (confirmWithdrawBtn) {
        confirmWithdrawBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const amount = parseFloat(document.getElementById('withdraw-amount').value);
            const walletInput = document.getElementById('withdraw-wallet');
            const savedWallet = document.getElementById('withdraw-saved-wallet').value;
            const mobilePhone = document.getElementById('withdraw-mobile-phone');
            const savedMobile = document.getElementById('withdraw-saved-mobile').value;
            const walletAddress = (walletInput.value.trim() || savedWallet).trim();
            const recipientPhone = (mobilePhone.value.trim() || savedMobile).trim();
            const recipientName = document.getElementById('withdraw-mobile-name').value.trim();

            if (isNaN(amount) || amount <= 0) {
                showToast('Please enter a valid withdrawal amount.', 'warning');
                return;
            }

            if (withdrawalPaymentType === 'crypto' && walletAddress.length < 20) {
                showToast('Please enter or select a valid crypto wallet address.', 'warning');
                return;
            }
            if (withdrawalPaymentType === 'mobile_money' && (!/^((\+?233)|0)\d{9}$/.test(recipientPhone.replace(/[\s-]/g, '')) || recipientName.length < 2)) {
                showToast('Enter a valid Ghana mobile-money number and account name.', 'warning');
                return;
            }

            fetch('/api/withdraw', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ amount, payment_type: withdrawalPaymentType, wallet_address: walletAddress, recipient_phone: recipientPhone, recipient_name: recipientName })
            })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    showToast(data.message, 'success');
                    // Reset input
                    document.getElementById('withdraw-amount').value = '';
                    document.getElementById('withdraw-wallet').value = '';
                    document.getElementById('withdraw-mobile-phone').value = '';
                    document.getElementById('withdraw-mobile-name').value = '';
                    
                    // Close bootstrap modal
                    const modalEl = document.getElementById('withdrawModal');
                    const modalInstance = bootstrap.Modal.getInstance(modalEl);
                    if (modalInstance) {
                        modalInstance.hide();
                    }
                    
                    loadDashboardDetails();
                } else {
                    showToast(data.error || 'Withdrawal failed.', 'error');
                }
            })
            .catch(err => console.error(err));
        });
    }

    // Copy wallet button
    const copyWalletBtn = document.getElementById('copy-wallet-btn');
    if (copyWalletBtn) {
        copyWalletBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const walletAddr = document.getElementById('company-wallet-addr');
            walletAddr.select();
            walletAddr.setSelectionRange(0, 99999);
            navigator.clipboard.writeText(walletAddr.value);
            showToast('Wallet address copied to clipboard!', 'success');
        });
    }

    // Confirm deposit button
    const confirmDepositBtn = document.getElementById('confirm-deposit-btn');
    if (confirmDepositBtn) {
        confirmDepositBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const amount = parseFloat(document.getElementById('deposit-amount').value);
            const wallet = document.getElementById('company-wallet-addr').value;
            const txHash = (document.getElementById('deposit-tx-hash')?.value || '').trim();
            const proof = document.getElementById('deposit-proof').files[0];

            if (depositPaymentType === 'crypto' && txHash && !/^[0-9a-fA-F]{64}$/.test(txHash)) {
                showToast('Invalid TRON Transaction Hash. It must be 64 hex characters.', 'warning');
                return;
            }
            if (!txHash && (isNaN(amount) || amount < 20)) {
                showToast('The minimum deposit is $20.00.', 'warning');
                return;
            }
            if ((depositPaymentType === 'mobile_money' || !txHash) && !proof) {
                showToast(depositPaymentType === 'crypto'
                    ? 'Enter your TRON TXID for instant verification or upload a payment screenshot.'
                    : 'Please upload your payment screenshot.', 'warning');
                return;
            }

            const formData = new FormData();
            if (!isNaN(amount)) formData.append('amount', amount);
            formData.append('payment_type', depositPaymentType);
            formData.append('wallet_address', depositPaymentType === 'crypto' ? wallet : '');
            if (depositPaymentType === 'crypto' && txHash) {
                formData.append('tx_hash', txHash);
            }
            formData.append('mobile_money_number', depositPaymentType === 'mobile_money' ? '0207573548' : '');
            const depositRate = usdGhsRate || FALLBACK_USD_GHS_RATE;
            formData.append('exchange_rate', depositRate);
            formData.append('amount_ghs', ((isNaN(amount) ? 0 : amount) * depositRate).toFixed(2));
            if (proof) formData.append('proof', proof);

            const originalText = confirmDepositBtn.textContent;
            confirmDepositBtn.disabled = true;
            confirmDepositBtn.textContent = txHash && depositPaymentType === 'crypto' ? 'Verifying on TRON...' : 'Submitting...';

            fetch('/api/deposit/crypto', {
                method: 'POST',
                body: formData
            })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    showToast(data.message, 'success');
                    document.getElementById('deposit-amount').value = '';
                    document.getElementById('deposit-proof').value = '';
                    if (document.getElementById('deposit-tx-hash')) document.getElementById('deposit-tx-hash').value = '';
                    
                    // Close modal
                    const modalEl = document.getElementById('depositModal');
                    const modalInstance = bootstrap.Modal.getInstance(modalEl);
                    if (modalInstance) {
                        modalInstance.hide();
                    }
                    
                    loadDashboardDetails();
                } else {
                    showToast(data.error || 'Failed to submit deposit confirmation.', 'error');
                }
            })
            .catch(err => {
                console.error(err);
                showToast('Failed to process deposit.', 'error');
            })
            .finally(() => {
                confirmDepositBtn.disabled = false;
                confirmDepositBtn.textContent = originalText;
            });
        });
    }
});

function setupDashboardPaymentModes() {
    const userIsGhanaian = dashboardUser && String(dashboardUser.country || '').toUpperCase() === 'GH';
    const withdrawMobileTab = document.getElementById('withdraw-mobile-tab');
    const depositMobileTab = document.getElementById('deposit-mobile-tab');
    if (withdrawMobileTab) withdrawMobileTab.hidden = !userIsGhanaian;
    if (depositMobileTab) depositMobileTab.hidden = !userIsGhanaian;
    if (dashboardPaymentModesInitialized) return;
    dashboardPaymentModesInitialized = true;

    document.getElementById('withdraw-crypto-tab')?.addEventListener('click', () => setWithdrawalPaymentType('crypto'));
    document.getElementById('withdraw-mobile-tab')?.addEventListener('click', () => setWithdrawalPaymentType('mobile_money'));
    document.getElementById('deposit-crypto-tab')?.addEventListener('click', () => setDepositPaymentType('crypto'));
    document.getElementById('deposit-mobile-tab')?.addEventListener('click', () => setDepositPaymentType('mobile_money'));
    document.getElementById('deposit-amount')?.addEventListener('input', updateDashboardFxSummary);
    document.getElementById('withdraw-amount')?.addEventListener('input', updateWithdrawalFxSummary);
    document.getElementById('withdraw-saved-mobile')?.addEventListener('change', event => {
        const option = event.target.selectedOptions[0];
        if (option?.dataset.name) document.getElementById('withdraw-mobile-name').value = option.dataset.name;
        if (option?.value) document.getElementById('withdraw-mobile-phone').value = option.value;
    });
}

function setWithdrawalPaymentType(type) {
    withdrawalPaymentType = type;
    document.getElementById('withdraw-crypto-tab').classList.toggle('active', type === 'crypto');
    document.getElementById('withdraw-mobile-tab').classList.toggle('active', type === 'mobile_money');
    document.getElementById('withdraw-crypto-fields').hidden = type !== 'crypto';
    document.getElementById('withdraw-mobile-fields').hidden = type !== 'mobile_money';
    if (type === 'mobile_money') {
        loadUsdGhsRate();
        updateWithdrawalFxSummary();
    }
}

function setDepositPaymentType(type) {
    depositPaymentType = type;
    document.getElementById('deposit-crypto-tab').classList.toggle('active', type === 'crypto');
    document.getElementById('deposit-mobile-tab').classList.toggle('active', type === 'mobile_money');
    document.getElementById('deposit-crypto-fields').hidden = type !== 'crypto';
    document.getElementById('deposit-mobile-fields').hidden = type !== 'mobile_money';
    loadUsdGhsRate();
    updateDashboardFxSummary();
}

function loadUsdGhsRate() {
    if (usdGhsRate) return Promise.resolve(usdGhsRate);
    return fetch('/api/fx/usd-ghs')
        .then(res => res.json().then(data => ({ ok: res.ok, data })))
        .then(({ ok, data }) => {
            if (!ok || !data.success) throw new Error(data.error || 'Rate unavailable');
            usdGhsRate = Number(data.rate);
            updateDashboardFxSummary();
            updateWithdrawalFxSummary();
            return usdGhsRate;
        })
        .catch(() => {
            usdGhsRate = FALLBACK_USD_GHS_RATE;
            const summary = document.getElementById('deposit-fx-summary');
            if (summary) { summary.hidden = false; summary.textContent = 'Estimated rate: $1 = GHS 11.60 (fallback rate).'; }
            updateWithdrawalFxSummary();
            return usdGhsRate;
        });
}

function updateDashboardFxSummary() {
    const summary = document.getElementById('deposit-fx-summary');
    if (!summary || depositPaymentType !== 'mobile_money') return;
    const amount = Number(document.getElementById('deposit-amount').value);
    summary.hidden = false;
    summary.textContent = usdGhsRate && Number.isFinite(amount) && amount > 0
        ? `Live rate: $1 = GHS ${usdGhsRate.toFixed(2)}. You should send approximately GHS ${(amount * usdGhsRate).toFixed(2)}.`
        : usdGhsRate ? `$1 = GHS ${usdGhsRate.toFixed(2)}${usdGhsRate === FALLBACK_USD_GHS_RATE ? ' (fallback rate)' : ''}` : 'Loading live USD/GHS rate...';
}

function updateWithdrawalFxSummary() {
    const summary = document.getElementById('withdraw-mobile-fx-summary');
    if (!summary || withdrawalPaymentType !== 'mobile_money') return;
    const amount = Number(document.getElementById('withdraw-amount').value);
    const rate = usdGhsRate || FALLBACK_USD_GHS_RATE;
    summary.textContent = Number.isFinite(amount) && amount > 0
        ? `Estimated amount: GHS ${(amount * rate).toFixed(2)} at $1 = GHS ${rate.toFixed(2)}${rate === FALLBACK_USD_GHS_RATE ? ' (fallback rate)' : ''}.`
        : `Enter a withdrawal amount to see the approximate Ghana cedi value at $1 = GHS ${rate.toFixed(2)}.`;
}

function setupCopyButton(buttonId, inputId) {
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

function setupScreenshotDropZones() {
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

function loadDashboardDetails() {
    fetch('/api/auth/me')
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                const user = data.user;
                dashboardUser = user;
                setupDashboardPaymentModes();
                
                // Update text displays
                document.getElementById('user-balance').textContent = user.balance.toFixed(2);
                document.getElementById('user-earnings').textContent = user.earnings.toFixed(2);
                document.getElementById('user-tier').textContent = user.tier_level || 'Level 1';
                document.getElementById('user-referrals').textContent = user.invites_count || 0;
                const streakBadge = document.getElementById('user-streak-badge');
                if (streakBadge) {
                    const streak = Number(user.win_streak || 0);
                    streakBadge.innerHTML = `Win Streak: <strong class="${streak > 0 ? 'text-warning' : ''}">${streak}</strong> ${streak === 1 ? 'day' : 'days'}`;
                }
                
                // Modal balance display
                document.getElementById('modal-available-balance').textContent = user.balance.toFixed(2);
                updateWithdrawalEligibility(user.earnings);

                // Populate saved crypto wallets for withdrawals.
                populateWithdrawalMethods(user.payment_methods);

                // Populate active investments list
                renderInvestments(user.investments);
                renderDepositHistory(user.deposits);
                renderWithdrawalHistory(user.withdrawals);
            }
        })
        .catch(err => console.error('Dashboard load failed:', err));
}

function updateWithdrawalEligibility(earnings) {
    const eligibilityMessage = document.getElementById('withdrawal-eligibility-message');
    const confirmWithdrawBtn = document.getElementById('confirm-withdraw-btn');
    if (!eligibilityMessage || !confirmWithdrawBtn) return;

    const totalEarnings = Number(earnings) || 0;
    const withdrawalUnlocked = totalEarnings >= 15;
    confirmWithdrawBtn.disabled = !withdrawalUnlocked;

    if (withdrawalUnlocked) {
        eligibilityMessage.className = 'alert alert-success';
        eligibilityMessage.textContent = 'You have unlocked withdrawals. You can request a withdrawal anytime your available balance covers the amount.';
    } else {
        const remaining = (15 - totalEarnings).toFixed(2);
        eligibilityMessage.className = 'alert alert-info';
        eligibilityMessage.textContent = `You are $${remaining} away from your first withdrawal. Earn $15.00 in yield to unlock withdrawals anytime.`;
    }
}

function renderDepositHistory(deposits) {
    const listDiv = document.getElementById('deposit-history-list');
    if (!listDiv) return;
    if (!deposits || deposits.length === 0) {
        listDiv.innerHTML = '<p class="text-muted">No deposit requests yet.</p>';
        return;
    }

    listDiv.innerHTML = `<div class="list-group">${deposits.map(deposit => `
        <div class="list-group-item d-flex justify-content-between align-items-center gap-3">
            <div><strong>$${Number(deposit.amount).toFixed(2)}</strong><br><small class="text-muted">${new Date(deposit.date_created).toLocaleDateString()}</small></div>
            <span class="badge ${deposit.status === 'completed' ? 'bg-success' : deposit.status === 'rejected' ? 'bg-danger' : 'bg-warning text-dark'}">${deposit.status.toUpperCase()}</span>
        </div>`).join('')}</div>`;
}

function renderWithdrawalHistory(withdrawals) {
    const listDiv = document.getElementById('withdrawal-history-list');
    if (!listDiv) return;
    if (!withdrawals || withdrawals.length === 0) {
        listDiv.innerHTML = '<p class="text-muted">No withdrawal requests yet.</p>';
        return;
    }

    listDiv.innerHTML = `<div class="list-group">${withdrawals.map(withdrawal => `
    <div class="list-group-item d-flex justify-content-between align-items-center gap-2">
        <div class="text-truncate min-vw-0 w-100 me-2">
            <strong>$${Number(withdrawal.amount).toFixed(2)}</strong><br>
            <small class="text-muted d-block text-truncate">
                ${new Date(withdrawal.date_created).toLocaleDateString()} |
                ${escapeHtml(withdrawal.payment_type === 'mobile_money' ? 'Mobile Money' : 'Crypto')} |
                <span class="text-break">${escapeHtml(withdrawal.payment_type === 'mobile_money' ? (withdrawal.recipient_phone || 'Number unavailable') : (withdrawal.wallet_address || 'Wallet unavailable'))}</span>
            </small>
        </div>
            <span class="badge flex-shrink-0 ${withdrawal.status === 'completed' ? 'bg-success' : withdrawal.status === 'rejected' ? 'bg-danger' : 'bg-warning text-dark'}">
            ${escapeHtml(String(withdrawal.status || 'pending').toUpperCase())}
        </span>
    </div>`).join('')}</div>`;

}

function populateWithdrawalMethods(methods) {
    const selectEl = document.getElementById('withdraw-saved-wallet');
    if (!selectEl) return;

    // Save the current selection value
    const currentVal = selectEl.value;

    // Reset dropdown
    selectEl.innerHTML = '<option value="">Use a saved wallet</option>';

    if (methods && methods.length > 0) {
        methods.filter(method => method.method_type === 'crypto').forEach(method => {
            const option = document.createElement('option');
            option.value = method.account_number;
            option.textContent = `${method.account_name} (${method.account_number})`;
            selectEl.appendChild(option);
        });

        const mobileSelect = document.getElementById('withdraw-saved-mobile');
        if (mobileSelect) {
            mobileSelect.innerHTML = '<option value="">Use a saved mobile-money account</option>';
            methods.filter(method => method.method_type === 'mobile_money').forEach(method => {
                const option = document.createElement('option');
                option.value = method.account_number;
                option.dataset.name = method.account_name;
                option.textContent = `${method.account_name} (${method.account_number})`;
                mobileSelect.appendChild(option);
            });
        }

        // Restore selection if still valid
        selectEl.value = currentVal;
    }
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
