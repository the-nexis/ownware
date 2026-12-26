"use client";

import { useState } from "react";
import { action, positiveId } from "./helpers";
import { Address } from "@scaffold-ui/components";
import { formatEther, parseEther } from "viem";
import { useAccount } from "wagmi";
import {
  useDeployedContractInfo,
  useScaffoldReadContract,
  useScaffoldWriteContract,
  useTargetNetwork,
} from "~~/hooks/scaffold-eth";

export function MarketPanel({ tokenId }: { tokenId: string }) {
  const { address } = useAccount();
  const { targetNetwork } = useTargetNetwork();
  const id = positiveId(tokenId);
  const { data: market } = useDeployedContractInfo({ contractName: "LicenseMarket" });
  const { data: listing } = useScaffoldReadContract({
    contractName: "LicenseMarket",
    functionName: "listings",
    args: [id],
  });
  const { data: owner } = useScaffoldReadContract({
    contractName: "SoftwareLicense",
    functionName: "ownerOf",
    args: [id],
  });
  const { data: version } = useScaffoldReadContract({
    contractName: "SoftwareLicense",
    functionName: "licenseVersion",
    args: [id],
  });
  const { writeContractAsync: writeLicense, isMining: licensePending } = useScaffoldWriteContract({
    contractName: "SoftwareLicense",
  });
  const { writeContractAsync: writeMarket, isMining: marketPending } = useScaffoldWriteContract({
    contractName: "LicenseMarket",
  });
  const [price, setPrice] = useState("0.02");
  const isOwner = owner?.toLowerCase() === address?.toLowerCase();
  const pending = licensePending || marketPending;
  // Public mapping getters return tuples: seller, price, expiry, version, listing ID.
  const live = listing && listing[4] !== 0n;
  const unchanged = live && listing[0].toLowerCase() === owner?.toLowerCase() && listing[3] === version;

  return (
    <section className="card bg-base-100 border border-base-300 p-6 gap-4">
      <h2 className="text-2xl font-bold">Optional resale market</h2>
      <p className="m-0">
        For token #{tokenId || "…"}. Your NFT stays in your wallet until a sale. Direct transfers work independently.
      </p>
      {isOwner && (
        <>
          <label>
            Resale price in ETH
            <input className="input input-bordered w-full" value={price} onChange={e => setPrice(e.target.value)} />
          </label>
          <button
            className="btn btn-outline"
            disabled={pending || !market || !id}
            onClick={() => void action(() => writeLicense({ functionName: "approve", args: [market!.address, id!] }))}
          >
            1. Approve this token for the market
          </button>
          <button
            className="btn btn-secondary"
            disabled={pending || !id}
            onClick={() =>
              void action(async () => {
                const amount = parseEther(price);
                if (amount <= 0n) throw new Error("Price must be positive");
                await writeMarket({
                  functionName: "list",
                  args: [id!, amount, BigInt(Math.floor(Date.now() / 1000) + 7 * 86400)],
                });
              })
            }
          >
            2. List for 7 days
          </button>
        </>
      )}
      {live ? (
        <>
          <div>
            Seller: <Address address={listing[0]} chain={targetNetwork} />
          </div>
          <p className="m-0">
            {formatEther(listing[1])} ETH · Listing #{listing[4].toString()} · Expires{" "}
            {new Date(Number(listing[2]) * 1000).toLocaleString()}
          </p>
          {!unchanged && (
            <p className="text-warning">
              This listing is stale after a transfer or lending change. The owner must create a new listing.
            </p>
          )}
          <button
            className="btn btn-primary"
            disabled={!address || pending || isOwner || !unchanged}
            onClick={() =>
              void action(() => writeMarket({ functionName: "buy", args: [id!, listing[4]], value: listing[1] }))
            }
          >
            Buy resale license
          </button>
          {listing[0].toLowerCase() === address?.toLowerCase() && (
            <button
              className="btn btn-ghost"
              disabled={pending}
              onClick={() => void action(() => writeMarket({ functionName: "cancel", args: [id!] }))}
            >
              Cancel listing
            </button>
          )}
        </>
      ) : (
        <p>No listing for this token.</p>
      )}
      <p className="text-sm m-0">
        Royalties and seller revenue are credited atomically with transfer. Withdraw revenue below. Sales reject active
        loans, expired listings and revoked approvals.
      </p>
    </section>
  );
}
