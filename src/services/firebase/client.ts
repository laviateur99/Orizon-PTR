import { getApps, initializeApp } from "firebase/app";
import { getFirestore, initializeFirestore } from "firebase/firestore";
import { browserSessionPersistence, getAuth, setPersistence } from "firebase/auth";
export const firebaseConfig = {
  apiKey: process.env.NEXT_PUBLIC_FIREBASE_API_KEY,
  authDomain: process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID,
  storageBucket: process.env.NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: process.env.NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID,
  appId: process.env.NEXT_PUBLIC_FIREBASE_APP_ID
};
const appEnvironment = process.env.NEXT_PUBLIC_APP_ENV;
const projectId = firebaseConfig.projectId || "";
if (appEnvironment === "test" && !/(test|staging|sandbox|demo)/i.test(projectId)) {
  throw new Error("Sécurité: la version de test refuse un projet Firebase qui ne porte pas un nom de test.");
}
const existingApp = getApps()[0];
export const app = existingApp ?? initializeApp(firebaseConfig);
// Safari peut attendre plusieurs secondes avant que la détection automatique de
// transport Firestore conclue que les flux réseau ne sont pas utilisables. En
// utilisant immédiatement le long polling dans Safari, les changements de page
// ne restent plus suspendus pendant cette détection. Chrome conserve le mode
// automatique existant.
const isSafari =
  typeof navigator !== "undefined" &&
  /Safari/i.test(navigator.userAgent) &&
  !/(Chrome|Chromium|CriOS|Edg|OPR|Android)/i.test(navigator.userAgent);
export const db = existingApp
    ? getFirestore(app)
    : initializeFirestore(
      app,
      isSafari
        ? { experimentalForceLongPolling: true }
        : { experimentalAutoDetectLongPolling: true },
    );
export const auth = getAuth(app);
// Conserver l'authentification uniquement pendant la session du navigateur.
// Fermer complètement Safari/Chrome exige ainsi une nouvelle connexion et le MFA.
export const authPersistenceReady = typeof window === "undefined"
  ? Promise.resolve()
  : setPersistence(auth, browserSessionPersistence);
