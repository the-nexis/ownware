"use client";

import { useState } from "react";
import { ActionButton, Modal, Success } from "./ui";
import { AddressInput } from "@scaffold-ui/components";
import { isAddress, parseEther, zeroAddress } from "viem";
import { type License, useProtocol, useRefreshOwnware } from "~~/hooks/ownware/useOwnware";
import { useScaffoldWriteContract } from "~~/hooks/scaffold-eth";
import { dateTime, eth, sameAddress, shortAddress } from "~~/utils/ownware/presentation";

type Mode = "lend" | "transfer" | "sell" | "end-loan" | "unlist";
export function ManageLicense({
  item,
  mode,
  active,
  onClose,
}: {
  item: License;
  mode: Mode;
  active: boolean;
  onClose: () => void;
}) {
  const { client, market } = useProtocol();
  const refresh = useRefreshOwnware();
  const { writeContractAsync: writeLicense } = useScaffoldWriteContract({ contractName: "SoftwareLicense" });
  const { writeContractAsync: writeMarket } = useScaffoldWriteContract({ contractName: "LicenseMarket" });
  const [recipient, setRecipient] = useState("");
  const [duration, setDuration] = useState("86400");
  const [price, setPrice] = useState("0.02");
  const [confirmed, setConfirmed] = useState(false);
  const [step, setStep] = useState("");
  const [done, setDone] = useState(false);
  const validRecipient =
    isAddress(recipient) && !sameAddress(recipient, zeroAddress) && !sameAddress(recipient, item.owner);
  let amount = 0n;
  try {
    amount = parseEther(price);
  } catch {
    /* The form stays disabled until the amount is valid. */
  }
  const titles = {
    lend: "Lend your license",
    transfer: "Transfer license",
    sell: "List for resale",
    "end-loan": "End temporary access",
    unlist: "Remove your listing",
  };
  const success = {
    lend: "Lending confirmed",
    transfer: "Ownership transferred",
    sell: "License listed",
    "end-loan": "Lending ended",
    unlist: "Listing removed",
  };
  async function submit() {
    if (!active || !client) return;
    try {
      setStep("Confirm in your wallet…");
      let hash: `0x${string}` | undefined;
      if (mode === "lend") {
        const block = await client.getBlock();
        hash = await writeLicense({
          functionName: "setUser",
          args: [item.id, recipient as `0x${string}`, block.timestamp + BigInt(duration)],
        });
      } else if (mode === "transfer")
        hash = await writeLicense({
          functionName: "safeTransferFrom",
          args: [item.owner, recipient as `0x${string}`, item.id],
        });
      else if (mode === "end-loan")
        hash = await writeLicense({ functionName: "setUser", args: [item.id, zeroAddress, 0n] });
      else if (mode === "unlist") hash = await writeMarket({ functionName: "cancel", args: [item.id] });
      else if (market) {
        if (!item.marketApproved) {
          setStep("Step 1 of 2: approve this license…");
          const approval = await writeLicense({ functionName: "approve", args: [market.address, item.id] });
          if (!approval) return;
        }
        setStep("Confirm the resale listing…");
        const block = await client.getBlock();
        hash = await writeMarket({ functionName: "list", args: [item.id, amount, block.timestamp + 7n * 86400n] });
      }
      if (hash) {
        setDone(true);
        await refresh();
      }
    } finally {
      setStep("");
    }
  }
  const disabled =
    !active ||
    ((mode === "lend" || mode === "transfer") && !validRecipient) ||
    (mode === "transfer" && !confirmed) ||
    (mode === "sell" && (amount <= 0n || !market || item.user !== zeroAddress));
  return (
    <Modal open onClose={onClose} title={done ? "Change confirmed" : titles[mode]}>
      {done ? (
        <Success title={success[mode]}>
          <p>
            {mode === "transfer"
              ? "The license now belongs to the recipient’s wallet."
              : mode === "lend"
                ? "The recipient now has temporary usage rights. You retain ownership and can end lending at any time."
                : mode === "sell"
                  ? "The license remains in your wallet until it sells. Sale proceeds and royalties can be withdrawn after settlement."
                  : "The change is confirmed on-chain."}
          </p>
          <button className="btn btn-primary w-full" onClick={onClose}>
            Back to my licenses
          </button>
        </Success>
      ) : (
        <div className="form-stack">
          <div className="license-facts">
            <span>License</span>
            <strong>{item.product.name}</strong>
            <p className="small-note">License #{item.id.toString()}</p>
          </div>
          {!active && (
            <div className="notice notice-warning">This license is no longer owned by your current wallet.</div>
          )}
          {(mode === "lend" || mode === "transfer") && (
            <label className="field-label">
              {mode === "lend" ? "Borrower’s wallet" : "New owner’s wallet"}
              <AddressInput value={recipient} onChange={setRecipient} placeholder="0x… or an ENS name" />
              <small>Choose a different wallet. Double-check the recipient before confirming.</small>
            </label>
          )}
          {mode === "lend" && (
            <>
              <label className="field-label">
                Access duration
                <select
                  className="select select-bordered"
                  value={duration}
                  onChange={event => setDuration(event.target.value)}
                >
                  <option value="600">10 minutes</option>
                  <option value="3600">1 hour</option>
                  <option value="86400">24 hours</option>
                  <option value="604800">7 days</option>
                  <option value="2592000">30 days</option>
                </select>
              </label>
              <div className="notice mb-0">
                <p>
                  Only the borrower has usage rights during the loan. You retain ownership and can end lending early.
                  Transferring the license to another owner also ends lending.
                </p>
              </div>
            </>
          )}
          {mode === "transfer" && (
            <>
              <div className="notice notice-warning mb-0">
                <p>
                  Ownership moves to the recipient. You’ll lose access, and any active lending will end. The recipient
                  can return it only by choosing to transfer it back.
                </p>
              </div>
              <label className="flex items-start gap-3 text-xs leading-5">
                <input
                  type="checkbox"
                  className="checkbox checkbox-sm checkbox-primary mt-0.5"
                  checked={confirmed}
                  onChange={event => setConfirmed(event.target.checked)}
                />
                I’ve checked the recipient and understand that ownership will move.
              </label>
            </>
          )}
          {mode === "sell" && (
            <>
              <label className="field-label">
                Resale price (ETH)
                <input
                  className="input input-bordered"
                  value={price}
                  inputMode="decimal"
                  onChange={event => setPrice(event.target.value)}
                />
              </label>
              <div>
                <div className="summary-row">
                  <span>Developer royalty</span>
                  <strong>{Number(item.product.royaltyBps) / 100}%</strong>
                </div>
                <div className="summary-row">
                  <span>You receive after sale</span>
                  <strong>{eth(amount > 0n ? amount - (amount * item.product.royaltyBps) / 10_000n : 0n)} ETH</strong>
                </div>
                <div className="summary-row">
                  <span>Listing duration</span>
                  <strong>7 days</strong>
                </div>
              </div>
              {item.user !== zeroAddress ? (
                <div className="notice notice-warning mb-0">
                  End your current loan before creating a resale listing.
                </div>
              ) : (
                <p className="small-note">
                  {item.marketApproved
                    ? "Your license is already approved. One wallet confirmation creates this listing."
                    : "Two wallet confirmations: approve this token for the market, then create the listing."}{" "}
                  Ownership stays with you until a sale.
                </p>
              )}
            </>
          )}
          {mode === "end-loan" && (
            <p className="intro-copy">
              The temporary user ({shortAddress(item.user)}) will lose usage rights immediately, rather than at{" "}
              {dateTime(item.expires)}. Usage rights will return to your wallet.
            </p>
          )}
          {mode === "unlist" && (
            <p className="intro-copy">
              Your license will no longer be offered for sale. It stays in your wallet and you can list it again later.
            </p>
          )}
          <ActionButton onAction={submit} pending={Boolean(step)} disabled={disabled}>
            {step ||
              (mode === "lend"
                ? "Confirm lending"
                : mode === "transfer"
                  ? "Transfer license"
                  : mode === "sell"
                    ? item.marketApproved
                      ? "Create listing"
                      : "Approve & list"
                    : mode === "end-loan"
                      ? "End lending now"
                      : "Remove listing")}
          </ActionButton>
        </div>
      )}
    </Modal>
  );
}
export type LicenseAction = Mode;
