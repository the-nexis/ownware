import assert from "node:assert/strict";
import { test } from "node:test";
import {
  createPublicClient,
  custom,
  decodeFunctionData,
  encodeFunctionResult,
  zeroAddress,
} from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hardhat } from "viem/chains";
import { parseSiweMessage } from "viem/siwe";
import {
  createLicenseChallenge,
  createBrowserLicenseChallenge,
  verifyBrowserLicenseAuthorization,
  MemoryChallengeStore,
  softwareLicenseAbi,
  verifyLicense,
  verifyLicenseProof,
  verifyLicenseAuthorization,
  type VerificationClient,
} from "../src/index.js";

// Hardhat's public test account: never a production credential.
const alice = privateKeyToAccount(
  "0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f2ff80",
);
const bob = privateKeyToAccount(
  "0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d",
);
const license = "0x0000000000000000000000000000000000000001" as const;
const origin = "http://localhost:3000";
const request = {
  account: alice.address,
  chainId: 31337,
  license,
  productId: 1n,
  tokenId: 1n,
};
const expected = { origin, chainId: 31337, license, productId: 1n };

function client(
  access = true,
  state: {
    owner?: `0x${string}`;
    user?: `0x${string}`;
    productId?: bigint;
    blocks?: string[];
  } = {},
) {
  // Exercise Viem's real ABI encoding/decoding and SIWE signature validation.
  return createPublicClient({
    chain: hardhat,
    transport: custom(
      {
        async request({ method, params }) {
          if (method === "eth_chainId") return "0x7a69";
          if (method === "eth_blockNumber") return "0x10";
          if (method === "eth_call") {
            const call = (
              params as [{ to?: string; data: `0x${string}` }, string]
            )[0];
            if (call.to?.toLowerCase() === license.toLowerCase()) {
              state.blocks?.push((params as unknown as [unknown, string])[1]);
              const { functionName } = decodeFunctionData({
                abi: softwareLicenseAbi,
                data: call.data,
              });
              if (functionName === "ownerOf")
                return encodeFunctionResult({
                  abi: softwareLicenseAbi,
                  functionName,
                  result: state.owner ?? alice.address,
                });
              if (functionName === "userOf")
                return encodeFunctionResult({
                  abi: softwareLicenseAbi,
                  functionName,
                  result: state.user ?? zeroAddress,
                });
              if (functionName === "userExpires")
                return encodeFunctionResult({
                  abi: softwareLicenseAbi,
                  functionName,
                  result: state.user ? 9999999999n : 0n,
                });
              if (functionName === "licenseProduct")
                return encodeFunctionResult({
                  abi: softwareLicenseAbi,
                  functionName,
                  result: state.productId ?? 1n,
                });
              return encodeFunctionResult({
                abi: softwareLicenseAbi,
                functionName: "canUse",
                result: access,
              });
            }
            // Universal signature verifier: let Viem fall back to real EOA recovery.
            throw new Error("No verifier deployed on mock RPC");
          }
          throw new Error(`Unexpected RPC method ${method}`);
        },
      },
      { retryCount: 0 },
    ),
  });
}

async function proofSetup(now = new Date(), signer = alice) {
  const challenge = createLicenseChallenge(
    { ...request, account: signer.address },
    origin,
    now,
  );
  const store = new MemoryChallengeStore();
  await store.put(challenge);
  const signature = await signer.signMessage({ message: challenge.message });
  return { challenge, store, proof: { nonce: challenge.nonce, signature } };
}

test("independent verification checks the RPC chain and on-chain permission", async () => {
  assert.equal(await verifyLicense(client(), request), true);
  assert.equal(await verifyLicense(client(false), request), false);
  await assert.rejects(
    verifyLicense(client(), { ...request, chainId: 1 }),
    /chain/,
  );
});

