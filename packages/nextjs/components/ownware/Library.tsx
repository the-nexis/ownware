"use client";

import { useState } from "react";
import Link from "next/link";
import { type LicenseAction, ManageLicense } from "./ManageLicense";
import { RevenuePanel } from "./RevenuePanel";
import { ActionButton, AppIcon, EmptyState, LoadState, PageIntro, ProtocolNotice } from "./ui";
import { zeroAddress } from "viem";
import { useAccount } from "wagmi";
import { ArrowPathIcon, ArrowRightIcon, ArrowUpRightIcon, ClockIcon } from "@heroicons/react/24/outline";
import { type License, useMyLicenses, useProtocol } from "~~/hooks/ownware/useOwnware";
import { dateTime, eth, sameAddress, shortAddress } from "~~/utils/ownware/presentation";

export function Library() {
  const { address } = useAccount();
  const { ready, market } = useProtocol();
  const query = useMyLicenses();
  const [filter, setFilter] = useState<"all" | "owned" | "borrowed">("all");
  const [selection, setSelection] = useState<{ item: License; mode: LicenseAction }>();
  const licenses = query.data?.licenses || [];
  const filtered = licenses.filter(
    item =>
      filter === "all" || (filter === "owned" ? sameAddress(item.owner, address) : !sameAddress(item.owner, address)),
  );
  const liveSelection = licenses.find(item => item.id === selection?.item.id);
  return (
    <div className="page-shell">
      <PageIntro
        title="My licenses"
        description="View licenses owned by your wallet and temporary access borrowed from other owners."
      >
        <div className="flex items-center gap-2 page-intro-actions">
          <button
            className="btn btn-ghost btn-square"
            type="button"
            aria-label="Refresh licenses"
            disabled={!address || query.isFetching}
            onClick={() => void query.refetch()}
          >
            <ArrowPathIcon className={`size-4 ${query.isFetching ? "animate-spin" : ""}`} />
          </button>
          <Link href="/" className="btn btn-outline">
            Browse software
            <ArrowRightIcon className="size-4" />
          </Link>
        </div>
      </PageIntro>
      <ProtocolNotice />
      {!address ? (
        <EmptyState
          title="Connect your wallet"
          icon="wallet"
          action={<ActionButton onAction={() => {}}>Connect wallet</ActionButton>}
        >
          Connect a wallet to view owned and borrowed licenses.
        </EmptyState>
      ) : (
        ready && (
          <>
            <div className="mb-6">
              <RevenuePanel salesOnly />
            </div>
            <div className="filter-tabs" role="group" aria-label="Filter licenses">
              {(
                [
                  ["all", "All licenses"],
                  ["owned", "Owned"],
                  ["borrowed", "Borrowed"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  className={`filter-tab ${filter === value ? "filter-tab-active" : ""}`}
                  aria-pressed={filter === value}
                  onClick={() => setFilter(value)}
                >
                  {label}
                </button>
              ))}
            </div>
            <LoadState loading={query.isPending} error={query.error} onRetry={query.refetch}>
              {filtered.length ? (
                <div className="card-grid">
                  {filtered.map(item => {
                    const owned = sameAddress(item.owner, address);
                    const lentAway = owned && item.user !== zeroAddress && !sameAddress(item.user, address);
                    return (
                      <article
                        className="surface license-card"
                        key={item.id.toString()}
                        data-testid={`license-card-${item.id}`}
                      >
                        <div className="license-card-heading">
                          <AppIcon id={item.product.id} />
                          <span
                            className={`status-badge ${lentAway ? "status-badge-muted" : item.listed ? "status-badge-gold" : ""}`}
                          >
                            {!owned
                              ? "Borrowed access"
                              : lentAway
                                ? "On loan"
                                : item.listed
                                  ? "Listed for resale"
                                  : "Owned by you"}
                          </span>
                        </div>
                        <div>
                          <h2>{item.product.name}</h2>
                          <p className="license-sub">
                            License #{item.id.toString()} · {owned ? "Perpetual ownership" : "Temporary usage rights"}
                          </p>
                        </div>
                        <div className="license-facts">
                          {!owned ? (
                            <>
                              <span>Owner</span>
                              {shortAddress(item.owner)}
                              <p className="small-note mt-2">Access through {dateTime(item.expires)}</p>
                            </>
                          ) : lentAway ? (
                            <>
                              <span>Borrower</span>
                              {shortAddress(item.user)}
                              <p className="small-note mt-2">Through {dateTime(item.expires)}</p>
                            </>
                          ) : item.listed ? (
                            <>
                              <span>Listing price</span>
                              <strong>{eth(item.listing!.price)} ETH</strong>
                              <p className="small-note mt-2">Usage rights remain with you until the sale.</p>
                            </>
                          ) : (
                            <>
                              <span>License type</span>Perpetual and transferable
                            </>
                          )}
                        </div>
                        <div className="license-actions">
                          <Link className="btn btn-primary" href={`/products/${item.product.id}?license=${item.id}`}>
                            View software
                            <ArrowUpRightIcon className="size-4" />
                          </Link>
                        </div>
                        {owned && (
                          <div className="flex flex-wrap gap-2 -mt-2">
                            <button
                              className="btn btn-ghost btn-sm text-xs"
                              onClick={() => setSelection({ item, mode: lentAway ? "end-loan" : "lend" })}
                            >
                              {lentAway ? "End lending" : "Lend"}
                            </button>
                            <button
                              className="btn btn-ghost btn-sm text-xs"
                              onClick={() => setSelection({ item, mode: "transfer" })}
                            >
                              Transfer
                            </button>
                            {market && (
                              <button
                                className="btn btn-ghost btn-sm text-xs"
                                onClick={() => setSelection({ item, mode: item.listed ? "unlist" : "sell" })}
                              >
                                {item.listed ? "Remove listing" : "Resell"}
                              </button>
                            )}
                          </div>
                        )}
                        {!owned && (
                          <p className="small-note flex gap-2">
                            <ClockIcon className="size-4 shrink-0" />
                            The owner can end lending early. Borrowed licenses can’t be transferred or resold.
                          </p>
                        )}
                      </article>
                    );
                  })}
                </div>
              ) : (
                <EmptyState
                  title={
                    filter === "borrowed"
                      ? "No borrowed licenses"
                      : filter === "owned"
                        ? "No owned licenses"
                        : "No licenses found"
                  }
                  action={
                    <Link className="btn btn-primary" href="/">
                      Browse software
                      <ArrowRightIcon className="size-4" />
                    </Link>
                  }
                >
                  {filter === "borrowed"
                    ? "Temporary access sent to your wallet will appear here automatically."
                    : "Purchase a license, or have someone transfer one to this wallet. It will appear here automatically."}
                </EmptyState>
              )}
            </LoadState>
            <p className="small-note mt-6">
              Your wallet’s ownership and lending records are checked on-chain. Transfers, gifts and borrowed access are
              discovered automatically.
            </p>
          </>
        )
      )}
      {selection && (
        <ManageLicense
          key={`${selection.item.id}-${selection.mode}-${address}`}
          item={liveSelection || selection.item}
          mode={selection.mode}
          active={Boolean(liveSelection && sameAddress(liveSelection.owner, address))}
          onClose={() => setSelection(undefined)}
        />
      )}
    </div>
  );
}
