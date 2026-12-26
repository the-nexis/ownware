"use client";

import { useState } from "react";
import { ActionButton } from "./ui";
import {
  type LicenseAuthorization as Authorization,
  createBrowserLicenseChallenge,
  verifyBrowserLicenseAuthorization,
} from "@ownware/sdk";
import { BaseError } from "viem";
import { useAccount, useSignMessage } from "wagmi";
import { CheckCircleIcon, DocumentDuplicateIcon, MinusCircleIcon, ShieldCheckIcon } from "@heroicons/react/24/outline";
import { type License, useProtocol, useRefreshOwnware } from "~~/hooks/ownware/useOwnware";
import { dateTime, sameAddress, shortAddress } from "~~/utils/ownware/presentation";

type Observation = Omit<Authorization, "productId" | "tokenId" | "userExpires" | "blockNumber"> & {
  productId: string;
  tokenId: string;
  userExpires: string;
  blockNumber: string;
  verifiedAt: string;
  origin: string;
};
type VerificationRecord = Observation & { message: string; signature: string; verificationMode: "browser" };

function CheckRow({ label, passed, detail }: { label: string; passed: boolean; detail: string }) {
  const Icon = passed ? CheckCircleIcon : MinusCircleIcon;
  return (
    <div className="authorization-check">
      <Icon className={`size-5 shrink-0 ${passed ? "text-primary" : "text-base-content/40"}`} />
      <div>
        <strong>{label}</strong>
        <span>{detail}</span>
      </div>
      <span className={`status-badge ${passed ? "" : "status-badge-muted"}`}>{passed ? "Yes" : "No"}</span>
    </div>
  );
}

export function LicenseAuthorization({ item }: { item: License }) {
  const { address } = useAccount();
  const { signMessageAsync } = useSignMessage();
  const { client, license, targetNetwork } = useProtocol();
  const refresh = useRefreshOwnware();
  const [step, setStep] = useState<"idle" | "challenge" | "signature" | "verify">("idle");
  const [record, setRecord] = useState<VerificationRecord>();
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const owner = sameAddress(item.owner, address);
  async function authorize() {
    setRecord(undefined);
    setError("");
    setCopied(false);
    setStep("challenge");
    try {
      if (!address || !client || !license)
        throw new Error("Connect your wallet on the selected network to verify a license.");
      const expected = {
        account: address,
        chainId: targetNetwork.id,
        license: license.address,
        productId: item.product.id,
        tokenId: item.id,
        origin: window.location.origin,
      };
      const challenge = createBrowserLicenseChallenge(expected, expected.origin);
      setStep("signature");
      const signature = await signMessageAsync({ message: challenge.message });
      setStep("verify");
      const result = await verifyBrowserLicenseAuthorization(client, challenge, signature, expected);
      if (!result)
        throw new Error("The signature or license could not be verified. Please try again with a fresh message.");
      setRecord({
        ...result,
        productId: result.productId.toString(),
        tokenId: result.tokenId.toString(),
        userExpires: result.userExpires.toString(),
        blockNumber: result.blockNumber.toString(),
        verifiedAt: new Date().toISOString(),
        origin: expected.origin,
        message: challenge.message,
        signature,
        verificationMode: "browser",
      });
    } catch (reason) {
      setError(
        reason instanceof BaseError
          ? reason.shortMessage
          : reason instanceof Error
            ? reason.message
            : "Verification failed. Please try again.",
      );
      await refresh();
    } finally {
      setStep("idle");
    }
  }
  return (
    <section className="license-authorization" aria-label="License authorization">
      <p className="text-sm font-semibold mb-4 md:hidden">{item.product.name}</p>
      <div className="flex items-center justify-between gap-3 mb-5">
        <span className="status-badge">
          <ShieldCheckIcon className="size-3" />
          {owner ? "Owned license" : "Borrowed license"}
        </span>
        <span className="small-note">License #{item.id.toString()}</span>
      </div>
      <h2 className="text-2xl">License verification</h2>
      <p className="intro-copy mt-3">
        Sign a fresh message to verify this wallet’s current rights in your browser. No transaction, payment or token
        approval.
      </p>
      {!owner && (
        <p className="small-note mt-3">
          Borrowed access through {dateTime(item.expires)}. Ownership stays with {shortAddress(item.owner)}.
        </p>
      )}
      <div className="mt-5">
        <ActionButton onAction={authorize} pending={step !== "idle"}>
          {step === "challenge"
            ? "Preparing verification…"
            : step === "signature"
              ? "Confirm in your wallet…"
              : step === "verify"
                ? "Checking license rights…"
                : record
                  ? "Authorize again"
                  : "Authorize"}
          <ShieldCheckIcon className="size-4" />
        </ActionButton>
      </div>
      {error && (
        <p className="text-error text-sm mt-4" role="alert">
          {error}
        </p>
      )}
      {record && (
        <div className="authorization-result mt-6" data-testid="authorization-result" role="status">
          <h3 className="text-lg">
            {record.canUse ? "License verified" : record.ownsLicense ? "License on loan" : "No current license rights"}
          </h3>
          <div className="my-4">
            <CheckRow
              label="Wallet signature verified"
              passed={record.walletAuthenticated}
              detail="Your signature matches this wallet and license."
            />
            <CheckRow
              label="Ownership verified"
              passed={record.ownsLicense}
              detail={
                record.ownsLicense ? "This wallet owns the license NFT." : "This wallet does not own the license NFT."
              }
            />
            <CheckRow
              label="Usage rights verified"
              passed={record.canUse}
              detail={
                record.canUse
                  ? "This wallet could use the software at verification."
                  : record.ownsLicense
                    ? "Temporary usage belongs to the borrower."
                    : "This wallet has no current usage right."
              }
            />
          </div>
          <p className="small-note">
            Browser verification · {new Date(record.verifiedAt).toLocaleTimeString()} at block #{record.blockNumber}.
            Rights can change after lending or transfer. Authorize again for a fresh check.
          </p>
          <details className="verification-details mt-5">
            <summary>Verification details</summary>
            <dl className="space-y-3 my-4">
              {Object.entries({
                Verification: "Browser demo",
                Wallet: record.account,
                Relationship: record.ownsLicense ? "Owner" : record.canUse ? "Borrower" : "No current rights",
                Network: `Chain ${record.chainId}`,
                Contract: record.license,
                Product: record.productId,
                License: record.tokenId,
                Origin: record.origin,
                "Verified at": record.verifiedAt,
                Block: record.blockNumber,
              }).map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
              <div>
                <dt>Signed message</dt>
                <dd>
                  <pre>{record.message}</pre>
                </dd>
              </div>
              <div>
                <dt>Wallet signature</dt>
                <dd>{record.signature}</dd>
              </div>
            </dl>
            <button
              type="button"
              className="btn btn-outline btn-sm"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(JSON.stringify(record, null, 2));
                  setCopied(true);
                } catch {
                  setError("Clipboard unavailable. You can select and copy the verification details above.");
                }
              }}
            >
              <DocumentDuplicateIcon className="size-4" />
              {copied ? "Record copied" : "Copy verification record"}
            </button>
            <p className="small-note mt-3">
              Verified locally using your wallet signature and current on-chain state. Applications must independently
              verify a fresh proof before granting access. This record describes rights at the observed block.
            </p>
          </details>
        </div>
      )}
    </section>
  );
}
