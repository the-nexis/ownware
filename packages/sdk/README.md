# @ownware/sdk

A private, source TypeScript workspace for independent Ownware verification. It requires a TypeScript-aware bundler/runtime and Viem 2; it has not been published to a registry.

## Read a usage right

```ts
import { createPublicClient, http } from "viem";
import { hardhat } from "viem/chains";
import { verifyLicense } from "@ownware/sdk";

const client = createPublicClient({ chain: hardhat, transport: http() });
const allowed = await verifyLicense(client, {
  chainId: 31337,
  license: "0x...", // your trusted SoftwareLicense contract
  productId: 1n,
  tokenId: 1n,
  account: "0x...",
});
```

This checks current exclusive usage, including lending and expiry. It does not prove the requester controls `account`. Wrong chains and RPC failures throw; do not convert an exception into permission. Use a trusted contract address and product ID, not user-supplied values.

## Browser demonstration

The Ownware portal uses these helpers directly in its client component:

```ts
import { createBrowserLicenseChallenge, verifyBrowserLicenseAuthorization } from "@ownware/sdk";

const origin = window.location.origin;
const challenge = createBrowserLicenseChallenge(request, origin);
const signature = await walletClient.signMessage({
  account: request.account,
  message: challenge.message,
});
const result = await verifyBrowserLicenseAuthorization(
  client, challenge, signature, { ...request, origin },
);
```

This creates a fresh five-minute message and nonce, validates the real wallet signature and its signed origin/account/chain/contract/product/token, then reads current product identity, ownership, active user, expiry and usage rights at one fresh block. `undefined` means the signature, resource or expiry did not verify; RPC failures throw. Ownership and usage remain separate during lending.

No API endpoint, challenge store or shared backend is required. The copyable portal record is labeled `verificationMode: "browser"`. A browser can be modified by its user, and browser nonces are not globally consumed. The same signed message can be inspected again until expiry, with current rights re-read each time. This demonstrates license verification; it does not authenticate a request to a protected application. Never trust a browser-supplied record or boolean as server authorization.

## Optional server authentication

On the relying application's server:

```ts
import {
  createLicenseChallenge, MemoryChallengeStore, verifyLicenseProof,
} from "@ownware/sdk";

const store = new MemoryChallengeStore(); // instantiate once, not once per request
const origin = "http://localhost:3000";
const challenge = createLicenseChallenge(request, origin);
await store.put(challenge);
// Return only { nonce, message } to the client.

// Client signs exactly challenge.message with wallet.signMessage({ message }).
// Back on the server, consume the proof and check current on-chain access:
const allowed = await verifyLicenseProof(client, store, { nonce, signature }, {
  origin, chainId: 31337, license: trustedLicenseAddress, productId: 1n,
});
```

The challenge expires after five minutes. Its message binds account, origin, chain and exact license resource. Viem verifies SIWE signatures, including its supported contract-wallet verification paths. Tests include real EOA signatures; contract-wallet integrations should also be tested with the application's chosen wallets.

Proofs are one-use, including failed attempts. Authenticate and recheck usage rights for each protected operation; a successful earlier proof is not permanent access after lending or transfer. Client addresses, claims and boolean results are never a server authorization source.

`ChallengeStore.take` must atomically retrieve and delete the record. The memory implementation supports one process, not multiple workers/serverless instances. Production applications need shared atomic challenge storage, rate limits, HTTPS, explicit origin checks, bounded request bodies, trusted RPC settings and an appropriate confirmation/finality policy. No centralized Ownware service is required.

## Optional server ownership and usage inspection

```ts
import { verifyLicenseAuthorization } from "@ownware/sdk";

const result = await verifyLicenseAuthorization(client, store, { nonce, signature }, {
  origin, chainId: 31337, license: trustedLicenseAddress, productId: trustedProductId,
});
// undefined: invalid, expired, replayed or mismatched proof; RPC failures throw.
if (result?.canUse) {
  // Grant this particular operation using this fresh server-side observation.
}
// result?.ownsLicense is separate: lending owners retain ownership without usage.
```

This returns the authenticated account, resource, owner, active user, expiry, ownership/usage flags and observed block. It checks on-chain product identity and pins all five rights reads to a fresh block after signature verification. An authenticated former owner receives both flags as false. Applications must inspect `canUse`; receiving a record (or HTTP 200) alone grants no permission.

These server methods are retained as an optional integration pattern; the portal does not call them. A relying application issues its own domain-bound challenge and verifies with its own trusted product/contract configuration. No contract changes or custom cryptography are involved.

## Commands

From the repository root:

```sh
yarn sdk:test
yarn sdk:check-types
yarn test:integration # requires make dev; uses only public Hardhat test accounts
```

See the [protocol architecture](../../docs/architecture.md) and the local integration script for browser verification and the optional server authentication pattern.
