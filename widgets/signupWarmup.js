// /widgets/signupWarmup.js
// Preloads + parses all signup step modules so transitions are instant.

const MODULES = [
  "/widgets/uiSheet.js",
  "/widgets/nameSheet.js",
  "/widgets/emailSheet.js",
  "/widgets/tosSheet.js",
  "/widgets/paymentMethodSheet.js",
  "/widgets/runPostVerifySignupFlow.js",

  // ✅ correct location (you have it inside signupSteps)
  "/widgets/signupSteps/legalLoader.js",
];

export function warmSignupSteps() {
  for (const p of MODULES) {
    import(p).catch(() => {});
  }
}
