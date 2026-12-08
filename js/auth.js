// js/auth.js
let clerkInstance = null;

function getClerkFrontendApi(publishableKey) {
  const encoded = publishableKey.replace(/^pk_(test|live)_/, '');
  return atob(encoded).replace(/\$$/, '');
}

function loadClerkBrowserScript(publishableKey) {
  if (window.Clerk) return Promise.resolve(window.Clerk);

  const frontendApi = getClerkFrontendApi(publishableKey);

  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = `https://${frontendApi}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`;
    script.async = true;
    script.crossOrigin = 'anonymous';
    script.setAttribute('data-clerk-publishable-key', publishableKey);
    script.onload = () => resolve(window.Clerk);
    script.onerror = () => reject(new Error('Failed to load Clerk browser script'));
    document.head.appendChild(script);
  });
}

export async function initAuth({ onSignedIn, onSignedOut }) {
  const configRes = await fetch('/api/config');
  const { publishableKey } = await configRes.json();

  if (!publishableKey) {
    throw new Error('Missing CLERK_PUBLISHABLE_KEY from /api/config');
  }

  const clerk = await loadClerkBrowserScript(publishableKey);
  await clerk.load();
  console.log('Loaded Clerk version:', clerk.version);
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