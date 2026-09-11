const resetParams = new URLSearchParams(window.location.search);
const resetToken = resetParams.get('token');
const referralId = resetParams.get('ref');
const forgotForm = document.getElementById('forgot-password-form');
const resetForm = document.getElementById('reset-password-form');
const resetTitle = document.getElementById('reset-title');
const resetDescription = document.getElementById('reset-description');
const backToLogin = document.getElementById('back-to-login');

if (referralId) {
    sessionStorage.setItem('referrerId', referralId);
    backToLogin.href = `login.html?ref=${encodeURIComponent(referralId)}`;
} else if (resetToken) {
    sessionStorage.removeItem('referrerId');
}

if (resetToken) {
    forgotForm.hidden = true;
    resetForm.hidden = false;
    resetTitle.textContent = 'Create a new password';
    resetDescription.textContent = 'Choose a new password with at least 8 characters.';
}

forgotForm.addEventListener('submit', async event => {
    event.preventDefault();
    try {
        const response = await fetch('/api/auth/forgot-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: document.getElementById('reset-email').value })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Unable to request a reset link.');
        showToast(data.message, 'success');
        forgotForm.reset();
    } catch (error) {
        showToast(error.message, 'error');
    }
});

resetForm.addEventListener('submit', async event => {
    event.preventDefault();
    const newPassword = document.getElementById('new-password').value;
    if (newPassword !== document.getElementById('confirm-new-password').value) {
        showToast('Passwords do not match.', 'error');
        return;
    }

    try {
        const response = await fetch('/api/auth/reset-password', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ token: resetToken, new_password: newPassword })
        });
        const data = await response.json();
        if (!response.ok) throw new Error(data.error || 'Unable to reset password.');
        showToast(data.message, 'success');
        setTimeout(() => { window.location.href = backToLogin.href; }, 1200);
    } catch (error) {
        showToast(error.message, 'error');
    }
});