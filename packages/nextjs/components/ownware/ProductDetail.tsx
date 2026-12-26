"use client";

import { useState } from "react";
import Link from "next/link";
import { LicenseAuthorization } from "./LicenseAuthorization";
import { ActionButton, AppIcon, EmptyState, LoadState, ProtocolNotice, Success } from "./ui";
import { parseEventLogs } from "viem";
import { useAccount } from "wagmi";
import {
  ArrowLeftIcon,
  ArrowRightIcon,
  ArrowsRightLeftIcon,
  ClockIcon,
  ShieldCheckIcon,
} from "@heroicons/react/24/outline";
import { type Product, useMyLicenses, useProduct, useProtocol, useRefreshOwnware } from "~~/hooks/ownware/useOwnware";
import { useScaffoldWriteContract } from "~~/hooks/scaffold-eth";
import { issuedEvent } from "~~/utils/ownware/abis";
import { description, eth, readInlineText, sameAddress, shortAddress } from "~~/utils/ownware/presentation";
import { getBlockExplorerTxLink } from "~~/utils/scaffold-eth";

function PurchaseBox({ product, requestedToken }: { product: Product; requestedToken?: string }) {
  const { address, chainId } = useAccount();
  const { client, license, targetNetwork } = useProtocol();
  const refresh = useRefreshOwnware();
  const inventory = useMyLicenses();
  const applicable = inventory.data?.licenses.filter(item => item.product.id === product.id) || [];
  const [selected, setSelected] = useState(requestedToken || "");
  const item = applicable.find(item => item.id.toString() === selected) || applicable[0];
  const owned = inventory.data?.licenses.find(
    item => item.product.id === product.id && sameAddress(item.owner, address),
  );
  const { writeContractAsync, isMining } = useScaffoldWriteContract({ contractName: "SoftwareLicense" });
  const [accepted, setAccepted] = useState(false);
  const [buyAnother, setBuyAnother] = useState(false);
  const [issued, setIssued] = useState<{ tokenId: bigint; hash: `0x${string}` }>();
  const explorer = issued && getBlockExplorerTxLink(targetNetwork.id, issued.hash);
  async function purchase() {
    if (!address || !client || !license) return;
    const hash = await writeContractAsync({
      functionName: "purchase",
      args: [product.id, address],
      value: product.price,
    });
    if (!hash) return;
    const receipt = await client.getTransactionReceipt({ hash });
    const events = parseEventLogs({
      abi: [issuedEvent],
      eventName: "LicenseIssued",
      logs: receipt.logs.filter(log => sameAddress(log.address, license.address)),
    });
    if (events[0]) setIssued({ tokenId: events[0].args.tokenId, hash });
    await refresh();
  }
  if (issued)
    return (
      <aside className="surface purchase-box">
        <Success title="License purchased">
          <p>The license has been issued to your wallet. View the software or manage the license from My licenses.</p>
          <Link className="btn btn-primary w-full" href={`/products/${product.id}?license=${issued.tokenId}`}>
            View software
            <ArrowRightIcon className="size-4" />
          </Link>
          <Link className="btn btn-outline w-full" href="/licenses">
            View my licenses
          </Link>
          {explorer && (
            <a className="link small-note" href={explorer} target="_blank" rel="noreferrer">
              View transaction
            </a>
          )}
        </Success>
      </aside>
    );
  if (address && inventory.isPending)
    return (
      <aside className="surface purchase-box" aria-busy="true">
        <span className="loading loading-spinner loading-sm text-primary" />
        <p className="intro-copy mt-4">Loading your licenses…</p>
      </aside>
    );
  if (item && !buyAnother)
    return (
      <aside className="surface purchase-box">
        {applicable.length > 1 && (
          <label className="field-label mb-5">
            Choose a license
            <select
              className="select select-bordered w-full"
              value={item.id.toString()}
              onChange={event => setSelected(event.target.value)}
            >
              {applicable.map(value => (
                <option key={value.id.toString()} value={value.id.toString()}>
                  License #{value.id.toString()} · {sameAddress(value.owner, address) ? "Owned" : "Borrowed"}
                </option>
              ))}
            </select>
          </label>
        )}
        <LicenseAuthorization
          key={`${item.id}-${item.version}-${item.owner}-${item.user}-${item.expires}-${address}-${chainId}`}
          item={item}
        />
        <Link className="btn btn-outline w-full mt-6" href="/licenses">
          Go to my licenses
          <ArrowRightIcon className="size-4" />
        </Link>
        <button className="btn btn-ghost w-full mt-2 text-sm" onClick={() => setBuyAnother(true)}>
          {owned ? "Get another license" : "Get your own license"}
        </button>
      </aside>
    );
  return (
    <aside className="surface purchase-box">
      <p className="eyebrow">License price</p>
      <div className="price">
        {product.price === 0n ? "Free" : `${eth(product.price)} ETH`}
        <small>Perpetual license · network fee additional</small>
      </div>
      <ul className="purchase-features">
        <li>
          <ShieldCheckIcon />
          Publisher cannot revoke the license
        </li>
        <li>
          <ArrowsRightLeftIcon />
          Transfers and resale supported
        </li>
        <li>
          <ClockIcon />
          Temporary lending supported
        </li>
      </ul>
      <label className="flex gap-3 items-start text-xs leading-5 mb-5">
        <input
          type="checkbox"
          className="checkbox checkbox-sm checkbox-primary mt-0.5"
          checked={accepted}
          onChange={event => setAccepted(event.target.checked)}
        />
        I’ve read the licensing terms.
      </label>
      <ActionButton
        onAction={purchase}
        pending={isMining}
        disabled={!accepted}
        connectLabel="Connect wallet to purchase"
      >
        {isMining ? "Confirming purchase…" : product.price === 0n ? "Get free license" : "Buy license"}
        <ArrowRightIcon className="size-4" />
      </ActionButton>
      <p className="small-note text-center mt-4">
        The license goes directly to your connected wallet. This is a testnet proof of concept.
      </p>
    </aside>
  );
}
export function ProductDetail({ productId, requestedToken }: { productId: bigint; requestedToken?: string }) {
  const query = useProduct(productId);
  const { ready } = useProtocol();
  const { address } = useAccount();
  const product = query.data;
  const terms = product && readInlineText(product.termsURI, product.termsHash);
  return (
    <div className="page-shell">
      <Link className="back-link" href="/">
        <ArrowLeftIcon className="size-4" />
        Back to software
      </Link>
      <ProtocolNotice />
      {ready && (
        <LoadState loading={query.isPending} error={query.error} onRetry={query.refetch}>
          {product ? (
            <div className="detail-layout">
              <div>
                <div className="detail-heading">
                  <AppIcon id={product.id} />
                  <div>
                    <span className="status-badge">Perpetual software license</span>
                    <h1>{product.name}</h1>
                  </div>
                </div>
                <p className="detail-about">
                  {description(product.licenseURI) ||
                    "A perpetual, transferable software license with temporary lending support."}
                </p>
                <section className="surface mb-6">
                  <h2 className="text-lg">License terms and rights</h2>
                  <p className="intro-copy mt-3">
                    Your publisher can’t change these terms for existing licenses. Temporary lending is revocable by you
                    or an approved operator, and a transfer to a different owner ends any active loan.
                  </p>
                  <div className="summary-row mt-4">
                    <span>Publisher</span>
                    <code>{shortAddress(product.publisher)}</code>
                  </div>
                  <div className="summary-row">
                    <span>Developer royalty on marketplace resales</span>
                    <strong>{Number(product.royaltyBps) / 100}%</strong>
                  </div>
                  <p className="small-note mt-3">Direct transfers are always available. The marketplace is optional.</p>
                </section>
                <section className="surface">
                  <h2 className="text-lg">Licensing terms</h2>
                  {terms ? (
                    <div className="detail-terms">{terms}</div>
                  ) : (
                    <>
                      <p className="intro-copy mt-4">The publisher has attached the terms at this location:</p>
                      <p className="detail-terms">{product.termsURI}</p>
                    </>
                  )}
                  <details className="text-xs text-base-content/60">
                    <summary className="cursor-pointer py-2">Verify the product record</summary>
                    <dl className="space-y-3 break-all pt-3">
                      <div>
                        <dt>Product</dt>
                        <dd>#{product.id.toString()}</dd>
                      </div>
                      <div>
                        <dt>Publisher address</dt>
                        <dd>{product.publisher}</dd>
                      </div>
                      <div>
                        <dt>Terms hash (Keccak-256)</dt>
                        <dd>{product.termsHash}</dd>
                      </div>
                    </dl>
                  </details>
                </section>
              </div>
              <PurchaseBox
                key={`${product.id}-${address}-${requestedToken}`}
                product={product}
                requestedToken={requestedToken}
              />
            </div>
          ) : (
            <EmptyState
              title="Product not found"
              action={
                <Link className="btn btn-primary" href="/">
                  Browse software
                </Link>
              }
            >
              This product may belong to another network.
            </EmptyState>
          )}
        </LoadState>
      )}
    </div>
  );
}
