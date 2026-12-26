import {
  getAddress,
  parseAbi,
  type Address,
  type Hex,
  type PublicClient,
} from "viem";
import {
  createSiweMessage,
  generateSiweNonce,
  parseSiweMessage,
} from "viem/siwe";

// A deliberately small ABI lets apps verify licenses without an Ownware service or indexer.
export const softwareLicenseAbi = parseAbi([
  "function canUse(address account, uint256 productId, uint256 tokenId) view returns (bool)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function userOf(uint256 tokenId) view returns (address)",
  "function userExpires(uint256 tokenId) view returns (uint256)",
  "function licenseProduct(uint256 tokenId) view returns (uint256)",
]);

export type LicenseRequest = {
  chainId: number;
  license: Address;
  productId: bigint;
  tokenId: bigint;
  account: Address;
};
export type VerificationClient = Pick<
  PublicClient,
  "getChainId" | "readContract" | "getBlockNumber" | "verifySiweMessage"
>;

/** RPC failures throw, so an unavailable node can never grant access. */
export async function verifyLicense(
  client: VerificationClient,
  request: LicenseRequest,
): Promise<boolean> {
  if ((await client.getChainId()) !== request.chainId)
    throw new Error("RPC chain does not match the license request");
  const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
  return client.readContract({
    address: request.license,
    abi: softwareLicenseAbi,
    functionName: "canUse",
    args: [request.account, request.productId, request.tokenId],
    blockNumber,
  });
}

export type LicenseChallenge = LicenseRequest & {
  nonce: string;
  message: string;
  domain: string;
  uri: string;
  expiresAt: number;
};

const browserVerificationStatement =
  "Verify current ownership and usage rights in this browser demo. This does not grant application access or authorize a transaction.";

function licenseResource(request: LicenseRequest) {
  return `urn:ownware:${request.chainId}:${getAddress(request.license)}:${request.productId}:${request.tokenId}`;
}

/** Optional server integration: issue on the relying application's server. */
export function createLicenseChallenge(
  request: LicenseRequest,
  origin: string,
  now = new Date(),
): LicenseChallenge {
  return createChallenge(
    request,
    origin,
    now,
    "Verify current ownership and usage rights for this Ownware software license. This does not authorize a transaction.",
  );
}

/** Fresh self-challenge for a browser demonstration, not server authentication. */
export function createBrowserLicenseChallenge(
  request: LicenseRequest,
  origin: string,
  now = new Date(),
): LicenseChallenge {
  return createChallenge(request, origin, now, browserVerificationStatement);
}

function createChallenge(
  request: LicenseRequest,
  origin: string,
  now: Date,
  statement: string,
): LicenseChallenge {
  const url = new URL(origin);
  if (
    url.protocol !== "https:" &&
    !(
      url.protocol === "http:" &&
      ["localhost", "127.0.0.1"].includes(url.hostname)
    )
  ) {
    throw new Error("Use HTTPS, except for local development");
  }
  if (
    request.productId <= 0n ||
    request.productId >= 1n << 256n ||
    request.tokenId <= 0n ||
    request.tokenId >= 1n << 256n ||
    !Number.isSafeInteger(request.chainId) ||
    request.chainId <= 0
  ) {
    throw new Error("Invalid license request");
  }
  const nonce = generateSiweNonce();
  const domain = url.host;
  const uri = url.origin;
  const expiresAt = now.getTime() + 5 * 60_000;
  const license = getAddress(request.license);
  const account = getAddress(request.account);
  const message = createSiweMessage({
    address: account,
    chainId: request.chainId,
    domain,
    uri,
    version: "1",
    nonce,
    issuedAt: now,
    expirationTime: new Date(expiresAt),
    statement,
    resources: [licenseResource(request)],
  });
  return {
    ...request,
    account,
    license,
    nonce,
    message,
    domain,
    uri,
    expiresAt,
  };
}

/** take MUST atomically return and delete a challenge, including across workers in production. */
export type ChallengeStore = {
  put(challenge: LicenseChallenge): Promise<void>;
  take(nonce: string): Promise<LicenseChallenge | undefined>;
};

/** Development/single-process store. Use shared atomic storage for multiple server instances. */
export class MemoryChallengeStore implements ChallengeStore {
  private entries = new Map<string, LicenseChallenge>();
  constructor(private readonly capacity = 500) {}
  async put(challenge: LicenseChallenge) {
    for (const [nonce, entry] of this.entries) {
      if (entry.expiresAt <= Date.now()) this.entries.delete(nonce);
    }
    if (this.entries.size >= this.capacity)
      throw new Error("Too many pending challenges");
    this.entries.set(challenge.nonce, challenge);
  }
  async take(nonce: string) {
    const challenge = this.entries.get(nonce);
    this.entries.delete(nonce);
    return challenge;
  }
}

export type Proof = { nonce: string; signature: Hex };
export type VerificationTarget = {
  origin: string;
  chainId: number;
  license: Address;
  productId: bigint;
};

