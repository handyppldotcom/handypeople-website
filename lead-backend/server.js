require("dotenv").config();

const express = require("express");
const bodyParser = require("body-parser");
const cors = require("cors");
const sgMail = require("@sendgrid/mail");

const app = express();

app.use(cors());
app.use(bodyParser.json());

const PORT = process.env.PORT || 3000;

sgMail.setApiKey(process.env.SENDGRID_API_KEY);

app.post("/lead", async (req, res) => {
  const { name, phone, location, details, contact_method } = req.body;

  try {
    const msg = {
      to: process.env.EMAIL_FROM,
      from: process.env.EMAIL_FROM,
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

    await sgMail.send(msg);

    console.log("📧 EMAIL SENT via SendGrid");

    res.status(200).json({
      success: true,
      message: "Email sent successfully",
    });
  } catch (err) {
    console.error("❌ SENDGRID ERROR:", err.response?.body || err);

    res.status(500).json({
      success: false,
      message: "Error sending email",
    });
  }
});

app.listen(PORT, () => {
  console.log(`🚀 Server running on port ${PORT}`);
});