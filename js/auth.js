// js/auth.js
// Manages Clerk v6 browser initialization, sign-in gate visibility, and sign-out.
let clerkInstance = null;

/**
 * Extracts the Clerk Frontend API hostname from a publishable key
 * (e.g., pk_test_... -> base64 string ending with '$').
 */
function getClerkFrontendApi(publishableKey) {
  const encoded = publishableKey.replace(/^pk_(test|live)_/, '');
  return atob(encoded).replace(/\$$/, '');
}

/**
 * Loads an external script once and resolves when ready.
 */
function loadScript(src, attrs = {}) {
  return new Promise((resolve, reject) => {
    const existing = document.querySelector(`script[src="${src}"]`);
    if (existing) {
      if (existing.dataset.loaded === 'true') return resolve();
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener('error', () => reject(new Error(`Failed to load ${src}`)), { once: true });
      return;
    }

    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.crossOrigin = 'anonymous';
    Object.entries(attrs).forEach(([k, v]) => script.setAttribute(k, v));
    script.onload = () => {
      script.dataset.loaded = 'true';
      resolve();
    };
    script.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(script);
  });
}

/**
 * Loads Clerk v6 with UI components.
 */
async function loadClerkV6WithUi(publishableKey) {
  const frontendApi = getClerkFrontendApi(publishableKey);

  // UI bundle first (it registers window.__internal_ClerkUICtor)
  await loadScript(`https://${frontendApi}/npm/@clerk/ui@1/dist/ui.browser.js`);

  await loadScript(
    `https://${frontendApi}/npm/@clerk/clerk-js@6/dist/clerk.browser.js`,
    { 'data-clerk-publishable-key': publishableKey }
  );

  const clerk = window.Clerk;
  if (!clerk) {
    throw new Error('window.Clerk was not available after loading clerk.browser.js');
  }

  const ClerkUI = window.__internal_ClerkUICtor;
  if (!ClerkUI) {
    throw new Error('Clerk UI bundle did not register window.__internal_ClerkUICtor');
  }

  await clerk.load({ ui: { ClerkUI } });
  return clerk;
}

/**
 * Initializes the authentication system.
 */
export async function initAuth({ onSignedIn, onSignedOut }) {
  const configRes = await fetch('/api/config');
  const { publishableKey } = await configRes.json();

  if (!publishableKey) {
    throw new Error('Missing CLERK_PUBLISHABLE_KEY from /api/config');
  }

  const clerk = await loadClerkV6WithUi(publishableKey);
  clerkInstance = clerk;
  console.log('Loaded Clerk version:', clerk.version);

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

/**
 * Signs out the current user.
 */
export async function signOutUser() {
  if (clerkInstance) {
    await clerkInstance.signOut();
  }
}