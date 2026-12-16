// ============================================================
// Firestore data layer — replaces localStorage entirely.
// Every user's data lives under: users/{uid}/applications/{id}
// and users/{uid}/meta/settings
// ============================================================
import { firebaseApp } from "./auth.js";
import {
  getFirestore, collection, doc, setDoc, deleteDoc,
  onSnapshot, getDoc
} from "https://www.gstatic.com/firebasejs/10.12.0/firebase-firestore.js";
import { DEFAULT_SETTINGS } from "./config.js";

export const db = getFirestore(firebaseApp);

let uid = null;
let unsubApps = null;
let unsubSettings = null;

/** Point the db layer at a signed-in user. */
export function attachUser(userId, callbacks) {
  detachUser();
  uid = userId;
  const appsRef = collection(db, "users", uid, "applications");
  const settingsRef = doc(db, "users", uid, "meta", "settings");

  unsubApps = onSnapshot(appsRef,
    (snap) => {
      const apps = snap.docs.map(d => ({ id: d.id, ...d.data() }));
      callbacks.onApps(apps, { fromCache: snap.metadata.fromCache });
    },
    (err) => callbacks.onError(err)
  );

  unsubSettings = onSnapshot(settingsRef,
    (snap) => {
      const data = snap.exists() ? snap.data() : null;
      callbacks.onSettings(data || DEFAULT_SETTINGS);
    },
    (err) => callbacks.onError(err)
  );
}

export function detachUser() {
  if (unsubApps) { unsubApps(); unsubApps = null; }
  if (unsubSettings) { unsubSettings(); unsubSettings = null; }
  uid = null;
}

/** Save or update one application. */
export async function saveApp(app) {
  if (!uid) throw new Error("Not signed in");
  await setDoc(doc(db, "users", uid, "applications", app.id), stripId(app), { merge: true });
}

/** Delete one application. */
export async function deleteApp(id) {
  if (!uid) throw new Error("Not signed in");
  await deleteDoc(doc(db, "users", uid, "applications", id));
}

/** Save settings (goals). */
export async function saveSettings(settings) {
  if (!uid) throw new Error("Not signed in");
  await setDoc(doc(db, "users", uid, "meta", "settings"), settings, { merge: true });
}

/** Delete every application for this user (account data wipe). */
export async function wipeAllApps(apps) {
  await Promise.all(apps.map(a => deleteApp(a.id)));
}

function stripId(obj) {
  const { id, ...rest } = obj;
  return rest;
}