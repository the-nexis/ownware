"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { type Address, type Hash, type PublicClient, parseAbiItem, zeroAddress } from "viem";
import { useAccount, usePublicClient } from "wagmi";
import { useTargetNetwork } from "~~/hooks/scaffold-eth";
import { licenseReadAbi, marketReadAbi, registryReadAbi } from "~~/utils/ownware/abis";
import { sameAddress } from "~~/utils/ownware/presentation";
import { type Contract, contracts } from "~~/utils/scaffold-eth/contract";

type Reader = Pick<PublicClient, "readContract" | "getLogs" | "getBlock">;
export type Product = {
  id: bigint;
  publisher: Address;
  name: string;
  termsURI: string;
  termsHash: Hash;
  licenseURI: string;
  price: bigint;
  royaltyBps: bigint;
};
export type Listing = { seller: Address; price: bigint; expires: bigint; version: bigint; id: bigint };
export type License = {
  id: bigint;
  product: Product;
  owner: Address;
  user: Address;
  expires: bigint;
  version: bigint;
  marketApproved: boolean;
  listing?: Listing;
  listed: boolean;
};
type Protocol = {
  registry?: Contract<"ProductRegistry">;
  license?: Contract<"SoftwareLicense">;
  market?: Contract<"LicenseMarket">;
};
type Cursor = { candidates: string[]; block: bigint; hash: Hash };
const transferEvent = parseAbiItem("event Transfer(address indexed from, address indexed to, uint256 indexed tokenId)");
const userEvent = parseAbiItem("event UpdateUser(uint256 indexed tokenId, address indexed user, uint64 expires)");
const listedEvent = parseAbiItem(
  "event Listed(uint256 indexed tokenId, uint256 indexed listingId, address indexed seller, uint256 price, uint64 expires)",
);
const registeredEvent = parseAbiItem(
  "event ProductRegistered(uint256 indexed productId, address indexed publisher, bytes32 indexed key)",
);
const queryOptions = { staleTime: 10_000, refetchInterval: 20_000, refetchOnWindowFocus: true, retry: 1 };

export function useProtocol() {
  const { targetNetwork } = useTargetNetwork();
  const client = usePublicClient({ chainId: targetNetwork.id });
  const configured = contracts?.[targetNetwork.id];
  const protocol: Protocol = {
    registry: configured?.ProductRegistry as Protocol["registry"],
    license: configured?.SoftwareLicense as Protocol["license"],
    market: configured?.LicenseMarket as Protocol["market"],
  };
  const ready = Boolean(protocol.registry && protocol.license && client);
  return { ...protocol, targetNetwork, client, ready };
}

