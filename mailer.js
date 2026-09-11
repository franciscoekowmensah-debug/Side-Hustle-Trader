const nodemailer = require('nodemailer');

const smtpUser = process.env.SMTP_USER;
const smtpPassword = process.env.SMTP_PASSWORD;
const mailFrom = process.env.MAIL_FROM || smtpUser;
const smtpHost = process.env.SMTP_HOST || 'mail.privateemail.com';
const smtpPort = Number(process.env.SMTP_PORT || 465);
const smtpSecure = process.env.SMTP_SECURE !== 'false';

const transporter = smtpUser && smtpPassword
    ? nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpSecure,
        auth: {
            user: smtpUser,
            pass: smtpPassword
        }
    })
    : null;

let configurationWarningLogged = false;

async function sendNotificationEmail({ to, title, message }) {
    if (!transporter || !mailFrom) {
        if (!configurationWarningLogged) {
            console.warn('Notification email disabled: configure SMTP_USER, SMTP_PASSWORD, and MAIL_FROM.');
            configurationWarningLogged = true;
        }
        return;
    }

    await transporter.sendMail({
        from: mailFrom,
        to,
        subject: `Side Hustle Trader: ${title}`,
        text: `${title}\n\n${message}`
    });
}

async function sendPasswordResetEmail({ to, resetUrl }) {
    if (!transporter || !mailFrom) {
        if (!configurationWarningLogged) {
            console.warn('Password reset email disabled: configure SMTP_USER, SMTP_PASSWORD, and MAIL_FROM.');
            configurationWarningLogged = true;
        }
        return;
    }

    await transporter.sendMail({
        from: mailFrom,
        to,
        subject: 'Side Hustle Trader: Reset your password',
        text: `We received a request to reset your Side Hustle Trader password.\n\nUse this link within one hour to create a new password:\n${resetUrl}\n\nIf you did not request this, you can ignore this email.`
    });
}

module.exports = { sendNotificationEmail, sendPasswordResetEmail };