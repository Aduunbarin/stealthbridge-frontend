# Architecture

Next.js 16 App Router, deployed on Vercel.

```mermaid
flowchart TB
  subgraph D["User's device (browser)"]
    UI["Screens<br/>src/components/app"]:::device
    PP["src/lib/private-payments.ts<br/>starts the SDK's private client"]:::device
    PA["src/lib/passkey-account.ts"]:::device
    SDK["@stealthbridge/sdk<br/>keys, notes, proofs, wallets"]:::device
  end
  subgraph V["App server on Vercel"]
    AU["api/auth<br/>wallet sign-in, session cookie"]:::server
    AC["api/account, api/business<br/>check session, sign for the backend"]:::server
    RE["api/relay/tokens<br/>has blinded tokens signed"]:::server
    ST["public/spp<br/>pinned engine files"]:::server
  end
  B["StealthBridge backend"]:::server
  S["Stellar Testnet"]:::public
  UI --> PP
  UI --> PA
  PP --> SDK
  PA --> SDK
  UI -->|"signed challenge"| AU
  UI --> AC
  SDK -->|"signed in: blinded values"| RE
  SDK -->|"not signed in: token, transaction and proof"| B
  PA -->|"not signed in: token, deployment or deposit"| B
  ST -->|"checked against pinned hashes"| SDK
  SDK -->|"submit, read events"| S
  AC --> B
  RE --> B
  classDef device fill:#80f6db,stroke:#031419,color:#031419
  classDef public fill:#ffd9a0,stroke:#031419,color:#031419
  classDef server fill:#dfe9ec,stroke:#031419,color:#031419
```

Green stays on the user's device: no arrow to a server carries a key, note or witness. Orange is public on Stellar: deposits and withdrawals with account and amount, private sends without recipient or amount. Grey is a StealthBridge server.

## Screens

| Route | Purpose |
| --- | --- |
| `/` | The single public page: how a private payment works, what is hidden and what is public, who it is for, questions |
| `/login` | Sign in with any Stellar wallet (Stellar Wallets Kit): the wallet signs a SEP-53 challenge; no transaction is signed |
| `/app` | Home: the signed-in wallet and the status of private payments |
| `/app/send`, `/app/receive`, `/app/activity` | Send privately, receive, activity and receipts |
| `/app/shield`, `/app/withdraw` | Add funds to the pool, move funds back to a public address (both public on Stellar) |
| `/app/business`, `/app/business/[id]` | Organisations, team and invitations |
| `/app/recipients`, `/app/privacy`, `/app/settings` | Saved recipients; settings (account, security and recovery, privacy, sessions) |

Main navigation holds only Home, Send, Receive, Activity and Business.

## Server side

- `src/app/api/auth/*`: challenge, verify, session and logout. The session is an HTTP-only signed cookie.
- `src/app/api/account/*`: BFF handlers that check the session and origin, then call the backend with an HMAC-signed request for that account.
- `src/app/api/public/*recipient*`: existence checks for a recipient address.

- `src/app/api/relay/tokens`: has anonymous relay tokens signed for a signed-in session, blinded so the server can't recognise them later. The page spends them straight at the backend's two relays, without the session (`src/lib/private-payments.ts`).

## Client side

Wallet connection through Stellar Wallets Kit. Proving, shielded keys and notes come from `@stealthbridge/sdk` and stay in the browser. Keys, notes and witnesses never reach the BFF or the backend; the relay receives the finished transaction with its proof. Logic belongs in the SDK, not in `src/lib`.

## Design

Tokens, type and components are in [DESIGN.md](DESIGN.md); product rules in [PRODUCT.md](PRODUCT.md).
