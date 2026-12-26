# Ownware protocol: first implementation

Ownware is an open, non-custodial licensing protocol. The contracts use Solidity 0.8.30 and OpenZeppelin 5.x. This is a local hackathon prototype; the contracts have not been independently audited. No public deployment or production account has been created.

## Contracts

### ProductRegistry

`registerProduct(key, name, termsURI, termsHash, licenseURI, price, royaltyBps)` creates an append-only product version. IDs start at 1. Keys are unique within each publisher's address, so someone cannot reserve another publisher's version key. Registering a similar name does not prove authenticity; applications must identify the expected publisher and contract.

Every field is immutable after registration, including the publisher, primary ETH price and developer royalty (0–10000 basis points). A new version needs a new key. `termsHash` is Keccak-256 of the exact term document bytes, not its URI. Content-addressed storage is recommended; the hash provides integrity but does not keep an external document available. The local demo embeds the complete terms and metadata as data URIs.

There is no registry administrator, update function or removal mechanism. Publishers cannot alter terms for existing licenses.

### SoftwareLicense

An ERC-721/ERC-2981 contract attached to one immutable registry. `purchase(productId, recipient)` accepts exactly the registered ETH price and credits the publisher. `issue(productId, recipient)` lets only that product's publisher issue a gift or fulfill a purchase made elsewhere. Issuance is unlimited; this is a software license, not a scarcity promise. Product affiliation, metadata URI, royalty receiver and royalty rate cannot change for an existing token.

There is no administrator, pause, upgrade, burn, clawback or revocation mechanism. Owners can use standard ERC-721 approvals and direct transfers without publisher approval or a marketplace fee. A publisher can control future issuance, but cannot take an existing token away.

ERC-4907 adds `setUser`, `userOf` and `userExpires`. The owner or an approved operator can replace/clear a delegation at any time: **this first version implements revocable lending, not a guaranteed rental period**. A borrower cannot transfer the NFT or redelegate it. During a live delegation, `canUse(account, productId, tokenId)` accepts only the borrower; after expiry it accepts the owner. The expiration timestamp itself is included, matching ERC-4907's reference implementation.

Transfer to a different owner clears delegation immediately. Self-transfers preserve delegation. All transfers and delegation updates increment `licenseVersion`, so stale market listings cannot become valid again after transfer away/back or a loan being cleared. Owners should treat approved operators as trusted because approvals include delegation authority.

### LicenseMarket

An optional ETH-only, non-escrow resale contract attached to one immutable SoftwareLicense deployment. Listing requires ownership, token-specific or collection-wide approval, a positive price, a future expiry and no active delegation. NFTs remain in their owners' wallets.

`buy(tokenId, expectedListingId)` checks the listing ID, payment, expiry, seller, license version, lending state and approval. Replacing a listing invalidates a buyer's old ID. Transfers and delegation changes invalidate its version snapshot. Revoking approval stops sales; renewing approval can reactivate an otherwise unchanged listing, so cancel a listing to remove it permanently.

Settlement atomically deletes the listing, credits the seller/developer balances and safely transfers the NFT. If any step fails, everything reverts. ERC-2981 royalties are paid on this marketplace; the standard cannot force royalties on independent transfers or other markets. No platform fee or platform token exists.

### Revenue

Primary revenue, secondary seller revenue and royalties use pull payments. A sale transfers the NFT and creates fully funded withdrawal balances in the same transaction. Each beneficiary calls `withdraw(recipient)` on the relevant contract; only their own balance can be withdrawn, and nobody has an administrative withdrawal key. Sending funds to an alternate recipient supports beneficiaries whose contracts reject ETH.

OpenZeppelin ReentrancyGuard protects purchases and withdrawals. Receiver callbacks cannot reenter settlement. Failed withdrawals restore the balance. Contracts temporarily hold settlement funds until their beneficiaries withdraw; NFTs are never escrowed by the market.

## SDK and optional server authentication

`packages/sdk` is a reusable TypeScript workspace (`@ownware/sdk`) built on Viem. `verifyLicense` accepts an application-chosen RPC client, chain, contract, product, token and address. It checks the RPC chain and reads `canUse` at a specific latest block. No Ownware backend, activation service, vendor account or indexer is required. Supplying an address alone is not wallet authentication.

For optional server-authenticated access, the relying application creates a five-minute SIWE challenge with a random nonce. The exact account, origin, chain, contract, product and token are bound to its stored message. The user signs it; the server atomically consumes the nonce, uses Viem to validate the signature and checks current usage rights. No rights are cached at signing time. Each proof authorizes one request; replay and simultaneous duplicate submissions are rejected.

