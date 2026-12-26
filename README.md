# Ownware

**Software you actually own.**

Ownware is an open, non-custodial software licensing protocol based on transferable NFTs. The goal is to make legitimate ownership more attractive than piracy through better consumer rights: purchase, transfer, resell and temporarily lend licenses without centralized activation servers or mandatory vendor accounts. It is an open protocol, not a mandatory marketplace.

## Current implementation

The local prototype includes an append-only product registry, perpetual ERC-721 licenses with ERC-4907 lending, fixed-price ETH purchases, publisher issuance, and an optional resale market paying immutable ERC-2981 royalties. The frontend supports these flows and each software page demonstrates authenticated ownership and usage verification through the reusable Viem SDK.

Contracts have no administrator, pause, upgrade, burn, publisher revocation or mutable terms. Lending is revocable by the owner/approved operator, exclusive while active, and cleared on transfer to a different owner. Royalties apply in the included marketplace; direct transfers remain unrestricted. Sale proceeds are credited atomically and withdrawn by their beneficiaries.

This is an unaudited hackathon prototype. No public deployment or production credentials have been created. ZK verification is deferred. The original `YourContract.sol` example remains available for comparison and environment verification.

## Setup and local running

Requires Node.js >=22.13.0, Git and Yarn. Yarn 4.18.1 is pinned in the repository. Make shortcuts and their supervisor support Linux/macOS.

```sh
yarn install
# Optional; local development works without API keys or a deployer account.
cp packages/hardhat/.env.example packages/hardhat/.env
cp packages/nextjs/.env.example packages/nextjs/.env.local
make dev
```

`make dev` starts Hardhat on `127.0.0.1:8545`, waits for readiness, deploys contracts, registers the embedded demo product and starts Next.js. Open **http://localhost:3000**. The frontend now targets Sepolia directly in `packages/nextjs/scaffold.config.ts`. Before using the complete local workflow, change `targetNetworks` to `[chains.hardhat]` in that file and restore `[chains.sepolia]` before deployment. The supervisor refuses duplicate sessions or occupied ports. Logs stay in the terminal. Ctrl-C or `make stop` stops only this checkout's managed session and its child processes.

For the standard Scaffold-ETH workflow, run these from the root:

```sh
# Terminal 1
yarn chain
# Terminal 2
yarn deploy              # local default; regenerates frontend ABI types
yarn seed                # optional local demo product; idempotent
# Terminal 3
yarn start
```

Local accounts and burner wallets use public development keys. Never fund them on a public network. Restarting Hardhat resets its state; redeploy and seed afterward.

## Try the complete demo

1. Run `make dev`. On **Software**, open **Ownware Sample Software** and connect MetaMask (or explicitly choose a local burner wallet). Follow the network/funding guide if needed.
2. Read the immutable terms, accept them and buy a license for 0.01 local ETH. The confirmation links to **View software**, with your new license selected.
3. Click **Authorize** and sign a fresh message. Your browser verifies the actual wallet signature and current on-chain rights, separately reporting **Wallet signature verified**, **Ownership verified** and **Usage rights verified**. No transaction, gas or vendor account is required for authorization.
4. Expand **Verification details** to inspect the wallet, license, product, network, contract, origin, verification time, block number, signed message and signature. You can copy the verification record. It is a point-in-time observation, not a reusable access token or permanent ownership certificate.
5. In **My licenses**, lend to another wallet. Both owned and borrowed cards link to **View software**. The lender can prove ownership but has no usage right during the loan; the borrower can authorize usage without claiming ownership. End lending to restore the owner's usage.
6. Reselling guides the owner through approval and listing. Switch wallets, open **Resale** and buy the offer. Ownership and usage move to the buyer. A seller can withdraw proceeds from **My licenses**.
7. **Publish** is a separate developer workspace: review permanent terms before registering, issue gifts from your product list and withdraw revenue. Authorization works for newly published products too.

Changing wallet, network, selected license or observed license state clears the displayed verification. Each verification reads current rights on-chain, including changes made after the message was signed. This browser demonstration does not protect server-side software access; an actual application must independently authenticate its users. No lasting session, application installation or software download is created by this PoC. Old `/demo` bookmarks redirect to **My licenses**.

The header identifies the selected network. Wallet-required actions offer connection or network switching, wait for the wallet client, and show pending/success states. Technical addresses and contract tools remain available without dominating the customer flow. Light/dark themes and mobile navigation are supported.

The initial registry publisher is Hardhat's first test account. Other wallets can register their own software and issue their own licenses. Registration fixes the exact term hash, URI, metadata, primary price and royalty forever; use a new version key for changed terms. The seeded sample stores full terms and metadata as data URIs. The neutral software sample has its own registration key; existing Notes-era registrations and their immutable terms are never rewritten. Debug Contracts provides all functions and event history, including previously received token IDs.

