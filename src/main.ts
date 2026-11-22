import './ui/styles.css';
import type { GameState } from './game/types';
import { showMainMenu } from './ui/menu';
import { GameApp } from './ui/app';

const root = document.getElementById('app');
if (!root) throw new Error('Missing #app element.');

let app: GameApp | null = null;

function startGame(state: GameState): void {
  app?.unmount();
  app = new GameApp(state);
  app.onExit = () => {
    app?.unmount();
    app = null;
    showMenu();
  };
  app.mount();
}

function showMenu(): void {
  showMainMenu(root!, { onStart: startGame });
}

showMenu();

// PWA service worker (production builds only).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch((err) => {
      console.warn('Service worker registration failed:', err);
    });
  });
}

// Save when the page is hidden, so mobile users do not lose progress.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden' && app) {
    import('./game/save').then(({ saveGame }) => saveGame(app!.state));
  }
});
