let switchCtn = document.querySelector("#switch-cnt");
let switchC1 = document.querySelector("#switch-c1");
let switchC2 = document.querySelector("#switch-c2");
let switchCircle = document.querySelectorAll(".switch__circle");
let switchBtn = document.querySelectorAll(".switch-btn");
let aContainer = document.querySelector("#a-container");
let bContainer = document.querySelector("#b-container");

// Start on sign-in while retaining the template's existing switch animation.
switchCtn.classList.add("is-txr");
switchCircle.forEach(circle => circle.classList.add("is-txr"));
switchC1.classList.add("is-hidden");
switchC2.classList.remove("is-hidden");
aContainer.classList.add("is-txl");
bContainer.classList.add("is-txl", "is-z200");

document.querySelectorAll('.form__icons').forEach(iconGroup => {
    iconGroup.innerHTML = `
            <a class="form__icon" href="https://t.me/+EnMud8XFaCQ3ZGI0" aria-label="Telegram"><i class="fab fa-telegram"></i></a>`;

        // <a class="form__icon" href="https://www.facebook.com" aria-label="Facebook"><i class="fab fa-facebook-f"></i></a>
        // <a class="form__icon" href="https://www.linkedin.com" aria-label="LinkedIn"><i class="fab fa-linkedin-in"></i></a>
        // <a class="form__icon" href="https://twitter.com" aria-label="Twitter"><i class="fab fa-twitter"></i></a>
});

let changeForm = (e) => {
    switchCtn.classList.add("is-gx");
    setTimeout(function(){
        switchCtn.classList.remove("is-gx");
    }, 1500)

    switchCtn.classList.toggle("is-txr");
    switchCircle[0].classList.toggle("is-txr");
    switchCircle[1].classList.toggle("is-txr");

    switchC1.classList.toggle("is-hidden");
    switchC2.classList.toggle("is-hidden");
    aContainer.classList.toggle("is-txl");
    bContainer.classList.toggle("is-txl");
    bContainer.classList.toggle("is-z200");
}

// Parse ref parameter from URL and store it in sessionStorage
const urlParams = new URLSearchParams(window.location.search);
const ref = urlParams.get('ref');
if (ref) {
    sessionStorage.setItem('referrerId', ref);
}

const preserveReferral = (url) => {
    const referralId = urlParams.get('ref') || sessionStorage.getItem('referrerId');
    if (!referralId) return url;
    const target = new URL(url, window.location.href);
    target.searchParams.set('ref', referralId);
    return `${target.pathname}${target.search}${target.hash}`;
};

const forgotPasswordLink = document.getElementById('forgot-password-link');
if (forgotPasswordLink) {
    forgotPasswordLink.href = preserveReferral(forgotPasswordLink.getAttribute('href'));
}

let mainF = (e) => {
    for (var i = 0; i < switchBtn.length; i++)
        switchBtn[i].addEventListener("click", changeForm);

    // Sign Up Form Submission
    const signupForm = document.getElementById('a-form');
    if (signupForm) {
        signupForm.addEventListener('submit', (event) => {
            event.preventDefault();
            const termsCheckbox = document.getElementById('signup-terms');
            const name = document.getElementById('signup-name').value;
            const email = document.getElementById('signup-email').value;
            const password = document.getElementById('signup-password').value;
            const confirmPassword = document.getElementById('signup-confirm-password').value;
            const referrerId = sessionStorage.getItem('referrerId');

            if (!termsCheckbox.checked) {
                showToast('Please agree to the Terms and Conditions.', 'error');
                return;
            }

            if (password !== confirmPassword) {
                showToast('Passwords do not match.', 'error');
                return;
            }

            fetch('/api/auth/register', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ name, email, password, referrerId })
            })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    sessionStorage.removeItem('referrerId');
                    showToast('Registration successful! Redirecting...', 'success');
                    setTimeout(() => {
                        window.location.href = '/profile.html';
                    }, 1200);
                } else {
                    showToast(data.error || 'Registration failed.', 'error');
                }
            })
            .catch(err => {
                console.error(err);
                showToast('An error occurred during registration.', 'error');
            });
        });
    }
// Terms and Conditions Modal
    const termsModal = document.getElementById('terms-modal');
    const termsLink = document.getElementById('terms-link');
    const closeTermsModal = () => {
        termsModal.classList.remove('is-open');
        termsModal.setAttribute('aria-hidden', 'true');
    };

    termsLink.addEventListener('click', async () => {
        try {
            await window.loadLegalDocuments();
        } catch (error) {
            console.error('Failed to load legal documents.', error);
            showToast('Unable to load legal documents. Please try again.', 'error');
        }
        termsModal.classList.add('is-open');
        termsModal.setAttribute('aria-hidden', 'false');
    });
    document.getElementById('terms-modal-close').addEventListener('click', closeTermsModal);
    document.getElementById('terms-modal-agree').addEventListener('click', closeTermsModal);
    termsModal.addEventListener('click', (event) => {
        if (event.target === termsModal) closeTermsModal();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && termsModal.classList.contains('is-open')) closeTermsModal();
    });

// Privacy Policy Modal
    const privacyModal = document.getElementById('privacy-modal');
    const privacyLink = document.getElementById('privacy-link');
    const closePrivacyModal = () => {
        privacyModal.classList.remove('is-open');
        privacyModal.setAttribute('aria-hidden', 'true');
    };

    privacyLink.addEventListener('click', async () => {
        try {
            await window.loadLegalDocuments();
        } catch (error) {
            console.error('Failed to load legal documents.', error);
            showToast('Unable to load legal documents. Please try again.', 'error');
        }
        privacyModal.classList.add('is-open');
        privacyModal.setAttribute('aria-hidden', 'false');
    });
    document.getElementById('privacy-modal-close').addEventListener('click', closePrivacyModal);
    document.getElementById('privacy-modal-agree').addEventListener('click', closePrivacyModal);
    privacyModal.addEventListener('click', (event) => {
        if (event.target === privacyModal) closePrivacyModal();
    });
    document.addEventListener('keydown', (event) => {
        if (event.key === 'Escape' && privacyModal.classList.contains('is-open')) closePrivacyModal();
    });

    // Sign In Form Submission
    const signinForm = document.getElementById('b-form');
    if (signinForm) {
        signinForm.addEventListener('submit', (event) => {
            event.preventDefault();
            const email = document.getElementById('signin-email').value;
            const password = document.getElementById('signin-password').value;

            fetch('/api/auth/login', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password })
            })
            .then(res => res.json())
            .then(data => {
                if (data.success) {
                    showToast('Logged in successfully! Redirecting...', 'success');
                    setTimeout(() => {
                        // If server indicated the user is an admin, go to admin dashboard
                        if (data.is_admin) {
                            window.location.href = '/admin.html';
                        } else {
                            window.location.href = '/home.html';
                        }
                    }, 1000);
                } else {
                    showToast(data.error || 'Invalid credentials.', 'error');
                }
            })
            .catch(err => {
                console.error(err);
                showToast('An error occurred during login.', 'error');
            });
        });
    }
}

window.addEventListener("load", mainF);
