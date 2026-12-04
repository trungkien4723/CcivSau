# Deploying CcivSau to Cloudflare Pages

## Prerequisites

- Node 20+
- A Cloudflare API token with Pages deploy permissions saved at `~/.cloudflare-token`.

## Build

```bash
npm run build   # outputs to dist/
```

## Deploy

```bash
CLOUDFLARE_API_TOKEN=$(cat ~/.cloudflare-token) \
  npx wrangler pages deploy dist --project-name civsau --branch main
```

Wrangler 4.x is used (`npx -y wrangler@4`). The project name is `civsau`.

## Notes

- `vite.config.ts` sets `base: './'` so the build works on any path.
- `public/sw.js` caches the app shell (`ccivsau-shell-v2`) for offline use; increment this version when changing cached app-shell metadata or assets.
- The benign `INEFFECTIVE_DYNAMIC_IMPORT` warning for `src/game/save.ts` is harmless.
- After deploying, verify at the printed `*.civsau.pages.dev` URL and run
  `node scripts/smoke-ui.mjs` against a local preview first.
