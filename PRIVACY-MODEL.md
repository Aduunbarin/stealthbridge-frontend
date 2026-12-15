# Privacy model (app)

The canonical model is in the contracts repository: [PRIVACY-MODEL.md](https://github.com/stealthbridge-labs/stealthbridge-contracts/blob/main/PRIVACY-MODEL.md). This file covers what the app must say and do.

## What every screen must keep true

- Inside the shielded pool, the recipient and the amount of a payment are hidden.
- Moving money into the pool and out of it is public (account and amount).
- In Phase 1 the address that makes a private payment is public: say so on Send and on every receipt.
- Privacy depends on how many people use the pool.
- Testnet only, test assets, unaudited pool.

## What the app does with data

- Shielded keys, notes, witnesses and proofs stay in the browser. They never go to the BFF or the backend.
- The BFF holds only the session (an HTTP-only signed cookie) and forwards signed account requests.
- The backend stores the signed-in address, profile, organisations and saved recipients.
- A private send never falls back to a public payment. Nothing is shown as sent until the chain confirms it.

## What the browser may load and contact

Every page is served with a Content-Security-Policy (`src/lib/csp.ts`, set per request with a fresh nonce by `src/proxy.ts`):

- Scripts: only this origin, Next.js's inline scripts carrying the request's nonce, Blob URLs (the upstream client's thread pool, and the SDK's verified loader once the app uses it) and WebAssembly compilation. No other inline script, inline event handler or `eval` runs.
- Connections: this origin, the StealthBridge API (status, error reports, the history service) and Stellar Testnet RPC and Horizon. A script that did get in could not send keys, notes or amounts anywhere else.
- Frames: only Albedo's signing frame. No site may frame the app. Popup and extension wallets (Varial, xBull, LOBSTR, Rabet, Hana and the others in the picker) talk through their own windows and content scripts, which the policy doesn't govern.
- The upstream proving client's files (`/spp/`) carry their own policy, so a worker started from them can load only this origin's scripts and WebAssembly and connect only where pages may.
- `/app` keeps Document-Isolation-Policy for the threaded prover.

What it doesn't cover: the policy comes from the same origin that serves the app's JavaScript, including the SDK bundled into it and the upstream client under `/spp/`. A compromised deploy or host could change both. Verifying every upstream file against hashes pinned in the SDK (C2, `@stealthbridge/sdk` 0.4.0) narrows that to the app bundle itself; the app moves to it when 0.4.0 is released.