test("challenge binds address, origin, chain and exact license resource", () => {
  const challenge = createLicenseChallenge(request, origin);
  const parsed = parseSiweMessage(challenge.message);
  assert.equal(parsed.address, alice.address);
  assert.equal(parsed.domain, "localhost:3000");
  assert.equal(parsed.chainId, 31337);
  assert.equal(parsed.uri, origin);
  assert.ok(parsed.resources?.[0].includes(license));
  assert.notEqual(
    challenge.nonce,
    createLicenseChallenge(request, origin).nonce,
  );
  assert.throws(
    () => createLicenseChallenge(request, "http://example.com"),
    /HTTPS/,
  );
  assert.throws(
    () => createLicenseChallenge({ ...request, tokenId: 0n }, origin),
    /Invalid/,
  );
});

test("real wallet signature authenticates once, and replay is denied", async () => {
  const { store, proof } = await proofSetup();
  assert.equal(
    await verifyLicenseProof(client(), store, proof, expected),
    true,
  );
  assert.equal(
    await verifyLicenseProof(client(), store, proof, expected),
    false,
  );
});

test("simultaneous copies of a proof cannot both succeed", async () => {
  const { store, proof } = await proofSetup();
  const results = await Promise.all([
    verifyLicenseProof(client(), store, proof, expected),
    verifyLicenseProof(client(), store, proof, expected),
  ]);
  assert.deepEqual(results.sort(), [false, true]);
});

test("expired, unknown and tampered signatures fail closed", async () => {
  const old = await proofSetup(new Date(Date.now() - 6 * 60_000));
  assert.equal(
    await verifyLicenseProof(client(), old.store, old.proof, expected),
    false,
  );
  const { store, proof } = await proofSetup();
  assert.equal(
    await verifyLicenseProof(
      client(),
      store,
      { ...proof, nonce: "unknown" },
      expected,
    ),
    false,
  );
  const fresh = await proofSetup();
  const badSignature = await alice.signMessage({
    message: `${fresh.challenge.message} modified`,
  });
  // An RPC verifier failure must never turn a wrong signature into an access grant.
  const result = await verifyLicenseProof(
    client(),
    fresh.store,
    { ...fresh.proof, signature: badSignature },
    expected,
  ).catch(() => false);
  assert.equal(result, false);
});

test("wrong origin, contract, product and chain cannot reuse a valid proof", async () => {
  for (const changes of [
    { origin: "https://other.example" },
    { chainId: 1 },
    { license: bob.address },
    { productId: 2n },
  ]) {
    const { store, proof } = await proofSetup();
    assert.equal(
      await verifyLicenseProof(client(), store, proof, {
        ...expected,
        ...changes,
      }),
      false,
    );
  }
});

test("authenticating a wallet does not grant access after its license is transferred or lent", async () => {
  const { store, proof } = await proofSetup();
  assert.equal(
    await verifyLicenseProof(client(false), store, proof, expected),
    false,
  );
});

test("RPC errors propagate without granting access", async () => {
  const broken = {
    ...client(),
    getChainId: async () => {
      throw new Error("RPC unavailable");
    },
  } as VerificationClient;
  await assert.rejects(verifyLicense(broken, request), /unavailable/);
});

test("bounded store refuses excess challenges without evicting valid ones", async () => {
  const store = new MemoryChallengeStore(1);
  const challenge = createLicenseChallenge(request, origin);
  await store.put(challenge);
  await assert.rejects(
    store.put(createLicenseChallenge(request, origin)),
    /Too many/,
  );
  assert.equal((await store.take(challenge.nonce))?.nonce, challenge.nonce);
});

test("authorization reports ownership and usage separately at a single fresh block", async () => {
  const blocks: string[] = [];
  const { store, proof } = await proofSetup();
  const result = await verifyLicenseAuthorization(
    client(true, { blocks }),
    store,
    proof,
    expected,
  );
  assert.equal(result?.walletAuthenticated, true);
  assert.equal(result?.ownsLicense, true);
  assert.equal(result?.canUse, true);
  assert.equal(result?.account, alice.address);
  assert.equal(result?.blockNumber, 16n);
  assert.equal(blocks.length, 5);
  assert.ok(blocks.every((block) => block === "0x10"));
});

