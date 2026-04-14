#!/usr/bin/env node
/**
 * Publish a legal document to Firestore:
 *   node scripts/publishLegalDoc.js <docId> <version> <filePath>
 *
 * Requires GOOGLE_APPLICATION_CREDENTIALS or explicit service account JSON path.
 */

const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const admin = require("firebase-admin");

async function main() {
  if (process.argv.length < 5) {
    console.error("Usage: node scripts/publishLegalDoc.js <docId> <version> <filePath>");
    process.exit(1);
  }

  const [, , docId, version, filePath] = process.argv;

  // Initialize Admin SDK (uses GOOGLE_APPLICATION_CREDENTIALS by default)
  if (!admin.apps.length) {
  admin.initializeApp({
    credential: admin.credential.applicationDefault(),
    projectId: "hp24app1",
  });
}


  const db = admin.firestore();

  try {
    // 1) Read file content
    const absPath = path.resolve(filePath);
    if (!fs.existsSync(absPath)) {
      throw new Error(`File not found: ${absPath}`);
    }
    const content = fs.readFileSync(absPath, "utf8");

    // 2) Compute SHA256 hash
    const hash = crypto.createHash("sha256").update(content, "utf8").digest("hex");

    // 3) Save to Firestore
    const docRef = db.collection("legalDocuments").doc(docId);
    await docRef.set(
      {
        version,
        content,
        hash,
        updatedAt: admin.firestore.FieldValue.serverTimestamp(),
      },
      { merge: true }
    );

    console.log(`✅ Published ${docId} (version ${version})`);
    console.log(`   SHA256: ${hash}`);
    console.log(`   File: ${absPath}`);
  } catch (err) {
    console.error("❌ Error publishing legal doc:", err);
    process.exit(1);
  }
}

main();
