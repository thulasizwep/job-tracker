// ============================================================
// Firebase configuration — EXAMPLE
// Copy this file to config.js and fill in your own values.
// Get them from:
//   Firebase Console → Project settings (⚙️) → General
//   → Your apps → Web app → SDK setup and configuration → Config
// ============================================================

export const firebaseConfig = {
  apiKey: "YOUR_API_KEY",
  authDomain: "YOUR_PROJECT.firebaseapp.com",
  projectId: "YOUR_PROJECT_ID",
  storageBucket: "YOUR_PROJECT.appspot.com",
  messagingSenderId: "YOUR_SENDER_ID",
  appId: "YOUR_APP_ID"
};

// Default goal settings for new users
export const DEFAULT_SETTINGS = {
  weeklyApps: 5,
  monthlyInterviews: 2,
  followDays: 10
};