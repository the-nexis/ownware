"use client";

import { useState } from "react";
import Link from "next/link";
import { RevenuePanel } from "./RevenuePanel";
import { ActionButton, AppIcon, LoadState, Modal, PageIntro, ProtocolNotice, Success } from "./ui";
import { AddressInput } from "@scaffold-ui/components";
import { isAddress, keccak256, parseEther, parseEventLogs, parseUnits, stringToHex, zeroAddress } from "viem";
import { useAccount } from "wagmi";
import { ArrowRightIcon, CheckIcon, GiftIcon, ShieldCheckIcon } from "@heroicons/react/24/outline";
import { type Product, useProtocol, usePublisherProducts, useRefreshOwnware } from "~~/hooks/ownware/useOwnware";
import { useScaffoldWriteContract } from "~~/hooks/scaffold-eth";
import { registeredEvent } from "~~/utils/ownware/abis";
import { dataURI, eth, sameAddress, shortAddress } from "~~/utils/ownware/presentation";

type Draft = { name: string; version: string; description: string; terms: string; price: string; royalty: string };
const initialDraft: Draft = {
  name: "",
  version: "1.0",
  description: "",
  terms:
    "This proof-of-concept license grants perpetual, transferable software usage. The owner may delegate temporary usage. The publisher cannot revoke an existing license or retroactively change its terms.",
  price: "0.01",
  royalty: "5",
};
function IssueLicense({ product, onClose }: { product: Product; onClose: () => void }) {
  const { address } = useAccount();
  const [recipient, setRecipient] = useState("");
  const [done, setDone] = useState(false);
  const { writeContractAsync, isMining } = useScaffoldWriteContract({ contractName: "SoftwareLicense" });
  const refresh = useRefreshOwnware();
  return (
    <Modal open onClose={onClose} title="Issue a license">
      {done ? (
        <Success title="License issued">
          <p>The recipient can view {product.name} in My licenses after connecting their wallet.</p>
          <button className="btn btn-primary w-full" onClick={onClose}>
            Done
          </button>
        </Success>
      ) : (
        <div className="form-stack">
          <p className="intro-copy">
            Gift a license or fulfill a purchase made elsewhere. Issuance creates a new license; it doesn’t change any
            existing owner’s rights.
          </p>
          <label className="field-label">
            Recipient’s wallet
            <AddressInput value={recipient} onChange={setRecipient} placeholder="0x… or an ENS name" />
          </label>
          <ActionButton
            pending={isMining}
            disabled={
              !sameAddress(address, product.publisher) || !isAddress(recipient) || sameAddress(recipient, zeroAddress)
            }
            onAction={async () => {
              const hash = await writeContractAsync({
                functionName: "issue",
                args: [product.id, recipient as `0x${string}`],
              });
              if (hash) {
                setDone(true);
                await refresh();
              }
            }}
          >
            {isMining ? "Issuing…" : "Issue a free license"}
          </ActionButton>
          <p className="small-note">
            Only you, as this product’s publisher, can issue licenses without payment. Network fees still apply.
          </p>
        </div>
      )}
    </Modal>
  );
}
export function Publisher() {
  const { address } = useAccount();
  const { client, registry, ready } = useProtocol();
  const products = usePublisherProducts();
  const refresh = useRefreshOwnware();
  const { writeContractAsync, isMining } = useScaffoldWriteContract({ contractName: "ProductRegistry" });
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [review, setReview] = useState(false);
  const [error, setError] = useState("");
  const [created, setCreated] = useState<bigint>();
  const [issue, setIssue] = useState<Product>();
  const field = (name: keyof Draft, value: string) => {
    setDraft(current => ({ ...current, [name]: value }));
    setError("");
  };
  function reviewDraft() {
    try {
      if (!draft.name.trim() || !draft.version.trim() || !draft.terms.trim())
        throw new Error("Add a name, version and licensing terms.");
      if (parseEther(draft.price) < 0n) throw new Error("The price can’t be negative.");
      if (!/^\d+(\.\d{1,2})?$/.test(draft.royalty) || parseUnits(draft.royalty, 2) > 10_000n)
        throw new Error("Choose a royalty between 0 and 100%, with up to two decimal places.");
      setReview(true);
      setError("");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Check your product details.");
    }
  }
  async function publish() {
    if (!client || !registry) return;
    const name = `${draft.name.trim()} · ${draft.version.trim()}`;
    const hash = await writeContractAsync({
      functionName: "registerProduct",
      args: [
        keccak256(stringToHex(`${draft.name.trim().toLowerCase()}:${draft.version.trim()}`)),
        name,
        dataURI("text/plain", draft.terms),
        keccak256(stringToHex(draft.terms)),
        dataURI("application/json", JSON.stringify({ name, description: draft.description.trim() })),
        parseEther(draft.price),
        parseUnits(draft.royalty, 2),
      ],
    });
    if (!hash) return;
    const receipt = await client.getTransactionReceipt({ hash });
    const events = parseEventLogs({
      abi: [registeredEvent],
      eventName: "ProductRegistered",
      logs: receipt.logs.filter(log => sameAddress(log.address, registry.address)),
    });
    if (events[0]) setCreated(events[0].args.productId);
    await refresh();
  }
  return (
    <div className="page-shell">
      <PageIntro
        title="Publish software"
        description="Register a product with its licensing terms, price and resale royalty, then issue and manage licenses."
      />
      <ProtocolNotice />
      <div className="publish-layout">
        <div className="space-y-7">
          <section className="surface">
            {created ? (
              <Success title="Product registered">
                <p>
                  Your product is registered with immutable terms. Buyers can now purchase licenses directly to their
                  wallets.
                </p>
                <Link className="btn btn-primary" href={`/products/${created}`}>
                  View your product
                  <ArrowRightIcon className="size-4" />
                </Link>
                <button
                  className="btn btn-ghost"
                  onClick={() => {
                    setCreated(undefined);
                    setReview(false);
                    setDraft(initialDraft);
                  }}
                >
                  Publish another product
                </button>
              </Success>
            ) : review ? (
              <div className="form-stack">
                <p className="eyebrow">Review product details</p>
                <h2 className="text-2xl">
                  {draft.name} <span className="text-base-content/50">{draft.version}</span>
                </h2>
                <p className="intro-copy">{draft.description}</p>
                <div>
                  <div className="summary-row">
                    <span>Publisher</span>
                    <strong>{address ? shortAddress(address) : "Your connected wallet"}</strong>
                  </div>
                  <div className="summary-row">
                    <span>Primary license price</span>
                    <strong>{draft.price} ETH</strong>
                  </div>
                  <div className="summary-row">
                    <span>Resale royalty</span>
                    <strong>{draft.royalty}%</strong>
                  </div>
                </div>
                <div className="notice notice-warning mb-0">
                  <ShieldCheckIcon />
                  <p>
                    This record is permanent. The terms, price and royalty cannot be edited later. Publish a new version
                    if they change.
                  </p>
                </div>
                <details className="text-sm">
                  <summary className="cursor-pointer font-medium">Review the exact terms</summary>
                  <p className="detail-terms">{draft.terms}</p>
                </details>
                <ActionButton
                  onAction={publish}
                  pending={isMining}
                  disabled={!ready}
                  connectLabel="Connect wallet to publish"
                >
                  {isMining ? "Registering your product…" : "Publish this version"}
                </ActionButton>
                <button className="btn btn-ghost" disabled={isMining} onClick={() => setReview(false)}>
                  Back to editing
                </button>
              </div>
            ) : (
              <form
                className="form-stack"
                onSubmit={event => {
                  event.preventDefault();
                  reviewDraft();
                }}
              >
                <div>
                  <h2 className="text-xl">Product details</h2>
                  <p className="small-note mt-2">Set the details for this software version.</p>
                </div>
                <div className="grid grid-cols-[1fr_100px] gap-4">
                  <label className="field-label">
                    Software name
                    <input
                      className="input input-bordered"
                      required
                      maxLength={70}
                      value={draft.name}
                      onChange={event => field("name", event.target.value)}
                      placeholder="Product name"
                    />
                  </label>
                  <label className="field-label">
                    Version
                    <input
                      className="input input-bordered"
                      required
                      maxLength={20}
                      value={draft.version}
                      onChange={event => field("version", event.target.value)}
                    />
                  </label>
                </div>
                <label className="field-label">
                  Description
                  <textarea
                    className="textarea textarea-bordered"
                    rows={2}
                    maxLength={240}
                    value={draft.description}
                    onChange={event => field("description", event.target.value)}
                    placeholder="Describe the software and its main features"
                  />
                </label>
                <div className="grid sm:grid-cols-2 gap-4">
                  <label className="field-label">
                    License price (ETH)
                    <input
                      className="input input-bordered"
                      required
                      inputMode="decimal"
                      value={draft.price}
                      onChange={event => field("price", event.target.value)}
                    />
                    <small>Set 0 for free licenses.</small>
                  </label>
                  <label className="field-label">
                    Resale royalty (%)
                    <input
                      className="input input-bordered"
                      required
                      inputMode="decimal"
                      value={draft.royalty}
                      onChange={event => field("royalty", event.target.value)}
                    />
                    <small>Paid by the optional marketplace.</small>
                  </label>
                </div>
                <label className="field-label">
                  Licensing terms
                  <textarea
                    className="textarea textarea-bordered"
                    required
                    rows={7}
                    maxLength={4000}
                    value={draft.terms}
                    onChange={event => field("terms", event.target.value)}
                  />
                  <small>
                    Edit these PoC terms to describe your product. The exact text is embedded in the permanent product
                    record.
                  </small>
                </label>
                {error && (
                  <p className="text-error text-sm" role="alert">
                    {error}
                  </p>
                )}
                <button className="btn btn-primary" type="submit" disabled={!ready}>
                  Review product
                  <ArrowRightIcon className="size-4" />
                </button>
              </form>
            )}
          </section>
          <RevenuePanel />
        </div>
        <aside className="publish-aside">
          <section className="surface">
            <h2>License rules</h2>
            <ul className="space-y-4">
              {[
                "Existing licenses can’t be revoked by their publisher.",
                "New versions do not change the terms of existing licenses.",
                "Transfers do not require publisher approval.",
                "The included resale market pays the registered developer royalty.",
              ].map(text => (
                <li key={text} className="flex gap-3 text-xs leading-6 text-base-content/65">
                  <CheckIcon className="size-4 mt-1 shrink-0 text-primary" />
                  {text}
                </li>
              ))}
            </ul>
            <p className="small-note mt-5">
              Publishing a product does not connect an application automatically. Integrate the SDK to verify its
              licenses independently.
            </p>
          </section>
          {address && ready && (
            <section className="surface">
              <h2>Your published software</h2>
              <LoadState loading={products.isPending} error={products.error} onRetry={products.refetch}>
                {products.data?.length ? (
                  products.data.map(product => (
                    <div key={product.id.toString()} className="product-row">
                      <AppIcon id={product.id} small />
                      <div className="min-w-0 flex-1">
                        <Link href={`/products/${product.id}`}>
                          <h3>{product.name}</h3>
                        </Link>
                        <p>
                          {eth(product.price)} ETH · {Number(product.royaltyBps) / 100}% royalty
                        </p>
                      </div>
                      <button
                        className="btn btn-ghost btn-square btn-sm"
                        type="button"
                        title="Issue a license"
                        aria-label={`Issue a license for ${product.name}`}
                        onClick={() => setIssue(product)}
                      >
                        <GiftIcon className="size-4" />
                      </button>
                    </div>
                  ))
                ) : (
                  <p>No products published by this wallet.</p>
                )}
              </LoadState>
            </section>
          )}
        </aside>
      </div>
      {issue && sameAddress(address, issue.publisher) && (
        <IssueLicense key={`${issue.id}-${address}`} product={issue} onClose={() => setIssue(undefined)} />
      )}
    </div>
  );
}
