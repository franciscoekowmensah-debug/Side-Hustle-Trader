(() => {
    const referralId = new URLSearchParams(window.location.search).get('ref');
    if (!referralId) return;

    document.querySelectorAll('a[href="login.html"], a[href="/login.html"]').forEach(link => {
        const target = new URL(link.getAttribute('href'), window.location.href);
        target.searchParams.set('ref', referralId);
        link.href = `${target.pathname}${target.search}${target.hash}`;
    });
})();