// A small worker pool avoids firing hundreds of parallel RPC requests on a testnet.
async function mapReads<T, R>(items: T[], read: (item: T) => Promise<R>): Promise<R[]> {
  const result = new Array<R>(items.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(6, items.length) }, async () => {
      for (let index = next++; index < items.length; index = next++) result[index] = await read(items[index]);
    }),
  );
  return result;
}
async function readProduct(
  client: Reader,
  registry: NonNullable<Protocol["registry"]>,
  id: bigint,
  blockNumber: bigint,
): Promise<Product> {
  return {
    id,
    ...(await client.readContract({
      address: registry.address,
      abi: registryReadAbi,
      functionName: "getProduct",
      args: [id],
      blockNumber,
    })),
  };
}
async function readLicense(
  client: Reader,
  protocol: Protocol,
  id: bigint,
  blockNumber: bigint,
  timestamp: bigint,
): Promise<License> {
  const { registry, license, market } = protocol;
  if (!registry || !license) throw new Error("Protocol unavailable");
  const read = { address: license.address, abi: licenseReadAbi, blockNumber } as const;
  const [owner, user, expires, productId, version, approved] = await Promise.all([
    client.readContract({ ...read, functionName: "ownerOf", args: [id] }),
    client.readContract({ ...read, functionName: "userOf", args: [id] }),
    client.readContract({ ...read, functionName: "userExpires", args: [id] }),
    client.readContract({ ...read, functionName: "licenseProduct", args: [id] }),
    client.readContract({ ...read, functionName: "licenseVersion", args: [id] }),
    client.readContract({ ...read, functionName: "getApproved", args: [id] }),
  ]);
  const product = await readProduct(client, registry, productId, blockNumber);
  let listing: Listing | undefined;
  let marketApproved = false;
  if (market) {
    const [value, approvedForAll] = await Promise.all([
      client.readContract({
        address: market.address,
        abi: marketReadAbi,
        functionName: "listings",
        args: [id],
        blockNumber,
      }),
      client.readContract({ ...read, functionName: "isApprovedForAll", args: [owner, market.address] }),
    ]);
    listing = { seller: value[0], price: value[1], expires: value[2], version: value[3], id: value[4] };
    marketApproved = sameAddress(approved, market.address) || approvedForAll;
  }
  const listed = Boolean(
    listing &&
    listing.id !== 0n &&
    sameAddress(listing.seller, owner) &&
    listing.version === version &&
    listing.expires >= timestamp &&
    user === zeroAddress &&
    marketApproved,
  );
  return { id, product, owner, user, expires, version, listing, listed, marketApproved };
}

async function cursorStart(client: Reader, previous: Cursor | undefined, firstBlock: bigint, head: bigint) {
  if (previous && previous.block <= head && previous.block >= firstBlock) {
    // Also detects local resets and chain reorganizations, even if addresses stay the same.
    const anchor = await client.getBlock({ blockNumber: previous.block });
    if (anchor.hash === previous.hash) return { from: previous.block + 1n, ids: new Set(previous.candidates) };
  }
  return { from: firstBlock, ids: new Set<string>() };
}
async function ranges(from: bigint, to: bigint, read: (start: bigint, end: bigint) => Promise<void>) {
  for (let start = from; start <= to; start += 500n) await read(start, start + 499n < to ? start + 499n : to);
}

