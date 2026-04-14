require("dotenv").config();

const express = require("express");
const cors = require("cors");
const sgMail = require("@sendgrid/mail");

const app = express();

app.use(cors());
app.use(express.json());

const PORT = process.env.PORT || 3000;

const SENDGRID_API_KEY = process.env.SENDGRID_API_KEY;
const EMAIL_FROM = process.env.EMAIL_FROM;
const EMAIL_TO = process.env.EMAIL_TO;

if (!SENDGRID_API_KEY) {
  console.error("❌ Missing SENDGRID_API_KEY in environment variables.");
}

if (!EMAIL_FROM) {
  console.error("❌ Missing EMAIL_FROM in environment variables.");
}

if (!EMAIL_TO) {
  console.error("❌ Missing EMAIL_TO in environment variables.");
}

sgMail.setApiKey(SENDGRID_API_KEY);

// Health check route
app.get("/", (req, res) => {
  res.status(200).send("Handy People lead backend is running.");
});

app.post("/lead", async (req, res) => {
  try {
    const {
      name = "",
      phone = "",
      location = "",
      details = "",
      contact_method = "",
    } = req.body || {};

    // Basic validation
    if (!name.trim() || !phone.trim() || !location.trim() || !details.trim()) {
      return res.status(400).json({
        success: false,
        message: "Please complete all required fields.",
      });
    }

    console.log("📥 New lead received:", {
      name,
      phone,
      location,
      contact_method,
    });

    const subject = `New Lead | Handy People LLC`;

    const text = `New Job Request

Name: ${name}
Phone: ${phone}
Location: ${location}
Preferred Contact: ${contact_method || "Not specified"}

Details:
${details}

Submitted from:
https://handyppl.com/johnhager

Please follow up as soon as possible.
`;

    const html = `
      <div style="margin:0;padding:0;background:#f3f6f9;font-family:Arial,sans-serif;">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f3f6f9;padding:24px 0;">
          <tr>
            <td align="center">
              <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;background:#ffffff;border-radius:14px;overflow:hidden;border:1px solid #e5e7eb;">
                
                <tr>
                  <td style="background:#10b981;padding:22px 28px;">
                    <div style="font-size:24px;font-weight:700;color:#ffffff;">
                      Handy People LLC
                    </div>
                    <div style="font-size:14px;color:#d1fae5;margin-top:4px;">
                      New Job Request Received
                    </div>
                  </td>
                </tr>

                <tr>
                  <td style="padding:28px;">
                    <div style="font-size:20px;font-weight:700;color:#111827;margin-bottom:18px;">
                      New Lead
                    </div>

                    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">
                      <tr>
                        <td style="padding:10px 0;border-bottom:1px solid #e5e7eb;width:180px;font-weight:700;color:#111827;">Name</td>
                        <td style="padding:10px 0;border-bottom:1px solid #e5e7eb;color:#374151;">${escapeHtml(name)}</td>
                      </tr>
                      <tr>
                        <td style="padding:10px 0;border-bottom:1px solid #e5e7eb;font-weight:700;color:#111827;">Phone</td>
                        <td style="padding:10px 0;border-bottom:1px solid #e5e7eb;color:#374151;">
                          <a href="tel:${escapeHtml(phone)}" style="color:#1d4ed8;text-decoration:none;">${escapeHtml(phone)}</a>
                        </td>
                      </tr>
                      <tr>
                        <td style="padding:10px 0;border-bottom:1px solid #e5e7eb;font-weight:700;color:#111827;">Location</td>
                        <td style="padding:10px 0;border-bottom:1px solid #e5e7eb;color:#374151;">${escapeHtml(location)}</td>
                      </tr>
                      <tr>
                        <td style="padding:10px 0;border-bottom:1px solid #e5e7eb;font-weight:700;color:#111827;">Preferred Contact</td>
                        <td style="padding:10px 0;border-bottom:1px solid #e5e7eb;color:#374151;">${escapeHtml(contact_method || "Not specified")}</td>
                      </tr>
                    </table>

                    <div style="margin-top:24px;">
                      <div style="font-size:16px;font-weight:700;color:#111827;margin-bottom:8px;">Job Details</div>
                      <div style="background:#f9fafb;border:1px solid #e5e7eb;border-radius:10px;padding:16px;color:#374151;line-height:1.6;white-space:pre-wrap;">${escapeHtml(details)}</div>
                    </div>

                    <div style="margin-top:28px;padding:16px;background:#ecfdf5;border:1px solid #a7f3d0;border-radius:10px;color:#065f46;font-size:14px;">
                      Lead source: <strong>handyppl.com/johnhager</strong>
                    </div>

                    <div style="margin-top:24px;">
                      <a href="tel:${escapeHtml(phone)}" style="display:inline-block;background:#10b981;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:999px;font-weight:700;margin-right:10px;">
                        Call Lead
                      </a>
                      <a href="sms:${escapeHtml(phone)}" style="display:inline-block;background:#111827;color:#ffffff;text-decoration:none;padding:12px 18px;border-radius:999px;font-weight:700;">
                        Text Lead
                      </a>
                    </div>
                  </td>
                </tr>

                <tr>
                  <td style="padding:18px 28px;background:#f9fafb;border-top:1px solid #e5e7eb;color:#6b7280;font-size:12px;">
                    This notification was sent automatically from your John Hager lead page.
                  </td>
                </tr>

              </table>
            </td>
          </tr>
        </table>
      </div>
    `;

    const msg = {
      to: EMAIL_TO,
      from: {
        email: EMAIL_FROM,
        name: "Handy People LLC",
      },
      replyTo: EMAIL_FROM,
      subject,
      text,
      html,
    };

    await sgMail.send(msg);

    console.log("✅ Lead email sent successfully via SendGrid.");

    return res.status(200).json({
      success: true,
      message: "Request sent successfully.",
    });
  } catch (err) {
    console.error("❌ SENDGRID ERROR:", err.response?.body || err);

    return res.status(500).json({
      success: false,
      message: "Unable to send request right now. Please try again.",
    });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});

// Simple HTML escaping for email safety
function escapeHtml(value) {
  return String(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}