// Both verification modes consume the same one-time challenge before any RPC work.
async function authenticateLicenseProof(
  client: VerificationClient,
  store: ChallengeStore,
  proof: Proof,
  expected: VerificationTarget,
  now: Date,
): Promise<LicenseChallenge | undefined> {
  const challenge = await store.take(proof.nonce);
  if (!challenge || challenge.expiresAt <= now.getTime()) return undefined;
  const origin = new URL(expected.origin).origin;
  if (
    challenge.uri !== origin ||
    challenge.chainId !== expected.chainId ||
    getAddress(challenge.license) !== getAddress(expected.license) ||
    challenge.productId !== expected.productId
  )
    return undefined;
  if ((await client.getChainId()) !== expected.chainId)
    throw new Error("RPC chain does not match the challenge");
  const authenticated = await client.verifySiweMessage({
    message: challenge.message,
    signature: proof.signature,
    address: challenge.account,
    domain: new URL(origin).host,
    nonce: challenge.nonce,
    time: now,
  });
  return authenticated ? challenge : undefined;
}

/** One signature grants one request. Recheck current usage rights after authenticating the wallet. */
export async function verifyLicenseProof(
  client: VerificationClient,
  store: ChallengeStore,
  proof: Proof,
  expected: VerificationTarget,
  now = new Date(),
): Promise<boolean> {
  const challenge = await authenticateLicenseProof(
    client,
    store,
    proof,
    expected,
    now,
  );
  return challenge ? verifyLicense(client, challenge) : false;
}

export type LicenseAuthorization = LicenseRequest & {
  walletAuthenticated: true;
  owner: Address;
  user: Address;
  userExpires: bigint;
  ownsLicense: boolean;
  canUse: boolean;
  blockNumber: bigint;
};

/** Authenticated point-in-time rights, including owners whose usage is currently lent out.
 * Undefined means authentication/resource binding failed. RPC failures throw.
 * A returned record is an observation, never a reusable access credential.
 */
export async function verifyLicenseAuthorization(
  client: VerificationClient,
  store: ChallengeStore,
  proof: Proof,
  expected: VerificationTarget,
  now = new Date(),
): Promise<LicenseAuthorization | undefined> {
  const challenge = await authenticateLicenseProof(
    client,
    store,
    proof,
    expected,
    now,
  );
  if (!challenge) return undefined;
  return readLicenseAuthorization(client, challenge);
}

/** Local inspection only: validates the signed resource, then reads current on-chain rights.
 * There is no consumed-nonce registry or server trust boundary in this mode.
 * Never grant protected server access based on a client-supplied result.
 */
export async function verifyBrowserLicenseAuthorization(
  client: VerificationClient,
  challenge: LicenseChallenge,
  signature: Hex,
  expected: LicenseRequest & { origin: string },
  now = new Date(),
): Promise<LicenseAuthorization | undefined> {
  const origin = new URL(expected.origin).origin;
  if (
    challenge.expiresAt <= now.getTime() ||
    challenge.uri !== origin ||
    challenge.domain !== new URL(origin).host ||
    challenge.chainId !== expected.chainId ||
    challenge.productId !== expected.productId ||
    challenge.tokenId !== expected.tokenId ||
    getAddress(challenge.license) !== getAddress(expected.license) ||
    getAddress(challenge.account) !== getAddress(expected.account)
  )
    return undefined;
  // Bind the actual signed text, not just the accompanying challenge object's fields.
  const parsed = parseSiweMessage(challenge.message);
  if (
    !parsed.address ||
    getAddress(parsed.address) !== getAddress(expected.account) ||
    parsed.chainId !== expected.chainId ||
    parsed.domain !== challenge.domain ||
    parsed.uri !== origin ||
    parsed.nonce !== challenge.nonce ||
    parsed.version !== "1" ||
    parsed.statement !== browserVerificationStatement ||
    parsed.expirationTime?.getTime() !== challenge.expiresAt ||
    parsed.resources?.length !== 1 ||
    parsed.resources[0] !== licenseResource(expected)
  )
    return undefined;
  if ((await client.getChainId()) !== expected.chainId)
    throw new Error("RPC chain does not match the license request");
  const valid = await client.verifySiweMessage({
    message: challenge.message,
    signature,
    address: expected.account,
    domain: challenge.domain,
    nonce: challenge.nonce,
    time: now,
  });
  return valid ? readLicenseAuthorization(client, expected) : undefined;
}

async function readLicenseAuthorization(
  client: VerificationClient,
  request: LicenseRequest,
): Promise<LicenseAuthorization | undefined> {
  const blockNumber = await client.getBlockNumber({ cacheTime: 0 });
  const read = {
    address: request.license,
    abi: softwareLicenseAbi,
    blockNumber,
  } as const;
  const productId = await client.readContract({
    ...read,
    functionName: "licenseProduct",
    args: [request.tokenId],
  });
  if (productId !== request.productId) return undefined;
  const [owner, user, userExpires, canUse] = await Promise.all([
    client.readContract({
      ...read,
      functionName: "ownerOf",
      args: [request.tokenId],
    }),
    client.readContract({
      ...read,
      functionName: "userOf",
      args: [request.tokenId],
    }),
    client.readContract({
      ...read,
      functionName: "userExpires",
      args: [request.tokenId],
    }),
    client.readContract({
      ...read,
      functionName: "canUse",
      args: [request.account, productId, request.tokenId],
    }),
  ]);
  return {
    account: request.account,
    chainId: request.chainId,
    license: request.license,
    productId,
    tokenId: request.tokenId,
    walletAuthenticated: true,
    owner,
    user,
    userExpires,
    ownsLicense: getAddress(owner) === getAddress(request.account),
    canUse,
    blockNumber,
  };
}
