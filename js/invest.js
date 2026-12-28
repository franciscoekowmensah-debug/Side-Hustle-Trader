document.addEventListener('DOMContentLoaded', () => {
    loadUserBalance();

    const plans = {
        Regular: 20,
        Silver: 35,
        Bronze: 50,
        Gold: 80,
        Diamond: 100,
        VIP: 180,
        VVIP: 250
    };

    document.querySelectorAll('.blog-item').forEach(card => {
        const title = card.querySelector('h4');
        const planName = title ? title.textContent.trim() : '';
        const amount = plans[planName];
        if (!amount) return;

        card.dataset.planName = planName;
        card.dataset.planAmount = amount;

        card.querySelectorAll('.project-img, .blog-plus-icon a, a.btn-primary, .my-4 a.h4').forEach(trigger => {
            trigger.setAttribute('href', '#');
            trigger.removeAttribute('data-lightbox');
            trigger.addEventListener('click', event => {
                event.preventDefault();
                event.stopPropagation();
                showPlanDetails(planName, amount);
            });
        });
    });
});

function showPlanDetails(planName, amount) {
    const dailyReturn = (amount * 0.05).toFixed(2);
    const predictionBonus = (amount * 0.005).toFixed(2);
    let modal = document.getElementById('planDetailsModal');
    if (!modal) {
        modal = document.createElement('div');
        modal.id = 'planDetailsModal';
        modal.className = 'modal fade';
        modal.tabIndex = -1;
        modal.innerHTML = `
            <div class="modal-dialog modal-dialog-centered">
                <div class="modal-content text-dark">
                    <div class="modal-header">
                        <h5 class="modal-title" id="plan-details-title"></h5>
                        <button type="button" class="btn-close" data-bs-dismiss="modal" aria-label="Close"></button>
                    </div>
                    <div class="modal-body">
                        <p id="plan-details-copy"></p>
                        <div class="alert alert-info mb-0">Each plan is active for 50 completed calls, whether correct or incorrect. Place a real 24-hour call each day to qualify for the 5% daily return. A correct call earns an additional 0.5% bonus; an incorrect call earns no bonus but still qualifies for the daily return.</div>
                    </div>
                    <div class="modal-footer">
                        <button type="button" class="btn btn-secondary" data-bs-dismiss="modal">Close</button>
                        <button type="button" class="btn btn-primary" id="confirm-plan-investment">Invest Now</button>
                    </div>
                </div>
            </div>`;
        document.body.appendChild(modal);
    }

    modal.querySelector('#plan-details-title').textContent = `${planName} Trading Tier`;
    modal.querySelector('#plan-details-copy').textContent = `Allocate $${amount.toFixed(2)} for managed trading. Place a real 24-hour call each day to qualify for the daily 5% return ($${dailyReturn}). A correct call earns an additional 0.5% bonus (+$${predictionBonus}); an incorrect call earns no bonus but still qualifies for the daily return.`;
    modal.querySelector('#confirm-plan-investment').onclick = () => investInPlan(planName, amount);
    const modalInstance = bootstrap.Modal.getInstance(modal) || new bootstrap.Modal(modal);
    modalInstance.show();
}

function investInPlan(planName, amount) {
    confirmDialog(`Are you sure you want to invest $${amount} in the ${planName} plan?`).then(confirmed => {
        if (!confirmed) return;

        fetch('/api/invest', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ plan_name: planName, amount })
        })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    showToast(data.message, 'success');
                    const modal = document.getElementById('planDetailsModal');
                    bootstrap.Modal.getInstance(modal)?.hide();
                    loadUserBalance();
                } else {
                    showToast(data.error || 'Failed to complete investment.', 'error');
                }
            })
            .catch(err => {
                console.error(err);
                showToast('An error occurred processing your investment.', 'error');
            });
    });
}

function loadUserBalance() {
    fetch('/api/auth/me')
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                document.getElementById('user-balance').textContent = data.user.balance.toFixed(2);
            }
        })
        .catch(err => console.error('Error fetching balance:', err));
}
