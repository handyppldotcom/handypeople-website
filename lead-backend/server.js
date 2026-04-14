require("dotenv").config();

const express = require("express");
const bodyParser = require("body-parser");
const nodemailer = require("nodemailer");
const cors = require("cors");

const app = express();

app.use(cors());
app.use(bodyParser.json());

const GMAIL_USER = process.env.EMAIL_USER;
const GMAIL_APP_PASSWORD = process.env.EMAIL_PASS;
const PORT = process.env.PORT || 3000;

const transporter = nodemailer.createTransport({
  service: "gmail",
  auth: {
    user: GMAIL_USER,
    pass: GMAIL_APP_PASSWORD,
  },
});

transporter.verify((error) => {
  if (error) {
    console.error("❌ EMAIL CONFIG ERROR:", error);
  } else {
    console.log("✅ Email server is ready");
  }
});

app.post("/lead", async (req, res) => {
  const { name, phone, location, details, contact_method } = req.body;

  try {
    const mailOptions = {
      from: `"Handy People LLC" <${GMAIL_USER}>`,
      to: GMAIL_USER,
      subject: "🔥 NEW LEAD - Handy People LLC",
      text: `🔥 NEW JOB REQUEST 🔥

Name: ${name || ""}
Phone: ${phone || ""}
Location: ${location || ""}

Details:
${details || ""}

Preferred Contact: ${contact_method || ""}

-------------------------
Respond ASAP`,
    };

    const info = await transporter.sendMail(mailOptions);
    console.log("📧 EMAIL SENT:", info.response);

    res.status(200).json({
      success: true,
      message: "Email sent successfully",
    });
  } catch (err) {
    console.error("❌ EMAIL ERROR:", err);

    res.status(500).json({
      success: false,
      message: "Error sending email",
    });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});