## Wallet connection

Click **Connect Wallet**, then select **MetaMask**. An installed extension connects directly through its injected provider; EIP-6963 discovery remains enabled. During initialization the button shows **Loading wallet…** and stays disabled. A pending attempt shows its connection status and offers **Reset connection**. Resetting the app does not dismiss an outstanding approval inside the wallet.

A permanent **Loading wallet…** means the browser has not finished starting the app. Development disk caching is disabled to avoid a Next.js/Turbopack restart loop; ordinary Fast Refresh remains enabled. Next.js development assets and its HMR connection must be allowed for the page's hostname. Both `localhost` and `127.0.0.1` are supported by default. For another development hostname, add it to `OWNWARE_DEV_HOSTS` in `packages/nextjs/.env.local` (comma-separated hostnames, without scheme/port) and restart Next.js.

If an older tab shows an unresponsive button after code changes, hard-refresh the page. MetaMask must be enabled for the browser profile and allowed on this site. Local transactions need Hardhat running at `http://127.0.0.1:8545` (chain ID 31337); if the frontend is already running separately, start `make chain` in another terminal. With the full environment stopped, use `make dev` to start everything together.

## Commands

| Make | Yarn | Purpose |
| --- | --- | --- |
| `make install` | `yarn install --immutable` | Install locked dependencies |
| `make dev` / `make up` | — | Start chain, deploy, seed and run frontend |
| `make stop` | — | Stop the managed local session |
| `make clean` | — | Stop and remove generated local/build/test output |
| `make chain` | `yarn chain` | Run local Hardhat |
| `make deploy` | `yarn deploy --network default` | Deploy locally and update ABIs |
| `make seed` | `yarn seed` | Register local demo product |
| `make start` | `yarn start` | Run frontend |
| `make compile` | `yarn compile` | Compile contracts |
| `make test` | `yarn test` | Contract and SDK tests |
| `make test-flows` | `yarn next:test-flows` | Browser-test purchase, signed access, lending, resale, transfer and publishing |
| `make test-wallet` | `yarn next:test-wallet` | Browser wallet tests on both loopback hostnames |
| `make integration` | `yarn test:integration` | Running local demo end-to-end checks |
| `make lint` | `yarn lint` | Lint both app workspaces |
| `make typecheck` | package typecheck scripts | Compile and check all three workspaces |
| `make build` | `yarn next:build` | Lint and production frontend build |
| `make check` | — | Compile, test, lint, typecheck and build |
| `make format` | `yarn format` | Format all workspaces |

`make test-wallet` requires a running frontend on port 3000 (override with `OWNWARE_WALLET_TEST_PORT`) and Playwright's Chromium browser. Install it once with `yarn workspace @ownware/nextjs playwright install chromium`, including the browser's system libraries for your OS. Alternatively, `OWNWARE_WALLET_TEST_CHROMIUM` can point to an existing Chromium executable. Tests use isolated browser contexts and simulated MetaMask providers; they do not access your extension or spend funds. Both `localhost` and `127.0.0.1` must hydrate, open the picker and remain free of reload loops.

`make test-flows` requires the same browser setup plus a running seeded local Hardhat session. It exercises the visible UI with two simulated wallets backed by public development accounts and real local transactions. It creates local licenses, a listing and a sample product.

`make integration` requires a running seeded local session. It uses public Hardhat test accounts, creates a new license and exercises browser signature verification, origin/product binding, lending, direct transfer and resale against real contracts. It also checks the app pages, absence of the old authorization endpoints and optional SDK server-side replay protection. It never uses a public network.

`make clean` preserves dependencies, environments, source files, public deployment records and the generated frontend ABI file. It removes Hardhat artifacts/cache/types, local deployment records, Next.js build/export output, coverage and TypeScript build caches. Run `make dev` afterward to regenerate the local environment. Separately started Yarn services must be stopped in their own terminals; `make stop` does not kill arbitrary port owners.

## Networks and environment

Sepolia (11155111) is selected directly in `packages/nextjs/scaffold.config.ts`; environment variables cannot change this selection. Both frontend and Hardhat Sepolia configuration use the explicit public RPC `https://ethereum-sepolia-rpc.publicnode.com`. For local UI work, set `targetNetworks: [chains.hardhat]` in the same file. Local Hardhat tooling remains available. No Ownware Sepolia address exists yet. Burner wallets remain local-only.

See [deployment instructions](docs/deployment.md) for the Sepolia/Vercel sequence.

