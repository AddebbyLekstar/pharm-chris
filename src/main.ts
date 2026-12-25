import { Sim3DApp } from './ui/sim3d/Sim3DApp';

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
  const app = new Sim3DApp(root);
  const globals = window as unknown as Record<string, unknown>;
  globals.app = app;
}

if (document.readyState === 'loading') {
  document.addEventListener('DOMContentLoaded', bootstrap, { once: true });
} else {
  bootstrap();
}

export { Sim3DApp };
