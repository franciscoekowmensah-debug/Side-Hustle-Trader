document.addEventListener('DOMContentLoaded', () => {
    fetch('/api/auth/me')
        .then(res => res.json())
        .then(data => {
            if (data.success) {
                const user = data.user;
                
                // Update invite count
                const inviteCountEl = document.getElementById('invite-count');
                if (inviteCountEl) {
                    inviteCountEl.textContent = user.invites_count || 0;
                }

                // Generate the public services URL with this user's referral ID.
                const refLinkEl = document.getElementById('referral-link');
                if (refLinkEl) {
                    const refUrl = `https://www.sidehustle-trader.com?ref=${encodeURIComponent(user.id)}`;
                    refLinkEl.value = refUrl;
                    const servicesLink = document.getElementById('services-referral-link');
                    if (servicesLink) {
                        servicesLink.href = refUrl;
                        servicesLink.textContent = refUrl;
                    }
                    configureShareLinks(refUrl);
                }
            }
        })
        .catch(err => console.error('Error fetching invite data:', err));

    // Copy referral link button
    const copyBtn = document.getElementById('copy-ref-btn');
    if (copyBtn) {
        copyBtn.addEventListener('click', (e) => {
            e.preventDefault();
            const refLinkEl = document.getElementById('referral-link');
            if (refLinkEl && refLinkEl.value) {
                refLinkEl.select();
                refLinkEl.setSelectionRange(0, 99999); // For mobile devices
                
                navigator.clipboard.writeText(refLinkEl.value)
                    .then(() => {
                        showToast('Referral link copied to clipboard!', 'success');
                    })
                    .catch(err => {
                        console.error('Failed to copy text: ', err);
                        showToast('Failed to copy. Please manually copy the link text.', 'error');
                    });
            }
        });
    }

    function configureShareLinks(refUrl) {
        const shareText = "Ever heard heard of TRADING yet you don’t know where to start from or afraid to lose your money to the markets. Join SIDE HUSTLE TRADER for a risk free investment trading. Sit back relax and enjoy your daily returns.";
        const encodedUrl = encodeURIComponent(refUrl);
        const encodedText = encodeURIComponent(shareText);
        const shareTargets = {
            'share-telegram': `https://t.me/share/url?url=${encodedUrl}&text=${encodedText}`,
            'share-whatsapp': `https://wa.me/?text=${encodeURIComponent(`${shareText} ${refUrl}`)}`,
            'share-facebook': `https://www.facebook.com/sharer/sharer.php?u=${encodedUrl}`,
            'share-x': `https://twitter.com/intent/tweet?text=${encodedText}&url=${encodedUrl}`
        };
        Object.entries(shareTargets).forEach(([id, href]) => {
            const link = document.getElementById(id);
            if (link) link.href = href;
        });

        const shareButton = document.getElementById('share-ref-btn');
        if (shareButton) {
            shareButton.addEventListener('click', async () => {
                if (!navigator.share) {
                    showToast('Use one of the social buttons or copy the link to share it.', 'info');
                    return;
                }
                try {
                    await navigator.share({ title: 'Side Hustle Trader', text: shareText, url: refUrl });
                } catch (error) {
                    if (error.name !== 'AbortError') showToast('Unable to open the share menu.', 'error');
                }
            });
        }
    }
});
