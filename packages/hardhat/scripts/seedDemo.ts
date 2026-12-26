import { readFile } from "node:fs/promises";
import { network } from "hardhat";
import * as artifacts from "../generated/artifacts/index.js";

// This command intentionally has no public-network mode.
const { ethers } = await network.create();
const chain = await ethers.provider.getNetwork();
if (chain.chainId !== 31337n) throw new Error("Demo seed is restricted to local Hardhat");
const deployment = JSON.parse(
  await readFile(new URL("../deployments/default/ProductRegistry.json", import.meta.url), "utf8"),
);
const registry = await ethers.getContractAt(artifacts.ProductRegistry.abi, deployment.address);
const [publisher] = await ethers.getSigners();
const key = ethers.id("ownware-software-demo-v1");
const existing = await registry.productIds(publisher.address, key);
if (existing !== 0n) {
  console.log(`Demo product already registered: ${existing}`);
} else {
  const terms = await readFile(new URL("../../nextjs/public/demo-terms.txt", import.meta.url));
  const metadata = await readFile(new URL("../../nextjs/public/demo-license.json", import.meta.url));
  const tx = await registry.registerProduct(
    key,
    "Ownware Sample Software v1",
    `data:text/plain;base64,${terms.toString("base64")}`,
    ethers.keccak256(terms),
    `data:application/json;base64,${metadata.toString("base64")}`,
    ethers.parseEther("0.01"),
    500,
  );
  await tx.wait();
  console.log(`Demo product registered: ${await registry.productIds(publisher.address, key)}`);
}
