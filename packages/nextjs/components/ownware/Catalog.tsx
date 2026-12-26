"use client";

import { useState } from "react";
import Link from "next/link";
import { AppIcon, EmptyState, LearnStrip, LoadState, OwnwareMark, ProtocolNotice } from "./ui";
import {
  ArrowRightIcon,
  ArrowsRightLeftIcon,
  CheckIcon,
  ClockIcon,
  ShieldCheckIcon,
} from "@heroicons/react/24/outline";
import { type Product, useProducts, useProtocol } from "~~/hooks/ownware/useOwnware";
import { description, eth, shortAddress } from "~~/utils/ownware/presentation";

export function ProductCard({ product }: { product: Product }) {
  return (
    <Link href={`/products/${product.id}`} className="product-card" data-testid={`product-card-${product.id}`}>
      <div className="product-art">
        <span className="product-art-badge">Perpetual license</span>
        <AppIcon id={product.id} />
      </div>
      <div className="product-body">
        <p className="product-seller">By {shortAddress(product.publisher)}</p>
        <h3>{product.name}</h3>
        <p className="product-description">
          {description(product.licenseURI) || "A transferable software license, held in your own wallet."}
        </p>
        <div className="product-bottom">
          <span className="price">
            {product.price === 0n ? "Free" : `${eth(product.price)} ETH`}
            <small>Network fee additional</small>
          </span>
          <span className="btn btn-outline btn-sm">
            View software
            <ArrowRightIcon className="size-4" />
          </span>
        </div>
      </div>
    </Link>
  );
}
export function Catalog() {
  const [limit, setLimit] = useState(12);
  const [search, setSearch] = useState("");
  const query = useProducts(limit);
  const { ready } = useProtocol();
  const products = query.data?.products || [];
  const filtered = products.filter(product => product.name.toLowerCase().includes(search.toLowerCase()));
  const more = query.data && BigInt(products.length) < query.data.count;
  return (
    <div className="page-shell">
      <section className="ownware-hero">
        <div>
          <h1>Software licenses</h1>
          <p className="hero-copy">
            Browse software, purchase licenses and manage ownership, lending and resale from your wallet.
          </p>
          <div className="hero-actions">
            <a className="btn btn-primary" href="#software">
              Browse software
              <ArrowRightIcon className="size-4" />
            </a>
            <Link href="/licenses" className="btn btn-outline">
              My licenses
            </Link>
          </div>
          <div className="hero-trust">
            <span>
              <CheckIcon />
              Wallet connection
            </span>
            <span>
              <CheckIcon />
              Transferable licenses
            </span>
            <span>
              <CheckIcon />
              Testnet only
            </span>
          </div>
        </div>
        <div className="ownership-art" aria-label="A software license you can keep, transfer, lend or resell">
          <div className="passport">
            <div className="passport-top">
              <OwnwareMark className="size-6" />
              <span>OWNWARE / LICENSE</span>
            </div>
            <h2>
              Software
              <br />
              license
            </h2>
            <p>Perpetual license</p>
            <div className="passport-bottom">
              <span>TRANSFER</span>
              <span>LENDING</span>
              <span>RESALE</span>
            </div>
          </div>
          <div className="ownership-stamp">
            <ShieldCheckIcon />
            <div>
              <strong>License ownership</strong>
              <span>Recorded on-chain</span>
            </div>
          </div>
        </div>
      </section>
      <section className="benefit-row" aria-label="Your ownership rights">
        <div className="benefit">
          <ShieldCheckIcon />
          <div>
            <h3>Perpetual licenses</h3>
            <p>Publishers cannot revoke an issued license.</p>
          </div>
        </div>
        <div className="benefit">
          <ArrowsRightLeftIcon />
          <div>
            <h3>License transfers</h3>
            <p>Transfer a license directly or list it for resale.</p>
          </div>
        </div>
        <div className="benefit">
          <ClockIcon />
          <div>
            <h3>Temporary lending</h3>
            <p>Assign temporary usage rights while retaining ownership.</p>
          </div>
        </div>
      </section>
      <section id="software" className="scroll-mt-24">
        <div className="section-heading">
          <div>
            <h2>Available software</h2>
            <p>Choose a product to review its licensing terms and price.</p>
          </div>
          {products.length > 1 && !more && (
            <input
              className="input input-bordered input-sm"
              aria-label="Search software"
              placeholder="Search software…"
              value={search}
              onChange={event => setSearch(event.target.value)}
            />
          )}
        </div>
        <ProtocolNotice />
        {ready && (
          <LoadState loading={query.isPending} error={query.error} onRetry={query.refetch}>
            {filtered.length ? (
              <div className={`card-grid ${products.length === 1 ? "catalog-single" : ""}`}>
                {filtered.map(product => (
                  <ProductCard key={product.id.toString()} product={product} />
                ))}
              </div>
            ) : (
              <EmptyState
                title={search ? "No matching software" : "No products available"}
                action={
                  search ? (
                    <button className="btn btn-outline" onClick={() => setSearch("")}>
                      Clear search
                    </button>
                  ) : (
                    <Link className="btn btn-outline" href="/publish">
                      Publish a product
                    </Link>
                  )
                }
              >
                {search
                  ? "Try another name or clear the search."
                  : "Products registered on this network will appear here automatically."}
              </EmptyState>
            )}
            {more && (
              <div className="text-center mt-7">
                <button
                  className="btn btn-outline"
                  onClick={() => setLimit(value => value + 12)}
                  disabled={query.isFetching}
                >
                  Show more software
                </button>
              </div>
            )}
          </LoadState>
        )}
      </section>
      <LearnStrip />
    </div>
  );
}
