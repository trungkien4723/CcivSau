import { createServer } from 'vite';

const entry = process.argv[2];
if (!entry?.startsWith('/scripts/')) throw new Error('Pass a TypeScript entry below /scripts/.');
process.argv = [process.argv[0], entry, ...process.argv.slice(3)];
const server = await createServer({
  configFile: './vite.config.ts',
  // Simulations do not use HMR. Disable Vite's standalone hot channel entirely
  // so the runner works in sandboxed environments without loopback listeners.
  server: { middlewareMode: true, hmr: false, ws: false },
  appType: 'custom',
});
try {
  await server.ssrLoadModule(entry);
} finally {
  await server.close();
}
