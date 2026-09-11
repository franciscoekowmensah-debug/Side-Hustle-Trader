function escapeHtml(value) {
    return String(value ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

document.addEventListener('DOMContentLoaded', () => {
    loadDashboardDetails();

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
            const walletAddress = (walletInput.value.trim() || savedWallet).trim();

            if (isNaN(amount) || amount <= 0) {
                showToast('Please enter a valid withdrawal amount.', 'warning');
                return;
            }

            if (walletAddress.length < 20) {
                showToast('Please enter or select a valid crypto wallet address.', 'warning');
                return;
            }

            fetch('/api/withdraw', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ amount, wallet_address: walletAddress })
            })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    showToast(data.message, 'success');
                    // Reset input
                    document.getElementById('withdraw-amount').value = '';
                    document.getElementById('withdraw-wallet').value = '';
                    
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
            const proof = document.getElementById('deposit-proof').files[0];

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
                    document.getElementById('deposit-amount').value = '';
                    document.getElementById('deposit-proof').value = '';
                    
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
            });
        });
    }
});

function loadDashboardDetails() {
    fetch('/api/auth/me')
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                const user = data.user;
                
                // Update text displays
                document.getElementById('user-balance').textContent = user.balance.toFixed(2);
                document.getElementById('user-earnings').textContent = user.earnings.toFixed(2);
                document.getElementById('user-tier').textContent = user.tier_level || 'Level 1';
                document.getElementById('user-referrals').textContent = user.invites_count || 0;
                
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
                <span class="text-break">${withdrawal.wallet_address || 'Wallet unavailable'}</span>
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
