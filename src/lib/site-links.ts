/** External destinations used across the public site and the app. One place to change them. */
export const GITHUB_ORG = "https://github.com/stealthbridge-labs";
/** The "StealthBridge Roadmap" GitHub Project lives under the org's projects. */
export const ROADMAP_URL = "https://github.com/orgs/stealthbridge-labs/projects/1";
/** Production incidents the monitor opens in the backend repo (label "incident"). */
export const INCIDENTS_URL = "https://github.com/stealthbridge-labs/stealthbridge-backend/issues?q=is%3Aissue+label%3Aincident";
export const NPM_PACKAGE_URL = "https://www.npmjs.com/package/@stealthbridge/sdk";
/** SECURITY.md in every repo: GitHub private vulnerability reporting. */
export const SECURITY_REPORT_URL = "https://github.com/stealthbridge-labs/stealthbridge-frontend/security/advisories/new";

/**
 * The SDK install command shown to developers. Only `latest` (0.3.0) is
 * published today; switch to `@stealthbridge/sdk@next` once the private
 * payments prerelease is on the `next` dist-tag.
 */
export const SDK_INSTALL = "npm i @stealthbridge/sdk";

export const REPOS = [
  { name: "stealthbridge-frontend", what: "This website and the app", licence: "Apache-2.0" },
  { name: "stealthbridge-sdk", what: "TypeScript SDK", licence: "Apache-2.0" },
  { name: "stealthbridge-backend", what: "API, organisations and webhooks", licence: "Apache-2.0" },
  { name: "stealthbridge-contracts", what: "Pinned privacy contracts and on-chain checks", licence: "Apache-2.0" },
] as const;
