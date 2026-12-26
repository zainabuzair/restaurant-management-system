const nodemailer = require('nodemailer');
require('dotenv').config();

function createTransporter() {
  if (!process.env.SMTP_HOST) {
    return null;
  }
  return nodemailer.createTransport({
    host: process.env.SMTP_HOST,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER
      ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS }
      : undefined
  });
}

const transporter = createTransporter();

async function sendEmail({ to, subject, html, text }) {
  const from = process.env.EMAIL_FROM || 'BistroPulse RMS <noreply@bistropulse.local>';

  if (!transporter) {
    console.log('--- [MOCK EMAIL NOTIFICATION] ---');
    console.log(`To: ${to}`);
    console.log(`Subject: ${subject}`);
    console.log(text || html.replace(/<[^>]+>/g, ''));
    console.log('---------------------------------');
    return { mocked: true };
  }

  const info = await transporter.sendMail({ from, to, subject, text, html });
  return { mocked: false, messageId: info.messageId };
}

async function sendOrderConfirmationEmail({ to, customerName, orderNumber, totalAmount, status }) {
  return sendEmail({
    to,
    subject: `Order Confirmation — ${orderNumber}`,
    text: `Hi ${customerName}, your order ${orderNumber} ($${Number(totalAmount).toFixed(2)}) is now ${status}.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:540px;margin:auto;padding:24px;border:1px solid #e5e7eb;border-radius:8px;">
        <h2 style="margin:0 0 12px;color:#111827;">BistroPulse Order Confirmation</h2>
        <p>Hi <strong>${customerName}</strong>,</p>
        <p>Your order <strong>${orderNumber}</strong> has been received and is currently <strong>${status}</strong>.</p>
        <p style="font-size:18px;font-weight:bold;color:#b45309;">Total: $${Number(totalAmount).toFixed(2)}</p>
        <p style="color:#6b7280;font-size:12px;">Thank you for dining with BistroPulse.</p>
      </div>
    `
  });
}

async function sendPaymentReceiptEmail({ to, customerName, orderNumber, transactionRef, amount, method }) {
  return sendEmail({
    to,
    subject: `Payment Receipt — ${orderNumber} (${transactionRef})`,
    text: `Hi ${customerName}, we received $${Number(amount).toFixed(2)} via ${method} for order ${orderNumber}. Ref: ${transactionRef}.`,
    html: `
      <div style="font-family:Arial,sans-serif;max-width:540px;margin:auto;padding:24px;border:1px solid #e5e7eb;border-radius:8px;">
        <h2 style="margin:0 0 12px;color:#065f46;">Payment Receipt</h2>
        <p>Hi <strong>${customerName}</strong>,</p>
        <p>Payment confirmed for order <strong>${orderNumber}</strong>.</p>
        <ul>
          <li><strong>Transaction Ref:</strong> ${transactionRef}</li>
          <li><strong>Method:</strong> ${method}</li>
          <li><strong>Amount Paid:</strong> $${Number(amount).toFixed(2)}</li>
        </ul>
      </div>
    `
  });
}

module.exports = { sendEmail, sendOrderConfirmationEmail, sendPaymentReceiptEmail };
