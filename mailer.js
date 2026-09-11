const { Resend } = require('resend');

const resendApiKey = process.env.RESEND_API_KEY;
const mailFrom = process.env.MAIL_FROM;
const resend = resendApiKey ? new Resend(resendApiKey) : null;

let configurationWarningLogged = false;

async function sendEmail({ to, subject, text }) {
    if (!resend || !mailFrom) {
        if (!configurationWarningLogged) {
            console.warn('Email disabled: configure RESEND_API_KEY and MAIL_FROM.');
            configurationWarningLogged = true;
        }
        return;
    }

    const { error } = await resend.emails.send({
        from: mailFrom,
        to,
        subject,
        text
    });

    if (error) {
        throw new Error(error.message || 'Resend failed to send the email.');
    }
}

async function sendNotificationEmail({ to, title, message }) {
    await sendEmail({
        to,
        subject: `Side Hustle Trader: ${title}`,
        text: `${title}\n\n${message}`
    });
}

async function sendPasswordResetEmail({ to, resetUrl }) {
    await sendEmail({
        to,
        subject: 'Side Hustle Trader: Reset your password',
        text: `We received a request to reset your Side Hustle Trader password.\n\nUse this link within one hour to create a new password:\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`
    });
}

module.exports = { sendNotificationEmail, sendPasswordResetEmail };