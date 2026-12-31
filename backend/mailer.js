import nodemailer from "nodemailer";

const DEFAULT_NOTIFY_EMAIL = "srisailaxmi10@gmail.com";

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function getMailConfig() {
  const user = process.env.SMTP_USER?.trim() || "";
  const pass = process.env.SMTP_PASS?.trim() || "";
  const host = process.env.SMTP_HOST?.trim() || "smtp.gmail.com";
  const port = Number(process.env.SMTP_PORT || 587);
  const secure = process.env.SMTP_SECURE === "true" || port === 465;
  const from = process.env.SMTP_FROM?.trim() || user;
  const to = process.env.NOTIFY_EMAIL?.trim() || DEFAULT_NOTIFY_EMAIL;
  return { user, pass, host, port, secure, from, to, configured: Boolean(user && pass) };
}

let cachedTransporter = null;
let cachedConfigKey = "";

function getTransporter(config) {
  const key = `${config.host}:${config.port}:${config.secure}:${config.user}`;
  if (cachedTransporter && cachedConfigKey === key) return cachedTransporter;
  cachedTransporter = nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: { user: config.user, pass: config.pass }
  });
  cachedConfigKey = key;
  return cachedTransporter;
}

export function isMailerConfigured() {
  return getMailConfig().configured;
}

async function sendNotification({ subject, replyTo, rows, heading, intro }) {
  const config = getMailConfig();
  if (!config.configured) {
    console.warn(`[mailer] SMTP_USER / SMTP_PASS not set in backend/.env. Skipped email to ${config.to}: ${subject}`);
    return { sent: false, reason: "SMTP credentials not configured" };
  }
  const safeRows = rows.filter(([, value]) => value !== undefined && value !== null && String(value).trim() !== "");
  const text = [
    heading,
    intro,
    "",
    ...safeRows.map(([label, value]) => `${label}: ${value}`)
  ].join("\n");

  const htmlRows = safeRows.map(([label, value]) => `
    <tr>
      <td style="padding:10px 12px;border-bottom:1px solid #e7e2d7;font-weight:600;color:#4a4337;width:170px;vertical-align:top;">${escapeHtml(label)}</td>
      <td style="padding:10px 12px;border-bottom:1px solid #e7e2d7;color:#171811;white-space:pre-line;vertical-align:top;">${escapeHtml(value)}</td>
    </tr>
  `).join("");

  const html = `
    <div style="font-family:Arial,sans-serif;max-width:640px;margin:0 auto;border:1px solid #ddd6c5;border-radius:8px;overflow:hidden;background:#ffffff;">
      <div style="background:#11130f;color:#c9a66b;padding:20px 24px;">
        <div style="font-size:11px;letter-spacing:2px;text-transform:uppercase;">Sri Sai Laxmi Builders</div>
        <h2 style="margin:6px 0 0;color:#f5f2eb;font-size:20px;font-weight:600;">${escapeHtml(heading)}</h2>
      </div>
      <div style="padding:20px 24px;">
        <p style="margin:0 0 16px;color:#444;font-size:14px;line-height:1.5;">${escapeHtml(intro)}</p>
        <table style="width:100%;border-collapse:collapse;font-size:14px;">${htmlRows}</table>
      </div>
    </div>
  `;

  try {
    const transporter = getTransporter(config);
    await transporter.sendMail({
      from: config.from,
      to: config.to,
      replyTo: replyTo || undefined,
      subject,
      text,
      html
    });
    return { sent: true };
  } catch (error) {
    console.error("[mailer] Failed to send notification email:", error.message);
    return { sent: false, reason: error.message };
  }
}

export async function sendEnquiryNotification(enquiry) {
  const email = enquiry.email?.trim() || "";
  return sendNotification({
    subject: `New Customer Enquiry (#${enquiry.id}) — ${enquiry.name}`,
    replyTo: email || undefined,
    heading: `New Customer Enquiry #${enquiry.id}`,
    intro: "A customer submitted an enquiry on the Sri Sai Laxmi Builders website.",
    rows: [
      ["Customer Name", enquiry.name],
      ["Phone Number", enquiry.phone],
      ["Email", email || "Not provided"],
      ["Message", enquiry.message]
    ]
  });
}

export async function sendOrderNotification(order) {
  const email = order.email?.trim() || "";
  return sendNotification({
    subject: `New Order Request (#${order.id}) — ${order.customer_name}`,
    replyTo: email || undefined,
    heading: `New Order Request #${order.id}`,
    intro: "A customer submitted an order request on the Sri Sai Laxmi Builders website.",
    rows: [
      ["Customer Name", order.customer_name],
      ["Phone Number", order.phone],
      ["Email", email || "Not provided"],
      ["Address / Location", order.address || "Not provided"],
      ["Service Required", order.service_type],
      ["Order Details", order.order_details],
      ["Quantity / Size", order.quantity || "Not specified"],
      ["Budget", order.budget || "Not specified"]
    ]
  });
}