The included MemoryChallengeStore is bounded and suitable for one local server process. A multi-instance application choosing this server pattern needs shared, atomic one-time challenge storage and application-level request rate limits. Restarting the process loses outstanding challenges and fails closed. RPC outages deny access; applications should select their RPC trust/finality policy and may use their own node. The SDK does not implement a long-lived session or offline license cache.

## Application authorization

The frontend separates the customer journey from publishing: `/` discovers products, `/products/[productId]` reviews terms, purchases and authorizes software, `/licenses` manages owned/borrowed licenses, `/market` offers valid resale listings, and `/publish` handles registration, gifting and publisher withdrawals. Sellers can withdraw resale proceeds from `/licenses`. All license cards link to **View software**, selecting the token through `?license=…`. No application-specific Notes experience remains; old `/demo` bookmarks redirect to the library.

Read hooks use Viem against the selected deployment. Product discovery reads the registry count; wallet discovery scans indexed `Transfer` and `UpdateUser` events, while resale discovery scans `Listed` events. Bounded 500-block ranges and six-worker reads limit RPC bursts. An in-memory query cursor scans incrementally, checks its previous block hash for chain resets/reorganizations, and re-reads current ownership, usage and listing validity at one block. There is no hosted indexer or database. This keeps the small PoC independent; a long-lived high-volume deployment will need more scalable discovery. Views refresh periodically, after transactions, on focus and through manual library/market refresh controls. Raw contract tools remain accessible in the footer.

**Authorize** runs entirely in the browser. `createBrowserLicenseChallenge` creates a fresh SIWE message and random nonce bound to the page origin, selected network/contract, wallet, product and token, with a five-minute expiry. MetaMask signs the readable message. `verifyBrowserLicenseAuthorization` validates the actual signed resource and signature using Viem, then reads product identity, owner, active user, expiry and `canUse` directly through the selected public RPC, pinned to one fresh block. The browser does not call an Ownware authorization endpoint.

The result distinguishes signature validity, ownership and usage. Owners retain ownership while lending, but only the active borrower can use the software. A former owner can still sign with their wallet but receives neither current ownership nor usage rights. Invalid signatures, mismatched resources and expired messages produce no result; RPC failures never produce a successful verification.

The expandable, copyable verification record includes the original message and signature, wallet, resource, time, observed block and `verificationMode: "browser"`. This is a point-in-time browser demonstration. There is no global consumed-nonce registry, so a valid message can be inspected again until expiry while rights are re-read. No server login or protected operation is authorized by the page. A real application must independently authenticate and verify a fresh proof; the SDK's server methods remain available as an optional pattern. Account, chain, token or observed license-state changes clear the displayed result.

Fresh visits require an explicit wallet selection. Action buttons guide connection and network switching and wait for an available wallet client before transactions. Local funding and testnet funding guidance appear when needed.

`yarn seed` registers the neutral software sample on local Hardhat only, without issuing licenses. Its new registration key preserves existing Notes-era products and their immutable terms. `make dev` deploys and seeds automatically. The portal needs no `OWNWARE_AUTH_*`/`OWNWARE_DEMO_*` settings, Redis or shared challenge store. The retired authorization routes and server challenge utilities have been removed. Normal Next.js routing remains; static/IPFS export for dynamic product pages is not part of this verification change. Other applications can use the SDK independently.

## Verification and limits

Contract tests cover registration constraints, immutable terms, issuance, exact-price purchases, authorization, direct transfers, exclusive lending, expiry boundaries, operator delegation, interface IDs, stale listings, cancellation, royalty settlement, payment failures and malicious receiver callbacks. SDK tests cover real EOA signatures, replay/race prevention, chain/origin/resource binding and fail-closed RPC errors. The local integration command exercises real contracts through purchase, lending, transfer and resale, distinguishing ownership from usage and rejecting origin/product mismatches in browser proofs. It checks the absence of the retired API routes and preserves optional server replay-protection coverage.

An on-chain license cannot stop binary copying, a modified client or redistribution of delivered content. Ownership rights and portability are the goal, rather than stricter DRM. No continuous revocation of already-delivered data is claimed. Software delivery, publisher authenticity, durable content hosting and legal recognition remain application responsibilities. Privacy-preserving verification with ZK proofs is deferred; the present flow discloses the signing address and chosen token to the relying application, without writing authentication challenges on-chain.

Standards: [ERC-721](https://ercs.ethereum.org/ERCS/erc-721), [ERC-4907](https://ercs.ethereum.org/ERCS/erc-4907), [ERC-2981](https://ercs.ethereum.org/ERCS/erc-2981), [SIWE / ERC-4361](https://ercs.ethereum.org/ERCS/erc-4361), [OpenZeppelin ERC721](https://docs.openzeppelin.com/contracts/5.x/api/token/erc721), [Viem SIWE verification](https://viem.sh/docs/siwe/actions/verifySiweMessage).