export function useProducts(limit = 12) {
  const protocol = useProtocol();
  const { client, registry, targetNetwork } = protocol;
  return useQuery({
    queryKey: ["ownware", targetNetwork.id, "products", registry?.address, limit],
    enabled: Boolean(client && registry),
    ...queryOptions,
    queryFn: async () => {
      if (!client || !registry) throw new Error("Registry unavailable");
      const head = await client.getBlock();
      const count = await client.readContract({
        address: registry.address,
        abi: registryReadAbi,
        functionName: "productCount",
        blockNumber: head.number,
      });
      const take = count < BigInt(limit) ? Number(count) : limit;
      const ids = Array.from({ length: take }, (_, index) => count - BigInt(index));
      return { count, products: await mapReads(ids, id => readProduct(client, registry, id, head.number)) };
    },
  });
}
export function useProduct(id: bigint | undefined) {
  const { client, registry, targetNetwork } = useProtocol();
  return useQuery({
    queryKey: ["ownware", targetNetwork.id, "product", registry?.address, id?.toString()],
    enabled: Boolean(client && registry && id),
    ...queryOptions,
    queryFn: async () => {
      if (!client || !registry || !id) throw new Error("Product unavailable");
      return readProduct(client, registry, id, (await client.getBlock()).number);
    },
  });
}
export function useMyLicenses() {
  const protocol = useProtocol();
  const { address } = useAccount();
  const { client, registry, license, market, targetNetwork, ready } = protocol;
  const queryClient = useQueryClient();
  const key = ["ownware", targetNetwork.id, "inventory", license?.address, registry?.address, market?.address, address];
  return useQuery({
    queryKey: key,
    enabled: Boolean(ready && address),
    ...queryOptions,
    queryFn: async () => {
      if (!client || !license || !address) throw new Error("Wallet unavailable");
      const head = await client.getBlock();
      const previous = queryClient.getQueryData<Cursor & { licenses: License[] }>(key);
      const cursor = await cursorStart(client, previous, BigInt(license.deployedOnBlock || 0), head.number);
      await ranges(cursor.from, head.number, async (fromBlock, toBlock) => {
        const [transfers, loans] = await Promise.all([
          client.getLogs({
            address: license.address,
            event: transferEvent,
            args: { to: address },
            fromBlock,
            toBlock,
            strict: true,
          }),
          client.getLogs({
            address: license.address,
            event: userEvent,
            args: { user: address },
            fromBlock,
            toBlock,
            strict: true,
          }),
        ]);
        for (const event of [...transfers, ...loans]) cursor.ids.add(event.args.tokenId.toString());
      });
      const records = await mapReads([...cursor.ids], id =>
        readLicense(client, protocol, BigInt(id), head.number, head.timestamp),
      );
      return {
        candidates: [...cursor.ids],
        block: head.number,
        hash: head.hash,
        licenses: records
          .filter(item => sameAddress(item.owner, address) || sameAddress(item.user, address))
          .sort((a, b) => (a.id > b.id ? -1 : 1)),
      };
    },
  });
}
export function useMarketListings() {
  const protocol = useProtocol();
  const { client, market, targetNetwork, ready } = protocol;
  const queryClient = useQueryClient();
  const key = ["ownware", targetNetwork.id, "market", market?.address];
  return useQuery({
    queryKey: key,
    enabled: Boolean(ready && market),
    ...queryOptions,
    queryFn: async () => {
      if (!client || !market) throw new Error("Marketplace unavailable");
      const head = await client.getBlock();
      const previous = queryClient.getQueryData<Cursor & { listings: License[] }>(key);
      const cursor = await cursorStart(client, previous, BigInt(market.deployedOnBlock || 0), head.number);
      await ranges(cursor.from, head.number, async (fromBlock, toBlock) => {
        const events = await client.getLogs({
          address: market.address,
          event: listedEvent,
          fromBlock,
          toBlock,
          strict: true,
        });
        for (const event of events) cursor.ids.add(event.args.tokenId.toString());
      });
      const records = await mapReads([...cursor.ids], async id => {
        const value = await client.readContract({
          address: market.address,
          abi: marketReadAbi,
          functionName: "listings",
          args: [BigInt(id)],
          blockNumber: head.number,
        });
        return value[4] === 0n ? undefined : readLicense(client, protocol, BigInt(id), head.number, head.timestamp);
      });
      return {
        candidates: [...cursor.ids],
        block: head.number,
        hash: head.hash,
        listings: records
          .filter((item): item is License => Boolean(item?.listed))
          .sort((a, b) => (a.listing!.id > b.listing!.id ? -1 : 1)),
      };
    },
  });
}
export function usePublisherProducts() {
  const { client, registry, targetNetwork } = useProtocol();
  const { address } = useAccount();
  return useQuery({
    queryKey: ["ownware", targetNetwork.id, "publisher", registry?.address, address],
    enabled: Boolean(client && registry && address),
    ...queryOptions,
    queryFn: async () => {
      if (!client || !registry || !address) throw new Error("Publisher unavailable");
      const head = await client.getBlock();
      const ids = new Set<string>();
      await ranges(BigInt(registry.deployedOnBlock || 0), head.number, async (fromBlock, toBlock) => {
        const events = await client.getLogs({
          address: registry.address,
          event: registeredEvent,
          args: { publisher: address },
          fromBlock,
          toBlock,
          strict: true,
        });
        for (const event of events) ids.add(event.args.productId.toString());
      });
      return mapReads([...ids].reverse(), id => readProduct(client, registry, BigInt(id), head.number));
    },
  });
}
export function useRefreshOwnware() {
  const client = useQueryClient();
  const { targetNetwork } = useProtocol();
  return () => client.invalidateQueries({ queryKey: ["ownware", targetNetwork.id] });
}
