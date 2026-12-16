// ============================================================
// Authentication — email/password sign-in, register, reset
// ============================================================
import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.0/firebase-app.js";
import {
  getAuth, createUserWithEmailAndPassword, signInWithEmailAndPassword,
  signOut, onAuthStateChanged, sendPasswordResetEmail
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-auth.js";
import { firebaseConfig } from "./config.js";

const firebaseApp = initializeApp(firebaseConfig);
export const auth = getAuth(firebaseApp);
export { firebaseApp };

/* ---------- Auth UI state ---------- */
let mode = "login"; // "login" | "register"

const authScreen = document.getElementById("authScreen");
const appScreen  = document.getElementById("appScreen");
const authForm   = document.getElementById("authForm");
const authEmail  = document.getElementById("authEmail");
const authPass   = document.getElementById("authPassword");
const authConfirm= document.getElementById("authConfirm");
const authSubmit = document.getElementById("authSubmit");
const authError  = document.getElementById("authError");
const resetBtn   = document.getElementById("resetPassword");
const signOutBtn = document.getElementById("signOutBtn");
const confirmLbl = document.querySelector(".confirm-field");

/* ---------- Switch between Sign in / Create account ---------- */
document.querySelectorAll(".auth-tab").forEach(tab => {
  tab.addEventListener("click", () => {
    mode = tab.dataset.mode;
    document.querySelectorAll(".auth-tab").forEach(t => t.classList.toggle("active", t === tab));
    authSubmit.textContent = mode === "login" ? "Sign in" : "Create account";
    confirmLbl.hidden = mode === "login";
    authPass.autocomplete = mode === "login" ? "current-password" : "new-password";
    showError("");
  });
});

function showError(msg) {
  if (!msg) { authError.hidden = true; authError.textContent = ""; return; }
  authError.textContent = msg;
  authError.hidden = false;
}

function friendlyAuthError(err) {
  const map = {
    "auth/invalid-email": "That email address doesn't look right.",
    "auth/user-not-found": "No account with that email. Try creating one.",
    "auth/wrong-password": "Incorrect password.",
    "auth/invalid-credential": "Incorrect email or password.",
    "auth/email-already-in-use": "That email is already registered. Try signing in.",
    "auth/weak-password": "Password must be at least 6 characters.",
    "auth/too-many-requests": "Too many attempts. Wait a minute and try again.",
    "auth/network-request-failed": "Network problem. Check your connection.",
    "auth/operation-not-allowed": "Email sign-in isn't enabled in Firebase console."
  };
  return map[err.code] || err.message || "Something went wrong. Try again.";
}


/* ---------- Submit login / register ---------- */
authForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  showError("");
  const email = authEmail.value.trim();
  const password = authPass.value;

  if (!email || !password) { showError("Enter your email and password."); return; }
  if (mode === "register" && password !== authConfirm.value) {
    showError("Passwords don't match."); return;
  }
  if (mode === "register" && password.length < 6) {
    showError("Password must be at least 6 characters."); return;
  }

  authSubmit.disabled = true;
  authSubmit.textContent = mode === "login" ? "Signing in…" : "Creating account…";

  try {
    let cred;
    if (mode === "login") {
      cred = await signInWithEmailAndPassword(auth, email, password);
    } else {
      cred = await createUserWithEmailAndPassword(auth, email, password);
    }

    // Switch screens immediately. Do not wait for onAuthStateChanged —
    // it can lag behind, and if it never fires the UI stays stuck.
    if (cred && cred.user) {
      authScreen.hidden = true;
      appScreen.hidden = false;
      window.dispatchEvent(new CustomEvent("user-signed-in", {
        detail: { uid: cred.user.uid, email: cred.user.email }
      }));
    }
  } catch (err) {
    console.error("[auth] sign-in error:", err.code, err.message);
    showError(friendlyAuthError(err));
  } finally {
    authSubmit.disabled = false;
    authSubmit.textContent = mode === "login" ? "Sign in" : "Create account";
  }
});

/* ---------- Password reset ---------- */
resetBtn.addEventListener("click", async () => {
  const email = authEmail.value.trim();
  if (!email) { showError("Enter your email first, then click 'Forgot password'."); return; }
  try {
    await sendPasswordResetEmail(auth, email);
    showError("");
    alert("Password reset email sent to " + email);
  } catch (err) {
    showError(friendlyAuthError(err));
  }
});

/* ---------- Sign out ---------- */
signOutBtn.addEventListener("click", () => signOut(auth));

/* ---------- Auth state watcher ---------- */
onAuthStateChanged(auth, (user) => {
  if (user) {
    authScreen.hidden = true;
    appScreen.hidden = false;
    // Notify the rest of the app
    window.dispatchEvent(new CustomEvent("user-signed-in", { detail: { uid: user.uid, email: user.email } }));
  } else {
    authScreen.hidden = false;
    appScreen.hidden = true;
    authForm.reset();
    showError("");
    window.dispatchEvent(new CustomEvent("user-signed-out"));
  }
});