Optional Hardhat provider settings include `ALCHEMY_API_KEY` and `ETHERSCAN_API_KEY`; Sepolia uses the RPC URL in the configuration file. Future deployer accounts use Hardhat's encrypted keystore, not committed private keys. Frontend provider/project IDs are `NEXT_PUBLIC_ALCHEMY_API_KEY` and `NEXT_PUBLIC_WALLET_CONNECT_PROJECT_ID`; shared upstream defaults remain for initial prototyping. Every `NEXT_PUBLIC_*` value is browser-visible. `NEXT_PUBLIC_PRODUCTION_URL` optionally sets the metadata hostname.

License verification runs entirely in the browser. The selected deployment determines the chain and license contract; the message binds the current page origin, account, product, token, random nonce and five-minute expiry. Viem verifies the signature and checks the signed resource before reading ownership, usage and product identity at a fresh block through the configured RPC. All registered products are supported. Each copied record identifies `verificationMode: "browser"`.

There is no authorization API, nonce store, Redis dependency or `OWNWARE_AUTH_*`/`OWNWARE_DEMO_*` configuration in the app. A browser-generated nonce is not globally consumed, so this is a point-in-time demonstration rather than server authentication or replay-protected access control. The SDK retains optional server challenge/store helpers for applications that need protected access. Standard Vercel Next.js hosting is supported by the build; the upstream static/IPFS export has not been validated for dynamic product pages.

Actual `.env*`, wallet exports and credentials are ignored; only `.env.example` templates are tracked. Never commit keys or seed phrases.

## Verification

See the [release-readiness report](docs/release-readiness.md) for the final check results and remaining deployment work. Functional checks pass; the production dependency audit currently reports 12 high-severity advisories across five transitive packages. Dependency remediation/review remains required before public hosting; the browser demo has no shared-storage requirement.

Verified locally with Node 26.13.0 and Yarn 4.18.1: `make check` passes compilation, 23 contract tests, 19 SDK tests, lint, all workspace TypeScript checks and the frontend production build. The local integration check also passes through purchase, browser signature/rights verification, origin/product mismatch rejection, lending, transfer and resale; optional server SDK replay tests remain covered. Six browser regression checks pass for picker initialization, legacy/EIP-6963 MetaMask provider mocks and reload stability across both loopback hostnames. The guided browser journey also passes purchase, browser ownership/usage verification, signature cancellation/retry, copying the verification record, automatic borrower discovery, ending a loan, resale approval and purchase, direct transfer, seller withdrawal, publishing review and authorization of a second product. Signature details also fit the mobile viewport. The real MetaMask extension has not been automated. No independent audit has been performed.

Upstream ESLint/React Native peer-dependency warnings and a Node 26 experimental `localStorage` warning remain non-blocking. Restricted sandboxes need compiler-cache access and local socket/network permissions to run Hardhat, the supervisor and Turbopack.

## Structure and design

```text
packages/
  hardhat/
    contracts/          ProductRegistry, SoftwareLicense, LicenseMarket, Revenue
    contracts/test/     Adversarial receiver fixture (not deployed)
    deploy/             Standard example and Ownware deployment scripts
    test/               Contract behavior and adversarial tests
    scripts/            Scaffold-ETH tooling and local-only demo seed
  nextjs/
    app/                Protocol UI, debug and block explorer
    components/ownware/ Catalog, product details, library, resale, publisher and browser verification views
    hooks/ownware/      On-chain product, wallet inventory and listing discovery
    contracts/          Generated deployedContracts.ts and externalContracts.ts
    utils/ownware/      Read ABIs and presentation helpers
  sdk/
    src/                Independent verification and SIWE challenge helpers
    test/               SDK tests
    scripts/            Local end-to-end integration checks
scripts/local-dev.mjs    Managed local-development supervisor
docs/architecture.md    Protocol policies, security model and limits
```

Initialized with official `create-eth` v3.0.2 (Hardhat variant), retaining the Scaffold-ETH workflow and its Solidity/OpenZeppelin, Next.js/TypeScript, Wagmi, Viem, RainbowKit, Tailwind and DaisyUI tooling. Upstream code retains its [MIT license](LICENCE).

Read [architecture and design decisions](docs/architecture.md) and [SDK usage](packages/sdk/README.md). The design deliberately avoids custom cryptography, platform tokens and mandatory marketplace custody. Binary distribution, durable off-chain terms hosting, legal recognition, publisher authenticity and privacy-preserving ZK verification remain separate future work.

Scaffold-ETH references: [repository](https://github.com/scaffold-eth/scaffold-eth-2), [documentation](https://docs.scaffoldeth.io).
