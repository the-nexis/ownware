"use client";

import { useState } from "react";
import Link from "next/link";
import { ActionButton, AppIcon, EmptyState, LoadState, Modal, PageIntro, ProtocolNotice, Success } from "./ui";
import { useAccount } from "wagmi";
import { ArrowPathIcon, ArrowRightIcon, ArrowsRightLeftIcon } from "@heroicons/react/24/outline";
import { type License, useMarketListings, useProtocol, useRefreshOwnware } from "~~/hooks/ownware/useOwnware";
import { useScaffoldWriteContract } from "~~/hooks/scaffold-eth";
import { dateTime, eth, sameAddress, shortAddress } from "~~/utils/ownware/presentation";

function BuyResale({ item, onClose }: { item: License; onClose: () => void }) {
  const { writeContractAsync, isMining } = useScaffoldWriteContract({ contractName: "LicenseMarket" });
  const refresh = useRefreshOwnware();
  const [done, setDone] = useState(false);
  async function buy() {
    if (!item.listing) return;
    const hash = await writeContractAsync({
      functionName: "buy",
      args: [item.id, item.listing.id],
      value: item.listing.price,
    });
    if (hash) {
      setDone(true);
      await refresh();
    }
  }
  return (
    <Modal open onClose={onClose} title={done ? "Purchase complete" : "Review purchase"}>
      {done ? (
        <Success title="License purchased">
          <p>
            The license is now in your wallet. The seller’s access has ended, and the developer royalty was credited
            with the sale.
          </p>
          <Link
            className="btn btn-primary w-full"
            href={`/products/${item.product.id}?license=${item.id}`}
            onClick={onClose}
          >
            View software
            <ArrowRightIcon className="size-4" />
          </Link>
          <Link className="btn btn-outline w-full" href="/licenses" onClick={onClose}>
            View my licenses
          </Link>
        </Success>
      ) : (
        <div className="form-stack">
          <div className="flex items-center gap-4">
            <AppIcon id={item.product.id} />
            <div>
              <h3 className="text-lg">{item.product.name}</h3>
              <p className="small-note mt-1">License #{item.id.toString()}</p>
            </div>
          </div>
          <div>
            <div className="summary-row">
              <span>Seller</span>
              <code>{shortAddress(item.owner)}</code>
            </div>
            <div className="summary-row">
              <span>Purchase price</span>
              <strong>{eth(item.listing!.price)} ETH</strong>
            </div>
            <div className="summary-row">
              <span>Developer royalty (included)</span>
              <strong>{Number(item.product.royaltyBps) / 100}%</strong>
            </div>
          </div>
          <p className="intro-copy">
            Purchasing transfers this license from the seller to your wallet. The original licensing terms remain
            unchanged.
          </p>
          <Link className="link text-xs" href={`/products/${item.product.id}`} onClick={onClose}>
            Read the original licensing terms
          </Link>
          <ActionButton onAction={buy} pending={isMining}>
            {isMining ? "Confirming purchase…" : `Buy for ${eth(item.listing!.price)} ETH`}
          </ActionButton>
          <p className="small-note">
            Network fee additional. If this listing changes or sells first, the transaction cannot complete at different
            terms.
          </p>
        </div>
      )}
    </Modal>
  );
}
export function Marketplace() {
  const { address } = useAccount();
  const { ready, market } = useProtocol();
  const query = useMarketListings();
  const [selected, setSelected] = useState<License>();
  return (
    <div className="page-shell">
      <PageIntro
        title="Resale market"
        description="Buy licenses listed by other owners or list an owned license from My licenses."
      >
        <div className="flex items-center gap-2 page-intro-actions">
          <button
            className="btn btn-ghost btn-square"
            type="button"
            aria-label="Refresh resale listings"
            disabled={query.isFetching}
            onClick={() => void query.refetch()}
          >
            <ArrowPathIcon className={`size-4 ${query.isFetching ? "animate-spin" : ""}`} />
          </button>
          <Link href="/licenses" className="btn btn-outline">
            Sell a license
            <ArrowsRightLeftIcon className="size-4" />
          </Link>
        </div>
      </PageIntro>
      <ProtocolNotice />
      {ready &&
        (market ? (
          <LoadState loading={query.isPending} error={query.error} onRetry={query.refetch}>
            {query.data?.listings.length ? (
              <div className="card-grid">
                {query.data.listings.map(item => (
                  <article
                    key={item.id.toString()}
                    className="surface license-card"
                    data-testid={`resale-card-${item.id}`}
                  >
                    <div className="license-card-heading">
                      <AppIcon id={item.product.id} />
                      <span className="status-badge status-badge-gold">Resale license</span>
                    </div>
                    <div>
                      <h2>{item.product.name}</h2>
                      <p className="license-sub">
                        Offered by {shortAddress(item.owner)} · License #{item.id.toString()}
                      </p>
                    </div>
                    <div className="license-facts">
                      <span>License type</span>Perpetual; original terms apply.
                    </div>
                    <div className="product-bottom mt-auto">
                      <span className="price">
                        {eth(item.listing!.price)} ETH<small>Royalty included</small>
                      </span>
                      {sameAddress(item.owner, address) ? (
                        <Link className="btn btn-outline btn-sm" href="/licenses">
                          Your listing
                        </Link>
                      ) : (
                        <button className="btn btn-primary btn-sm" onClick={() => setSelected(item)}>
                          View offer
                          <ArrowRightIcon className="size-4" />
                        </button>
                      )}
                    </div>
                    <p className="small-note">Listing expires {dateTime(item.listing!.expires)}</p>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyState
                icon="market"
                title="No active listings"
                action={
                  <Link className="btn btn-primary" href="/licenses">
                    List a license
                    <ArrowRightIcon className="size-4" />
                  </Link>
                }
              >
                List an owned license from My licenses to offer it for resale.
              </EmptyState>
            )}
          </LoadState>
        ) : (
          <EmptyState
            title="Marketplace unavailable"
            action={
              <Link className="btn btn-outline" href="/licenses">
                My licenses
              </Link>
            }
          >
            No marketplace is configured on this network. Direct wallet-to-wallet transfers still work.
          </EmptyState>
        ))}
      <p className="small-note mt-6">
        Listings are checked against current ownership, approval and lending state. This market is optional; direct
        license transfers never require it.
      </p>
      {selected && (
        <BuyResale key={`${selected.id}-${address}`} item={selected} onClose={() => setSelected(undefined)} />
      )}
    </div>
  );
}