test("a lending owner proves ownership while only the borrower is authorized to use", async () => {
  const ownerProof = await proofSetup();
  const ownerResult = await verifyLicenseAuthorization(
    client(false, { user: bob.address }),
    ownerProof.store,
    ownerProof.proof,
    expected,
  );
  assert.equal(ownerResult?.ownsLicense, true);
  assert.equal(ownerResult?.canUse, false);
  const borrowerProof = await proofSetup(new Date(), bob);
  const borrowerResult = await verifyLicenseAuthorization(
    client(true, { user: bob.address }),
    borrowerProof.store,
    borrowerProof.proof,
    expected,
  );
  assert.equal(borrowerResult?.ownsLicense, false);
  assert.equal(borrowerResult?.canUse, true);
  assert.equal(borrowerResult?.user, bob.address);
});

test("a signature made before transfer authenticates the wallet but grants no former-owner rights", async () => {
  const { store, proof } = await proofSetup();
  const result = await verifyLicenseAuthorization(
    client(false, { owner: bob.address }),
    store,
    proof,
    expected,
  );
  assert.equal(result?.walletAuthenticated, true);
  assert.equal(result?.ownsLicense, false);
  assert.equal(result?.canUse, false);
});

test("authorization checks on-chain product identity and consumes failed and concurrent proofs", async () => {
  const mismatch = await proofSetup();
  assert.equal(
    await verifyLicenseAuthorization(
      client(true, { productId: 2n }),
      mismatch.store,
      mismatch.proof,
      expected,
    ),
    undefined,
  );
  assert.equal(
    await verifyLicenseAuthorization(
      client(),
      mismatch.store,
      mismatch.proof,
      expected,
    ),
    undefined,
  );
  const { store, proof } = await proofSetup();
  const results = await Promise.all([
    verifyLicenseAuthorization(client(), store, proof, expected),
    verifyLicenseAuthorization(client(), store, proof, expected),
  ]);
  assert.equal(results.filter(Boolean).length, 1);
  const wrongOrigin = await proofSetup();
  assert.equal(
    await verifyLicenseAuthorization(
      client(),
      wrongOrigin.store,
      wrongOrigin.proof,
      { ...expected, origin: "https://other.example" },
    ),
    undefined,
  );
});

test("authorization RPC failures produce no observation and consume the challenge", async () => {
  const { store, proof } = await proofSetup();
  const broken = {
    ...client(),
    readContract: async () => {
      throw new Error("RPC unavailable");
    },
  } as VerificationClient;
  await assert.rejects(
    verifyLicenseAuthorization(broken, store, proof, expected),
    /unavailable/,
  );
  assert.equal(
    await verifyLicenseAuthorization(client(), store, proof, expected),
    undefined,
  );
});

async function browserProof(signer = alice, now = new Date()) {
  const target = { ...request, account: signer.address, origin };
  const challenge = createBrowserLicenseChallenge(target, origin, now);
  return {
    target,
    challenge,
    signature: await signer.signMessage({ message: challenge.message }),
  };
}

test("browser verification signs a fresh resource-bound message and reads one block without a store", async () => {
  const signed = await browserProof();
  const blocks: string[] = [];
  const result = await verifyBrowserLicenseAuthorization(
    client(true, { blocks }),
    signed.challenge,
    signed.signature,
    signed.target,
  );
  assert.equal(result?.walletAuthenticated, true);
  assert.equal(result?.ownsLicense, true);
  assert.equal(result?.canUse, true);
  assert.equal(result?.blockNumber, 16n);
  assert.equal(blocks.length, 5);
  assert.ok(blocks.every((block) => block === "0x10"));
  assert.notEqual(
    signed.challenge.nonce,
    createBrowserLicenseChallenge(request, origin).nonce,
  );
  assert.ok(
    parseSiweMessage(signed.challenge.message).statement?.includes(
      "browser demo",
    ),
  );
});

