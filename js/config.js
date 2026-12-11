// ─────────────────────────────────────────────────────────────────────────
// Team settings. Edit these, commit, and the site updates.
// ─────────────────────────────────────────────────────────────────────────
export const TEAM = {
  // Used as the Firestore folder for this team. Keep it short, lowercase, no spaces.
  id: 'u13-majors',
  name: 'Wilmot Thunder',
  division: 'U13 Majors',
  abbr: 'WLMT',
  // Defaults for new games. Staff can change these in Settings, and per game.
  innings: 7,
  runLimit: 0, // max runs per half-inning, 0 = no limit
  openLast: true, // true = no run limit in the last inning and extra innings
};

// ─────────────────────────────────────────────────────────────────────────
// Firebase web config. Paste the block from:
// Firebase console → Project settings → Your apps → Web app → SDK setup → Config
// Leave as null to run in demo mode (data stays in this browser only).
// ─────────────────────────────────────────────────────────────────────────
export const FIREBASE = {
  apiKey: 'AIzaSyBljwQrHYZvgruYsOjW7Op8HJHlryxYzM8',
  authDomain: 'wilmot-thunder-78854.firebaseapp.com',
  projectId: 'wilmot-thunder-78854',
  storageBucket: 'wilmot-thunder-78854.firebasestorage.app',
  messagingSenderId: '1004878787237',
  appId: '1:1004878787237:web:a8f5d3befe5d2b57b0134c',
};

// Add ?demo to the address to try the app with sample data instead of Firebase.
export const DEMO = typeof location !== 'undefined' && new URLSearchParams(location.search).has('demo');
