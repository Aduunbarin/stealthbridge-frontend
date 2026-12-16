# Architecture

Next.js 16 App Router, deployed on Vercel.

## Screens

| Route | Purpose |
| --- | --- |
| `/` | The single public page: how a private payment works, what is hidden and what is public, who it is for, questions |
| `/login` | Sign in with any Stellar wallet (Stellar Wallets Kit): the wallet signs a SEP-53 challenge; no transaction is signed |
| `/app` | Home: the signed-in wallet and the status of private payments |
| `/app/send`, `/app/receive`, `/app/activity` | Send privately, receive, activity and receipts (being built in Phase 1) |
| `/app/business`, `/app/business/[id]` | Organisations, team and invitations |
| `/app/recipients`, `/app/privacy`, `/app/settings` | Saved recipients; settings (account, security and recovery, privacy, sessions) |

Main navigation holds only Home, Send, Receive, Activity and Business.

## Server side

- `src/app/api/auth/*`: challenge, verify, session and logout. The session is an HTTP-only signed cookie.
- `src/app/api/account/*`: BFF handlers that check the session and origin, then call the backend with an HMAC-signed request for that account.
- `src/app/api/public/*recipient*`: existence checks for a recipient address.

## Client side

Wallet connection through Stellar Wallets Kit. From Phase 1, proving, shielded keys and notes come from `@stealthbridge/sdk` and stay in the browser; they never reach the BFF or the backend. Logic belongs in the SDK, not in `src/lib`.

## Design

Tokens, type and components are in [DESIGN.md](DESIGN.md); product rules in [PRODUCT.md](PRODUCT.md).
