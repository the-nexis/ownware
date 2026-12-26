"use client";

import { useState } from "react";
import { action, positiveId } from "./helpers";
import { Address, AddressInput } from "@scaffold-ui/components";
import {
  type Hash,
  formatEther,
  isAddress,
  keccak256,
  parseAbiItem,
  parseEther,
  parseEventLogs,
  stringToHex,
} from "viem";
import { useAccount, usePublicClient } from "wagmi";
import {
  useDeployedContractInfo,
  useScaffoldReadContract,
  useScaffoldWriteContract,
  useTargetNetwork,
} from "~~/hooks/scaffold-eth";

export function ProductPanel({ onIssued }: { onIssued: (tokenId: string) => void }) {
  const { address } = useAccount();
  const { targetNetwork } = useTargetNetwork();
  const client = usePublicClient({ chainId: targetNetwork.id });
  const { data: licenseContract } = useDeployedContractInfo({ contractName: "SoftwareLicense" });
  const { data: registryContract } = useDeployedContractInfo({ contractName: "ProductRegistry" });
  const [issuedId, setIssuedId] = useState("");
  async function showIssued(hash: Hash | undefined) {
    if (!hash || !client || !licenseContract) return;
    const receipt = await client.getTransactionReceipt({ hash });
    const events = parseEventLogs({
      abi: [
        parseAbiItem(
          "event LicenseIssued(uint256 indexed tokenId, uint256 indexed productId, address indexed recipient)",
        ),
      ],
      logs: receipt.logs.filter(log => log.address.toLowerCase() === licenseContract.address.toLowerCase()),
    });
    if (events[0]) {
      const token = events[0].args.tokenId.toString();
      setIssuedId(token);
      onIssued(token);
    }
  }
  const [id, setId] = useState("1");
  const [recipient, setRecipient] = useState("");
  const productId = positiveId(id);
  const { data: product, error } = useScaffoldReadContract({
    contractName: "ProductRegistry",
    functionName: "getProduct",
    args: [productId],
  });
  const { writeContractAsync: writeLicense, isMining } = useScaffoldWriteContract({ contractName: "SoftwareLicense" });
  const { writeContractAsync: register, isMining: registering } = useScaffoldWriteContract({
    contractName: "ProductRegistry",
  });
  const [name, setName] = useState("");
  const [key, setKey] = useState("");
  const [termsURI, setTermsURI] = useState("");
  const [termsText, setTermsText] = useState("");
  const [metadataURI, setMetadataURI] = useState("");
  const [price, setPrice] = useState("0.01");
  const [royalty, setRoyalty] = useState("500");

  return (
    <section className="card bg-base-100 border border-base-300 p-6 gap-4">
      <h2 className="text-2xl font-bold">Software products</h2>
      {issuedId && (
        <p role="status" className="text-success">
          License #{issuedId} issued. It is selected in the rights panel.
        </p>
      )}
      <label className="form-control">
        Product ID
        <input
          className="input input-bordered w-full"
          value={id}
          onChange={e => setId(e.target.value)}
          inputMode="numeric"
        />
      </label>
      {product ? (
        <>
          <h3 className="text-xl font-semibold">{product.name}</h3>
          <div>
            Publisher: <Address address={product.publisher} chain={targetNetwork} />
          </div>
          <p className="m-0">
            Perpetual license · {formatEther(product.price)} ETH · {Number(product.royaltyBps) / 100}% marketplace
            royalty
          </p>
          <details className="collapse collapse-arrow bg-base-200">
            <summary className="collapse-title">Immutable licensing terms</summary>
            <div className="collapse-content break-all text-sm">
              <p>Terms URI: {product.termsURI}</p>
              <p>Keccak-256 of exact terms bytes: {product.termsHash}</p>
              <p>Metadata URI: {product.licenseURI}</p>
              <p>
                For the seeded demo, read{" "}
                <a href="/demo-terms.txt" className="link" target="_blank" rel="noreferrer">
                  demo terms
                </a>
                . Other products have their own immutable terms.
              </p>
            </div>
          </details>
          <button
            className="btn btn-primary"
            disabled={!address || isMining || !productId}
            onClick={() =>
              void action(async () =>
                showIssued(
                  await writeLicense({ functionName: "purchase", args: [productId!, address!], value: product.price }),
                ),
              )
            }
          >
            Buy a license for {formatEther(product.price)} ETH
          </button>
          {address?.toLowerCase() === product.publisher.toLowerCase() && (
            <div className="border-t border-base-300 pt-4 flex flex-col gap-3">
              <p className="m-0">Publisher issuance for gifts or purchases made elsewhere:</p>
              <AddressInput value={recipient} onChange={setRecipient} placeholder="License recipient" />
              <button
                className="btn btn-outline"
                disabled={isMining || !isAddress(recipient)}
                onClick={() =>
                  void action(async () =>
                    showIssued(await writeLicense({ functionName: "issue", args: [productId!, recipient] })),
                  )
                }
              >
                Issue to recipient
              </button>
            </div>
          )}
        </>
      ) : (
        <p>
          {error ? "Product not found, or the local chain is unavailable." : "Loading product…"} Start with make dev to
          create the demo product.
        </p>
      )}
      <details className="collapse collapse-arrow bg-base-200">
        <summary className="collapse-title font-semibold">Register your software product</summary>
        <form
          className="collapse-content flex flex-col gap-3"
          onSubmit={e => {
            e.preventDefault();
            void action(async () => {
              if (!/^(?:10000|\d{1,4})$/.test(royalty)) throw new Error("Royalties must be 0–10000 basis points");
              const amount = parseEther(price);
              if (amount < 0n) throw new Error("Price cannot be negative");
              const hash = await register({
                functionName: "registerProduct",
                args: [
                  keccak256(stringToHex(key)),
                  name,
                  termsURI,
                  keccak256(stringToHex(termsText)),
                  metadataURI,
                  amount,
                  BigInt(royalty),
                ],
              });
              if (hash && client && registryContract) {
                const receipt = await client.getTransactionReceipt({ hash });
                const events = parseEventLogs({
                  abi: [
                    parseAbiItem(
                      "event ProductRegistered(uint256 indexed productId, address indexed publisher, bytes32 indexed key)",
                    ),
                  ],
                  logs: receipt.logs.filter(
                    log => log.address.toLowerCase() === registryContract.address.toLowerCase(),
                  ),
                });
                if (events[0]) setId(events[0].args.productId.toString());
              }
            });
          }}
        >
          <p>
            Registration is permanent. New terms require a new version key. Save the exact terms bytes at a durable URI.
          </p>
          <label>
            Product name
            <input
              className="input input-bordered w-full"
              required
              value={name}
              onChange={e => setName(e.target.value)}
            />
          </label>
          <label>
            Your unique version key
            <input
              className="input input-bordered w-full"
              required
              value={key}
              onChange={e => setKey(e.target.value)}
              placeholder="my-app-v1"
            />
          </label>
          <label>
            Terms URI
            <input
              className="input input-bordered w-full"
              required
              value={termsURI}
              onChange={e => setTermsURI(e.target.value)}
              placeholder="ipfs://…"
            />
          </label>
          <label>
            Exact terms text (hashed as UTF-8)
            <textarea
              className="textarea textarea-bordered w-full"
              required
              value={termsText}
              onChange={e => setTermsText(e.target.value)}
            />
          </label>
          <label>
            License metadata URI
            <input
              className="input input-bordered w-full"
              required
              value={metadataURI}
              onChange={e => setMetadataURI(e.target.value)}
              placeholder="ipfs://…"
            />
          </label>
          <label>
            Purchase price in ETH
            <input
              className="input input-bordered w-full"
              required
              value={price}
              onChange={e => setPrice(e.target.value)}
            />
          </label>
          <label>
            Royalty in basis points (500 = 5%)
            <input
              className="input input-bordered w-full"
              required
              value={royalty}
              onChange={e => setRoyalty(e.target.value)}
            />
          </label>
          <button className="btn btn-secondary" disabled={!address || registering}>
            Register immutable product
          </button>
        </form>
      </details>
    </section>
  );
}
