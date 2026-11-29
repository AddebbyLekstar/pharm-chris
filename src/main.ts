import { ArcadeApp } from './ui/arcade/ArcadeApp';

/**
 * Entry point. There is one game: the arcade-run shop.
 *
 * The first-person haggling build was removed on 29 Nov 2026. It duplicated the
 * same premise with a second control scheme, a second HUD and a second renderer,
 * and it doubled the surface that had to hold up on a phone. Every lesson worth
 * keeping from it — the handshake, the price objection, the trust cost of greed —
 * now lives inside the run as mechanics rather than as a parallel app.
 */

const MOUNT_ID = 'app';

function mount(): HTMLElement {
  const existing = document.getElementById(MOUNT_ID);
  if (existing) return existing;
  const el = document.createElement('div');
  el.id = MOUNT_ID;
  document.body.appendChild(el);
  return el;
}

function bootstrap(): void {
  const root = mount();
  root.innerHTML = '';
  const app = new ArcadeApp(root);
  const globals = window as unknown as Record<string, unknown>;
  globals.app = app;
  globals.arcadeApp = app;

  // ?mode=3d links and the old saved mode flag are dead ends now: strip them so
  // an old bookmark cannot land on a router that no longer exists.
  const url = new URL(window.location.href);
  if (url.searchParams.has('mode')) {
    url.searchParams.delete('mode');
    window.history.replaceState({}, '', url.toString());
  }
  try {
    localStorage.removeItem('pharm_chris_sim_mode');
  } catch {
    /* private mode: nothing to clean */
  }
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}

export { ArcadeApp };
