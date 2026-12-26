# Sepolia and Vercel deployment

The app selects Sepolia directly in `packages/nextjs/scaffold.config.ts`. Both that file and `packages/hardhat/hardhat.config.ts` use the public Sepolia RPC at `https://ethereum-sepolia-rpc.publicnode.com`. No environment variable is needed to select the network or hosting mode. `packages/nextjs/vercel.json` selects the Next.js framework, immutable Yarn installation and normal build; `next.config.ts` keeps type checking enabled and uses the standard server deployment rather than static export.

## Before deploying

- Resolve or document applicability of the dependency advisories in [release readiness](release-readiness.md). The last scan reported 12 high-severity findings across five transitive packages; configuration changes do not resolve those findings.
- Use a Sepolia deployer held in Hardhat's encrypted keystore and fund it with test ETH. Do not put a private key in source files or Vercel. Deployer keys are not needed by the hosted frontend.
- The [Sepolia faucet](https://sepolia-faucet.pk910.de/#/) is linked from the funding notice. Allow time to obtain funds for the deployer and demonstration wallets.

## Deploy the contracts first

From the repository root, when ready to submit public testnet transactions:

```sh
yarn deploy:sepolia
```

This explicitly targets Sepolia and the `Ownware` deployment tag (registry, license and marketplace). The standard deployment task regenerates `packages/nextjs/contracts/deployedContracts.ts`. Confirm it includes chain `11155111` with the actual deployed addresses and deployment blocks. Do not copy local Hardhat addresses or insert placeholder addresses.

Verify the contracts using Scaffold-ETH's verification workflow and the explorer API credentials if required. The sample seed command is local-only; register a testnet sample through Publish after the Sepolia deployment. Registration fixes the price, royalty and terms permanently, so review them before confirmation.

## Deploy the frontend

```sh
yarn next:build
yarn vercel
```

The repository's Vercel wrapper sets the project Root Directory to `packages/nextjs` and the framework to Next.js. If importing through Vercel's Git interface, select that Root Directory and allow workspace source files outside it so `packages/sdk` is available. Root Directory is a Vercel project setting, not a supported `vercel.json` property. The upload rules include the SDK and exclude environment/key files.

No authorization backend, Redis service or allowed-origin environment setting is required: verification uses the browser's current origin and reads Sepolia directly. Optional provider and WalletConnect IDs can be set in `scaffold.config.ts` if environment configuration is inconvenient. Shared upstream IDs are prototype defaults; use project-specific IDs for reliable public wallet connections. Never hardcode private credentials.

Check preview URLs before choosing a production deployment. Ensure your teacher can access the final URL without Vercel deployment protection or an account prompt. Keep the final URL and verified contract links for submission.

## Final smoke check

Use two real wallets on Sepolia to test buying, browser signature verification, lending, ending a loan, transfer, resale and withdrawals. Test the funding link, a rejected signature, refresh/reconnection and mobile navigation. Verification records are browser demonstrations, not server-issued access credentials.

## Local development

Local Hardhat commands remain available. To run the local UI and automated local browser journeys, change `targetNetworks` in `packages/nextjs/scaffold.config.ts` to `[chains.hardhat]` before `make dev`; restore `[chains.sepolia]` and rebuild before deployment. `make dev` no longer overrides network selection through an environment variable. `make start` runs the Sepolia frontend without starting or resetting a local chain.
