import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import {
  createPublicClient,
  createWalletClient,
  decodeEventLog,
  http,
  parseAbi,
  parseEther,
  type Address,
  type Hex,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import {
  createBrowserLicenseChallenge,
  verifyBrowserLicenseAuthorization,
  createLicenseChallenge,
  MemoryChallengeStore,
  verifyLicenseProof,
  verifyLicense,
} from "../src/index.js";

// Only the documented local Hardhat chain and public development keys are supported.
const origin = "http://localhost:3000";
const client = createPublicClient({
  chain: hardhat,
  transport: http("http://127.0.0.1:8545"),
});
assert.equal(
  await client.getChainId(),
  31337,
  "Integration checks must run on local Hardhat",
);
const alice = privateKeyToAccount(
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
);
const bob = privateKeyToAccount(
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
);
const wallet = (account: typeof alice) =>
  createWalletClient({
    account,
    chain: hardhat,
    transport: http("http://127.0.0.1:8545"),
  });
const deployment = async (name: string) =>
  JSON.parse(
    await readFile(
      new URL(
        `../../hardhat/deployments/default/${name}.json`,
        import.meta.url,
      ),
      "utf8",
    ),
  ) as { address: Address };
const license = (await deployment("SoftwareLicense")).address;
const market = (await deployment("LicenseMarket")).address;
const abi = parseAbi([
  "function purchase(uint256 productId, address recipient) payable returns (uint256)",
  "function setUser(uint256 tokenId, address user, uint64 expires)",
  "function transferFrom(address from, address to, uint256 tokenId)",
  "function approve(address spender, uint256 tokenId)",
  "event LicenseIssued(uint256 indexed tokenId, uint256 indexed productId, address indexed recipient)",
]);
const marketAbi = parseAbi([
  "function list(uint256 tokenId, uint256 price, uint64 expires)",
  "function buy(uint256 tokenId, uint256 expectedListingId) payable",
  "function listings(uint256 tokenId) view returns (address seller, uint256 price, uint64 expires, uint256 licenseVersion, uint256 id)",
]);
const receipt = async (hash: Hex) => {
  const result = await client.waitForTransactionReceipt({ hash });
  assert.equal(result.status, "success");
  return result;
};
const purchase = await receipt(
  await wallet(alice).writeContract({
    address: license,
    abi,
    functionName: "purchase",
    args: [1n, alice.address],
    value: parseEther("0.01"),
  }),
);
const issued = purchase.logs
  .filter((log) => log.address.toLowerCase() === license.toLowerCase())
  .flatMap((log) => {
    try {
      const event = decodeEventLog({ abi, ...log });
      return event.eventName === "LicenseIssued" ? [event.args.tokenId] : [];
    } catch {
      return [];
    }
  });
assert.equal(issued.length, 1);
const tokenId = issued[0];
const request = {
  license,
  chainId: 31337,
  productId: 1n,
  tokenId,
  account: alice.address,
};
assert.equal(await verifyLicense(client, request), true);

async function proof(account: typeof alice, from = origin, productId = 1n) {
  const target = {
    ...request,
    account: account.address,
    productId,
    origin: from,
  };
  const challenge = createBrowserLicenseChallenge(target, from);
  return {
    target,
    challenge,
    signature: await account.signMessage({ message: challenge.message }),
  };
}
for (const path of ["/", "/products/1", "/licenses"])
  assert.equal(
    (await fetch(`${origin}${path}`, { signal: AbortSignal.timeout(30_000) }))
      .status,
    200,
  );
for (const route of ["challenge", "verify"])
  assert.equal(
    (
      await fetch(`${origin}/api/authorization/${route}`, {
        method: "POST",
        signal: AbortSignal.timeout(30_000),
      })
    ).status,
    404,
    "The application has no authorization API",
  );
async function assertRights(
  signed: Awaited<ReturnType<typeof proof>>,
  owns: boolean,
  usage: boolean,
) {
  const result = await verifyBrowserLicenseAuthorization(
    client,
    signed.challenge,
    signed.signature,
    signed.target,
  );
  assert.ok(result);
  assert.equal(result.walletAuthenticated, true);
  assert.equal(result.ownsLicense, owns);
  assert.equal(result.canUse, usage);
  assert.equal(result.productId, 1n);
  assert.ok(result.blockNumber > 0n);
  return result;
}
await assertRights(await proof(bob), false, false);
const signed = await proof(alice);
await assertRights(signed, true, true);
// Browser inspection is stateless; checking again re-reads current chain rights.
await assertRights(signed, true, true);
const beforeLending = await proof(alice);
const expires = (await client.getBlock()).timestamp + 3600n;
await receipt(
  await wallet(alice).writeContract({
    address: license,
    abi,
    functionName: "setUser",
    args: [tokenId, bob.address, expires],
  }),
);
await assertRights(beforeLending, true, false);
await assertRights(await proof(bob), false, true);
await receipt(
  await wallet(alice).writeContract({
    address: license,
    abi,
    functionName: "transferFrom",
    args: [alice.address, bob.address, tokenId],
  }),
);
await assertRights(await proof(alice), false, false);
await assertRights(await proof(bob), true, true);
await receipt(
  await wallet(bob).writeContract({
    address: license,
    abi,
    functionName: "approve",
    args: [market, tokenId],
  }),
);
await receipt(
  await wallet(bob).writeContract({
    address: market,
    abi: marketAbi,
    functionName: "list",
    args: [tokenId, parseEther("0.02"), expires],
  }),
);
const listing = await client.readContract({
  address: market,
  abi: marketAbi,
  functionName: "listings",
  args: [tokenId],
});
await receipt(
  await wallet(alice).writeContract({
    address: market,
    abi: marketAbi,
    functionName: "buy",
    args: [tokenId, listing[4]],
    value: listing[1],
  }),
);
await assertRights(await proof(bob), false, false);
await assertRights(await proof(alice), true, true);
const mismatched = await proof(alice, origin, 2n);
assert.equal(
  await verifyBrowserLicenseAuthorization(
    client,
    mismatched.challenge,
    mismatched.signature,
    mismatched.target,
  ),
  undefined,
  "The token must belong to the signed product",
);
const alias = "http://127.0.0.1:3000";
const aliasProof = await proof(alice, alias);
await assertRights(aliasProof, true, true);
assert.equal(
  await verifyBrowserLicenseAuthorization(
    client,
    aliasProof.challenge,
    aliasProof.signature,
    { ...aliasProof.target, origin },
  ),
  undefined,
  "A proof stays bound to its origin",
);

// Optional SDK server integration still supports one-use authentication; the portal does not use it.
const store = new MemoryChallengeStore();
const serverChallenge = createLicenseChallenge(request, origin);
await store.put(serverChallenge);
const serverProof = {
  nonce: serverChallenge.nonce,
  signature: await alice.signMessage({ message: serverChallenge.message }),
};
const expected = { origin, chainId: 31337, license, productId: 1n };
assert.equal(
  await verifyLicenseProof(client, store, serverProof, expected),
  true,
);
assert.equal(
  await verifyLicenseProof(client, store, serverProof, expected),
  false,
);

console.log(
  `Local integration passed: token #${tokenId}; browser signatures, origin/product binding, current ownership/usage, lending, transfer, resale, optional SDK server replay protection and no authorization API.`,
);
