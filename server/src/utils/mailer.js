const nodemailer = require('nodemailer');
const env = require('../config/environment');

const devOutbox = [];
const MAX_OUTBOX_SIZE = 50;

function resolveTransporter() {
  if (env.EMAIL_TRANSPORT === 'smtp') {
    const transportOptions = {
      host: env.SMTP_HOST,
      port: env.SMTP_PORT,
      secure: env.SMTP_SECURE,
    };

    if (env.SMTP_USER) {
      transportOptions.auth = {
        user: env.SMTP_USER,
        pass: env.SMTP_PASS,
      };
    }

    return nodemailer.createTransport(transportOptions);
  }

  // Dev/test safe jsonTransport: runs full Nodemailer MIME/JSON formatting without external SMTP calls
  return nodemailer.createTransport({ jsonTransport: true });
}

function getResetLink(resetToken) {
  const baseOrigin = env.CLIENT_URL.split(',')[0].trim().replace(/\/+$/, '');
  const baseResetUrl = env.FRONTEND_RESET_URL || `${baseOrigin}/reset-password`;
  const separator = baseResetUrl.includes('?') ? '&' : '?';
  return `${baseResetUrl}${separator}token=${encodeURIComponent(resetToken)}`;
}

async function sendPasswordResetEmail({
  toEmail,
  userName,
  resetToken,
  expiresMinutes = 15,
}) {
  const transporter = resolveTransporter();
  const resetUrl = getResetLink(resetToken);
  const safeName = String(userName || 'User').replace(/[<>]/g, '');

  const mailOptions = {
    from: env.EMAIL_FROM,
    to: toEmail,
    subject: 'RetailFlow ERP — Password Reset Request',
    text: [
      `Hello ${safeName},`,
      '',
      'We received a request to reset your RetailFlow ERP password.',
      `Use the link below within ${expiresMinutes} minutes to set a new password:`,
      resetUrl,
      '',
      'If you did not request this change, you can safely ignore this email.',
    ].join('\n'),
    html: [
      `<p>Hello ${safeName},</p>`,
      '<p>We received a request to reset your RetailFlow ERP password.</p>',
      `<p>Click <a href="${resetUrl}">Reset Password</a> within <strong>${expiresMinutes} minutes</strong> to choose a new password.</p>`,
      '<p>If you did not request this change, you can safely ignore this email.</p>',
    ].join(''),
  };

  const info = await transporter.sendMail(mailOptions);

  if (env.NODE_ENV !== 'production' && env.EMAIL_TRANSPORT === 'memory') {
    if (devOutbox.length >= MAX_OUTBOX_SIZE) {
      devOutbox.shift();
    }
    devOutbox.push({
      to: toEmail,
      subject: mailOptions.subject,
      resetUrl,
      sentAt: new Date().toISOString(),
    });
  }

  // Never log reset tokens, reset URLs, or credentials
  return {
    messageId: info.messageId || null,
    transport: env.EMAIL_TRANSPORT,
  };
}

function getTestOutbox() {
  if (env.NODE_ENV === 'production') {
    return [];
  }
  return [...devOutbox];
}

function clearTestOutbox() {
  devOutbox.length = 0;
}

module.exports = {
  sendPasswordResetEmail,
  getResetLink,
  getTestOutbox,
  clearTestOutbox,
};