test("browser verification distinguishes a borrower from the lending owner", async () => {
  const ownerProof = await browserProof();
  const ownerResult = await verifyBrowserLicenseAuthorization(
    client(false, { user: bob.address }),
    ownerProof.challenge,
    ownerProof.signature,
    ownerProof.target,
  );
  assert.equal(ownerResult?.ownsLicense, true);
  assert.equal(ownerResult?.canUse, false);
  const borrowerProof = await browserProof(bob);
  const borrowerResult = await verifyBrowserLicenseAuthorization(
    client(true, { user: bob.address }),
    borrowerProof.challenge,
    borrowerProof.signature,
    borrowerProof.target,
  );
  assert.equal(borrowerResult?.ownsLicense, false);
  assert.equal(borrowerResult?.canUse, true);
});

test("browser verification rejects wrong wallets, resources, origins and altered signed text", async () => {
  const signed = await browserProof();
  for (const change of [
    { account: bob.address },
    { tokenId: 2n },
    { productId: 2n },
    { license: bob.address },
    { chainId: 1 },
    { origin: "https://other.example" },
  ]) {
    assert.equal(
      await verifyBrowserLicenseAuthorization(
        client(),
        signed.challenge,
        signed.signature,
        { ...signed.target, ...change },
      ),
      undefined,
    );
  }
  // Relabeling the challenge fields must not relabel the resource in its signed message.
  assert.equal(
    await verifyBrowserLicenseAuthorization(
      client(),
      { ...signed.challenge, productId: 2n },
      signed.signature,
      { ...signed.target, productId: 2n },
    ),
    undefined,
  );
  assert.equal(
    await verifyBrowserLicenseAuthorization(
      client(),
      { ...signed.challenge, expiresAt: signed.challenge.expiresAt + 60_000 },
      signed.signature,
      signed.target,
    ),
    undefined,
  );
  assert.equal(
    await verifyBrowserLicenseAuthorization(
      client(),
      { ...signed.challenge, message: "not a signed license message" },
      signed.signature,
      signed.target,
    ),
    undefined,
  );
  const wrongSigner = await bob.signMessage({
    message: signed.challenge.message,
  });
  const result = await verifyBrowserLicenseAuthorization(
    client(),
    signed.challenge,
    wrongSigner,
    signed.target,
  ).catch(() => undefined);
  assert.equal(result, undefined);
  const incorrectProduct = createBrowserLicenseChallenge(
    { ...request, productId: 2n },
    origin,
  );
  assert.equal(
    await verifyBrowserLicenseAuthorization(
      client(),
      incorrectProduct,
      await alice.signMessage({ message: incorrectProduct.message }),
      { ...signed.target, productId: 2n },
    ),
    undefined,
  );
});

test("browser signatures are inspectable again before expiry but rights are always freshly checked", async () => {
  const signed = await browserProof();
  const initial = await verifyBrowserLicenseAuthorization(
    client(),
    signed.challenge,
    signed.signature,
    signed.target,
  );
  assert.equal(initial?.canUse, true);
  const transferred = await verifyBrowserLicenseAuthorization(
    client(false, { owner: bob.address }),
    signed.challenge,
    signed.signature,
    signed.target,
  );
  assert.equal(transferred?.ownsLicense, false);
  assert.equal(transferred?.canUse, false);
  assert.equal(
    await verifyBrowserLicenseAuthorization(
      client(),
      signed.challenge,
      signed.signature,
      signed.target,
      new Date(signed.challenge.expiresAt + 1),
    ),
    undefined,
  );
});

test("browser verification rejects a mismatched chain and propagates RPC failures", async () => {
  const signed = await browserProof();
  const wrongChain = {
    ...client(),
    getChainId: async () => 1,
  } as VerificationClient;
  await assert.rejects(
    verifyBrowserLicenseAuthorization(
      wrongChain,
      signed.challenge,
      signed.signature,
      signed.target,
    ),
    /chain/,
  );
  const broken = {
    ...client(),
    readContract: async () => {
      throw new Error("RPC unavailable");
    },
  } as VerificationClient;
  await assert.rejects(
    verifyBrowserLicenseAuthorization(
      broken,
      signed.challenge,
      signed.signature,
      signed.target,
    ),
    /unavailable/,
  );
});
