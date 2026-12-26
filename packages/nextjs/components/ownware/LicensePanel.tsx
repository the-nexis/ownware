"use client";

import { useState } from "react";
import { action, positiveId } from "./helpers";
import { Address, AddressInput } from "@scaffold-ui/components";
import { isAddress, zeroAddress } from "viem";
import { useAccount } from "wagmi";
import { useScaffoldReadContract, useScaffoldWriteContract, useTargetNetwork } from "~~/hooks/scaffold-eth";

export function LicensePanel({ tokenId, setTokenId }: { tokenId: string; setTokenId: (id: string) => void }) {
  const { address } = useAccount();
  const { targetNetwork } = useTargetNetwork();
  const id = positiveId(tokenId);
  const { data: owner } = useScaffoldReadContract({
    contractName: "SoftwareLicense",
    functionName: "ownerOf",
    args: [id],
  });
  const { data: user } = useScaffoldReadContract({
    contractName: "SoftwareLicense",
    functionName: "userOf",
    args: [id],
  });
  const { data: expires } = useScaffoldReadContract({
    contractName: "SoftwareLicense",
    functionName: "userExpires",
    args: [id],
  });
  const { data: productId } = useScaffoldReadContract({
    contractName: "SoftwareLicense",
    functionName: "licenseProduct",
    args: [id],
  });
  const { data: allowed } = useScaffoldReadContract({
    contractName: "SoftwareLicense",
    functionName: "canUse",
    args: [address, productId, id],
  });
  const { writeContractAsync: write, isMining } = useScaffoldWriteContract({ contractName: "SoftwareLicense" });
  const [recipient, setRecipient] = useState("");
  const [hours, setHours] = useState("24");
  const isOwner = address && owner?.toLowerCase() === address.toLowerCase();

  return (
    <section className="card bg-base-100 border border-base-300 p-6 gap-4">
      <h2 className="text-2xl font-bold">Your license rights</h2>
      <label>
        Token ID
        <input
          className="input input-bordered w-full"
          inputMode="numeric"
          value={tokenId}
          onChange={e => setTokenId(e.target.value)}
        />
      </label>
      {owner ? (
        <>
          <div>
            Owner: <Address address={owner} chain={targetNetwork} />
          </div>
          <p className="m-0">
            Product #{productId?.toString()} · Your current usage right:{" "}
            <strong>{!address ? "Connect wallet" : allowed ? "Active" : "Inactive"}</strong>
          </p>
          {user && user !== zeroAddress && (
            <div>
              Temporary user: <Address address={user} chain={targetNetwork} />
              <p>Through {expires ? new Date(Number(expires) * 1000).toLocaleString() : "…"}</p>
            </div>
          )}
          {isOwner && (
            <>
              <AddressInput value={recipient} onChange={setRecipient} placeholder="Recipient or temporary user" />
              <button
                className="btn btn-outline"
                disabled={isMining || !isAddress(recipient) || recipient === zeroAddress}
                onClick={() =>
                  void action(() => write({ functionName: "safeTransferFrom", args: [address!, recipient, id!] }))
                }
              >
                Transfer ownership permanently
              </button>
              <label>
                Loan duration in hours
                <input
                  className="input input-bordered w-full"
                  value={hours}
                  type="number"
                  min="1"
                  max="8760"
                  onChange={e => setHours(e.target.value)}
                />
              </label>
              <button
                className="btn btn-secondary"
                disabled={isMining || !isAddress(recipient) || recipient === zeroAddress}
                onClick={() =>
                  void action(async () => {
                    const duration = Number(hours);
                    if (!Number.isInteger(duration) || duration < 1 || duration > 8760)
                      throw new Error("Choose 1–8760 hours");
                    await write({
                      functionName: "setUser",
                      args: [id!, recipient, BigInt(Math.floor(Date.now() / 1000) + duration * 3600)],
                    });
                  })
                }
              >
                Lend temporary usage
              </button>
              <button
                className="btn btn-ghost"
                disabled={isMining || !user || user === zeroAddress}
                onClick={() => void action(() => write({ functionName: "setUser", args: [id!, zeroAddress, 0n] }))}
              >
                End delegation now
              </button>
            </>
          )}
          <p className="text-sm m-0">
            Lending is revocable by the owner or an approved operator. Only the active borrower can use the software. A
            transfer to a different owner clears the loan; expiry restores owner access.
          </p>
        </>
      ) : (
        <p>
          No license found. Purchase a product, then enter the token ID from its LicenseIssued event in Debug Contracts
          or the transaction receipt.
        </p>
      )}
    </section>
  );
}
