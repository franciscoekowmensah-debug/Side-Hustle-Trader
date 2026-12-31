const { Resend } = require('resend');
const fs = require('fs');
const path = require('path');

const resendApiKey = process.env.RESEND_API_KEY;
const mailFrom = process.env.MAIL_FROM;
const resend = resendApiKey ? new Resend(resendApiKey) : null;
const logoContentId = 'side-hustle-trader-logo';
const logoContent = fs.readFileSync(path.join(__dirname, 'img', 'logo.png'));

let configurationWarningLogged = false;

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function getTimeAwareGreeting(name) {
    const hour = new Date().getHours();
    const greetings = hour >= 5 && hour < 12
        ? ['Good morning', 'Hello', 'Hi']
        : hour >= 12 && hour < 17
            ? ['Good afternoon', 'Hello', 'Hi']
            : ['Good evening', 'Hello', 'Hi'];
    const recipientName = typeof name === 'string' && name.trim() ? name.trim() : 'there';

    return `${greetings[Math.floor(Math.random() * greetings.length)]} ${recipientName},`;
}

function wrapEmailContent(content) {
    return `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="margin:0;padding:32px 16px;background-color:#f4f7f9;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#334155;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
        <tr>
            <td align="center">
                <table role="presentation" width="600" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background-color:#ffffff;border-radius:10px;border:1px solid #e2e8f0;overflow:hidden;box-shadow:0 4px 12px rgba(15,23,42,0.04);border-collapse:separate;">
                    <!-- Brand Header -->
                    <tr>
                        <td align="center" style="padding:32px 24px 24px;border-bottom:1px solid #edf2f7;">
                            <img src="cid:${logoContentId}" alt="Side Hustle Trader" width="220" style="display:block;width:220px;max-width:100%;height:auto;border:0;">
                        </td>
                    </tr>
                    <!-- Main Content -->
                    <tr>
                        <td style="padding:32px 40px 36px;font-size:15px;line-height:1.65;color:#334155;">
                            ${content}
                        </td>
                    </tr>
                    <!-- Footer -->
                    <tr>
                        <td align="center" style="padding:20px 40px;background-color:#f8fafc;border-top:1px solid #edf2f7;font-size:12px;line-height:1.5;color:#94a3b8;">
                            &copy; ${new Date().getFullYear()} Side Hustle Trader. All rights reserved.<br>
                            Automated notification &bull; Please do not reply directly to this email.
                        </td>
                    </tr>
                </table>
            </td>
        </tr>
    </table>
</body>
</html>`;
}

async function sendEmail({ to, subject, text, html }) {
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
        text,
        html,
        attachments: [{
            filename: 'logo.png',
            content: logoContent,
            contentType: 'image/png',
            contentId: logoContentId
        }]
    });

    if (error) {
        throw new Error(error.message || 'Resend failed to send the email.');
    }
}

async function sendNotificationEmail({ to, name, title, message }) {
    const greeting = getTimeAwareGreeting(name);
    const safeTitle = escapeHtml(title);
    const safeMessage = escapeHtml(message).replace(/\r?\n/g, '<br>');

    await sendEmail({
        to,
        subject: `Side Hustle Trader: ${title}`,
        text: `${greeting}\n\n${title}\n\n${message}`,
        html: wrapEmailContent(
            `<p style="margin:0 0 16px;">${escapeHtml(greeting)}</p>` +
            `<h1 style="margin:0 0 16px;font-size:20px;font-weight:600;color:#0f172a;letter-spacing:-0.01em;">${safeTitle}</h1>` +
            `<div style="padding:16px 20px;background-color:#f8fafc;border-left:3px solid #38bdf8;border-radius:4px;color:#1e293b;">${safeMessage}</div>`
        )
    });
}

async function sendPasswordResetEmail({ to, name, resetUrl }) {
    const greeting = getTimeAwareGreeting(name);
    const safeUrl = escapeHtml(resetUrl);

    await sendEmail({
        to,
        subject: 'Side Hustle Trader: Reset your password',
        text: `${greeting}\n\nWe received a request to reset your Side Hustle Trader password.\n\nUse this link within one hour to create a new password:\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`,
        html: wrapEmailContent(
            `<p style="margin:0 0 16px;">${escapeHtml(greeting)}</p>` +
            `<h1 style="margin:0 0 16px;font-size:20px;font-weight:600;color:#0f172a;letter-spacing:-0.01em;">Reset your password</h1>` +
            `<p style="margin:0 0 16px;">We received a request to reset your Side Hustle Trader password.</p>` +
            `<p style="margin:0 0 24px;">Click the button below within <strong>one hour</strong> to create a new password:</p>` +
            `<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 24px;">` +
                `<tr>` +
                    `<td align="center" style="border-radius:6px;background-color:#0ea5e9;">` +
                        `<a href="${safeUrl}" target="_blank" style="display:inline-block;padding:12px 26px;font-size:15px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:6px;">Reset Password</a>` +
                    `</td>` +
                `</tr>` +
            `</table>` +
            `<p style="margin:0 0 16px;font-size:13px;color:#64748b;">If the button doesn't work, copy and paste this link into your browser:<br>` +
                `<a href="${safeUrl}" style="color:#0ea5e9;word-break:break-all;">${safeUrl}</a>` +
            `</p>` +
            `<p style="margin:0;font-size:13px;color:#64748b;">If you did not request this, you can safely ignore this email.</p>`
        )
    });
}

module.exports = { sendNotificationEmail, sendPasswordResetEmail };