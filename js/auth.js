// js/auth.js
let clerkInstance = null;

export async function initAuth({ onSignedIn, onSignedOut }) {
  const configRes = await fetch('/api/config');
  const { publishableKey } = await configRes.json();

  if (!publishableKey) {
    throw new Error('Missing CLERK_PUBLISHABLE_KEY from /api/config');
  }

  const { Clerk } = await import('https://cdn.jsdelivr.net/npm/@clerk/clerk-js@latest/+esm');
  const clerk = new Clerk(publishableKey);
  await clerk.load();
  clerkInstance = clerk;

  const authGate = document.getElementById('auth-gate');
  const signInContainer = document.getElementById('clerk-sign-in');

  const handleState = async () => {
    if (clerk.user) {
      authGate?.classList.add('hidden');
      if (signInContainer) clerk.unmountSignIn(signInContainer);
      await onSignedIn(clerk.user);
    } else {
      authGate?.classList.remove('hidden');
      if (signInContainer) {
        clerk.mountSignIn(signInContainer);
      }
      await onSignedOut();
    }
  };

  clerk.addListener(handleState);
  await handleState();
}

export async function signOutUser() {
  if (clerkInstance) {
    await clerkInstance.signOut();
  }
}

export async function getAuthHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  if (clerkInstance?.session) {
    const token = await clerkInstance.session.getToken();
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
  }
  return headers;
}