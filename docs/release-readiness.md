# Ownware release readiness

Checked on 25 December 2026 using Node 26.13.0 and Yarn 4.18.1.

**Status: the local PoC passes its functional checks. Public deployment still requires dependency remediation/review, Sepolia deployment and hosting configuration. Browser verification needs no shared challenge storage.** UI content changes can proceed independently.

## Verification results

| Check | Result |
| --- | --- |
| `make check` | Passed: compilation, lint, workspace types and production frontend build |
| Contract tests | 23 passed |
| SDK tests | 19 passed |
| `make test-wallet` | Six browser checks passed across localhost/127.0.0.1 and legacy/EIP-6963 wallet discovery |
| `make test-flows` | Passed: purchase, signature cancellation/retry, browser verification with authorization API requests blocked, copying a verification record, borrower discovery, lender/borrower rights, account-change reset, resale, transfer, withdrawal, publishing and authorizing a second product |
| `make integration` | Passed against the existing local chain: browser signatures, origin/product binding, fresh rights after lending/transfer, absence of retired API routes and optional server SDK replay protection |
| Production runtime | Browser-only verification is tested separately below; the previous server-authentication deployment check is superseded |
| Mobile | Browser journey confirmed expanded signature details fit a 390px viewport |
| Git exclusions | Environment files, keystore files and generated local output are ignored |
| Vercel CLI upload rules | Required frontend and SDK source included; environment/key files, dependencies and generated output excluded |
| Production dependency audit | **Unresolved:** 12 high-severity advisory findings across five transitive packages |

Browser checks use simulated MetaMask providers with real local transactions/signatures from public Hardhat accounts. The real extension has been confirmed manually by the project owner. These checks do not constitute an independent contract audit or a public-network smoke test.

The existing local chain was preserved during this check. Tests create licenses/products and transact only through public local test accounts. The existing development server was retained. Tests use the same local chain without restarting it.

## Verification architecture and packaging

The frontend now uses the browser SDK helpers; it has no authorization API, Redis requirement or `OWNWARE_AUTH_*` settings. Optional server authentication remains in the SDK for other applications.

The root `.vercelignore` previously excluded `packages/sdk/src`, although the frontend depends on `@ownware/sdk`. It now includes that source and SDK TypeScript configuration. It also explicitly excludes every `.env*` file except templates, plus private key/keystore files. The rules were checked against required build paths and representative private/generated paths. No upload or deployment was performed.

## Dependency findings

Command: `yarn npm audit --all --recursive --environment production --severity high --json`.

| Transitive package | Locked versions flagged | Advisory findings |
| --- | --- | --- |
| `axios` | 1.16.0 | 7 |
| `decode-uri-component` | 0.2.2 | 1 |
| `es-toolkit` | 1.33.0 | 1 |
| `ws` | 8.18.0, 8.21.0 | 2 |
| `zod` | 3.22.4, 3.25.76 | 1 |

The [audit snapshot](dependency-audit-2026-12-25.json) records advisory URLs, affected ranges and dependency paths. Findings concern the dependency graph; reachability in Ownware has not been established for each advisory. Do not equate this count with 12 demonstrated Ownware vulnerabilities, or ignore it because functional tests pass. Resolve through compatible parent-package updates or documented applicability review before public hosting. Avoid blanket major-version overrides: wallet dependencies currently consume older `zod` and `decode-uri-component` APIs. No dependency versions were changed during this review.

## Before public deployment

The shared-store gate is removed for this PoC: message creation, signature verification and chain reads happen in the browser, and the authorization API/server store have been deleted. If a future application chooses the optional server authentication SDK pattern, it must provide its own trusted challenge issuer and atomic nonce storage.

1. Make the requested UI content changes and recheck affected pages.
2. Resolve or document applicability of the dependency advisories, then rerun the audit and wallet/build checks.
3. Deploy and verify `ProductRegistry`, `SoftwareLicense` and `LicenseMarket` on Sepolia using a funded testnet deployer and Hardhat's encrypted keystore. Regenerate frontend deployment records. Only chain 31337 currently has frontend addresses. The `seed` command is deliberately local-only; register the Sepolia sample through the publisher UI or a reviewed testnet registration step.
4. Configure Vercel with Root Directory `packages/nextjs`, the Next.js framework, workspace files outside the root available, the pinned Yarn package manager, and a supported Node version matching the tested environment. Verify the SDK is present in any CLI upload. See [Vercel monorepo settings](https://vercel.com/docs/monorepos/monorepo-faq), [build configuration](https://vercel.com/docs/builds/configure-a-build) and [Node versions](https://vercel.com/docs/functions/runtimes/node-js/node-js-versions).
5. Sepolia and its public RPC are selected directly in the configuration files. Configure project-specific WalletConnect settings and the public metadata URL if needed. The current page origin and selected public RPC are used by browser verification; no authorization-server environment settings are needed. Never supply a private key through a `NEXT_PUBLIC_*` setting. Keep type checking enabled and use the normal Vercel workflow rather than the upstream `vercel:yolo` shortcut. The static/IPFS export for dynamic product pages is not validated.
6. Test the live Sepolia/Vercel flow with two real wallets, including browser signature verification on the deployed HTTPS origin, lending, transfer, resale and withdrawal. Prepare the submission URL, contract links and walkthrough. The project owner handles Git commits; none were created by the assistant.

## Scope and known limits

Product terms and perpetual license ownership are immutable; transfers require no publisher permission. Lending is revocable, not a guaranteed rental period. Royalties are enforced by the included marketplace; transfers and independent markets remain possible. Browser verification records describe rights at a particular block and are not server authentication. They include a real wallet signature and chain reads, but a user can modify their browser. The browser has no global consumed-nonce registry; signed messages can be inspected again until expiry with current rights re-read. Software distribution, publisher authenticity, legal recognition, continuous access enforcement and ZK privacy are outside this PoC. No contracts were changed or publicly deployed in this review.
