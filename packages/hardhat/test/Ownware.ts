import { expect } from "chai";
import { network } from "hardhat";
import type { BaseContract, Signer } from "ethers";

// Ethers BaseContract.connect erases ABI-derived methods; retain this contract type.
function connected<T extends BaseContract>(contract: T, signer: Signer): T {
  return contract.connect(signer) as T;
}

import type { Abi_ProductRegistry } from "../generated/abis/ProductRegistry.js";
import type { Abi_SoftwareLicense } from "../generated/abis/SoftwareLicense.js";
import type { Abi_LicenseMarket } from "../generated/abis/LicenseMarket.js";
import { loadAndExecuteDeploymentsFromFiles } from "../rocketh/environment.js";

const { provider, networkHelpers, ethers } = await network.create();
const price = ethers.parseEther("0.01");
const resalePrice = ethers.parseEther("1");
const key = ethers.id("notes-v1");
const terms = "Ownware demo terms v1: perpetual, transferable software use.";
const termsHash = ethers.keccak256(ethers.toUtf8Bytes(terms));

async function fixture() {
  const env = await loadAndExecuteDeploymentsFromFiles({ provider });
  const r = env.get<Abi_ProductRegistry>("ProductRegistry");
  const l = env.get<Abi_SoftwareLicense>("SoftwareLicense");
  const m = env.get<Abi_LicenseMarket>("LicenseMarket");
  const registry = await ethers.getContractAt(r.abi, r.address);
  const license = await ethers.getContractAt(l.abi, l.address);
  const market = await ethers.getContractAt(m.abi, m.address);
  const [publisher, alice, bob, operator] = await ethers.getSigners();
  const register = (productKey = key) =>
    registry.registerProduct(productKey, "Notes", "ipfs://terms-v1", termsHash, "ipfs://metadata-v1", price, 500);
  await register();
  await license.issue(1, alice.address);
  const deadline = BigInt(await networkHelpers.time.latest()) + 3600n;
  const list = async () => {
    await connected(license, alice).approve(m.address, 1);
    await connected(market, alice).list(1, resalePrice, deadline);
    return (await market.listings(1)).id;
  };
  return { registry, license, market, publisher, alice, bob, operator, register, deadline, list };
}

describe("Ownware protocol", function () {
  describe("ProductRegistry", function () {
    it("anchors immutable publisher, terms, metadata, price and royalties", async function () {
      const { registry, publisher, register } = await networkHelpers.loadFixture(fixture);
      const product = await registry.getProduct(1);
      expect(product.publisher).to.equal(publisher.address);
      expect(product.termsHash).to.equal(termsHash);
      expect(product.termsURI).to.equal("ipfs://terms-v1");
      expect(product.price).to.equal(price);
      expect(product.royaltyBps).to.equal(500);
      await expect(register()).to.be.revertedWithCustomError(registry, "DuplicateProduct");
      expect((await registry.getProduct(1)).termsHash).to.equal(termsHash);
      await expect(register(ethers.id("notes-v2")))
        .to.emit(registry, "ProductRegistered")
        .withArgs(2, publisher.address, ethers.id("notes-v2"));
    });
    it("scopes product keys to the publisher", async function () {
      const { registry, bob } = await networkHelpers.loadFixture(fixture);
      await connected(registry, bob).registerProduct(
        key,
        "Other",
        "ipfs://other",
        ethers.id("other terms"),
        "ipfs://other-meta",
        0,
        0,
      );
      expect(await registry.productIds(bob.address, key)).to.equal(2);
    });
    it("rejects invalid registration data and unknown products", async function () {
      const { registry } = await networkHelpers.loadFixture(fixture);
      for (const [k, name, uri, hash, meta, royalty] of [
        [ethers.ZeroHash, "Notes", "ipfs://terms", termsHash, "ipfs://meta", 0],
        [ethers.id("a"), "", "ipfs://terms", termsHash, "ipfs://meta", 0],
        [ethers.id("b"), "Notes", "", termsHash, "ipfs://meta", 0],
        [ethers.id("c"), "Notes", "ipfs://terms", ethers.ZeroHash, "ipfs://meta", 0],
        [ethers.id("d"), "Notes", "ipfs://terms", termsHash, "", 0],
        [ethers.id("e"), "Notes", "ipfs://terms", termsHash, "ipfs://meta", 10001],
      ] as const) {
        await expect(registry.registerProduct(k, name, uri, hash, meta, 0, royalty)).to.be.revertedWithCustomError(
          registry,
          "InvalidProduct",
        );
      }
      await expect(registry.getProduct(99)).to.be.revertedWithCustomError(registry, "UnknownProduct");
    });
  });

  describe("SoftwareLicense", function () {
    it("allows fixed-price purchases and credits only the publisher", async function () {
      const { license, publisher, bob } = await networkHelpers.loadFixture(fixture);
      await expect(connected(license, bob).purchase(1, bob.address, { value: price }))
        .to.emit(license, "LicenseIssued")
        .withArgs(2, 1, bob.address);
      expect(await license.ownerOf(2)).to.equal(bob.address);
      expect(await license.proceeds(publisher.address)).to.equal(price);
      expect(await license.tokenURI(2)).to.equal("ipfs://metadata-v1");
      expect(await license.royaltyInfo(2, resalePrice)).to.deep.equal([publisher.address, resalePrice / 20n]);
    });
    it("rejects incorrect payments, unauthorized issuance, unknown products and zero recipients", async function () {
      const { registry, license, bob } = await networkHelpers.loadFixture(fixture);
      for (const value of [0n, price + 1n]) {
        await expect(connected(license, bob).purchase(1, bob.address, { value })).to.be.revertedWithCustomError(
          license,
          "IncorrectPayment",
        );
      }
      await expect(connected(license, bob).issue(1, bob.address)).to.be.revertedWithCustomError(
        license,
        "OnlyPublisher",
      );
      await expect(license.issue(99, bob.address)).to.be.revertedWithCustomError(registry, "UnknownProduct");
      await expect(license.purchase(1, ethers.ZeroAddress, { value: price })).to.revert(ethers);
      expect(await license.totalIssued()).to.equal(1);
    });
    it("supports free products without requiring a marketplace", async function () {
      const { registry, license, bob } = await networkHelpers.loadFixture(fixture);
      await registry.registerProduct(ethers.id("free"), "Free", "ipfs://terms", termsHash, "ipfs://meta", 0, 0);
      await connected(license, bob).purchase(2, bob.address);
      expect(await license.canUse(bob.address, 2, 2)).to.equal(true);
    });
    it("allows direct transfers without publisher permission; publisher cannot revoke", async function () {
      const { license, publisher, alice, bob } = await networkHelpers.loadFixture(fixture);
      await expect(connected(license, publisher).transferFrom(alice.address, publisher.address, 1)).to.revert(ethers);
      await connected(license, alice).transferFrom(alice.address, bob.address, 1);
      expect(await license.ownerOf(1)).to.equal(bob.address);
      expect(await license.canUse(alice.address, 1, 1)).to.equal(false);
      expect(await license.canUse(bob.address, 1, 1)).to.equal(true);
    });
    it("checks account, product and token, failing closed for nonexistent licenses", async function () {
      const { license, alice, bob } = await networkHelpers.loadFixture(fixture);
      expect(await license.canUse(alice.address, 1, 1)).to.equal(true);
      expect(await license.canUse(bob.address, 1, 1)).to.equal(false);
      expect(await license.canUse(alice.address, 2, 1)).to.equal(false);
      expect(await license.canUse(alice.address, 1, 99)).to.equal(false);
      expect(await license.canUse(ethers.ZeroAddress, 1, 1)).to.equal(false);
      for (const id of ["0x80ac58cd", "0x5b5e139f", "0xad092b5c", "0x2a55205a"])
        expect(await license.supportsInterface(id)).to.equal(true);
      expect(await license.supportsInterface("0xffffffff")).to.equal(false);
    });
    it("delegates exclusive usage through expiry, then restores owner usage", async function () {
      const { license, alice, bob, deadline } = await networkHelpers.loadFixture(fixture);
      await expect(connected(license, alice).setUser(1, bob.address, deadline))
        .to.emit(license, "UpdateUser")
        .withArgs(1, bob.address, deadline);
      expect(await license.ownerOf(1)).to.equal(alice.address);
      expect(await license.userExpires(1)).to.equal(deadline);
      expect(await license.canUse(alice.address, 1, 1)).to.equal(false);
      expect(await license.canUse(bob.address, 1, 1)).to.equal(true);
      await networkHelpers.time.increaseTo(deadline);
      expect(await license.userOf(1)).to.equal(bob.address);
      await networkHelpers.time.increaseTo(deadline + 1n);
      expect(await license.userOf(1)).to.equal(ethers.ZeroAddress);
      expect(await license.canUse(alice.address, 1, 1)).to.equal(true);
      expect(await license.canUse(bob.address, 1, 1)).to.equal(false);
    });
    it("only owner/approved operators can delegate, replace or clear usage", async function () {
      const { license, alice, bob, operator, deadline } = await networkHelpers.loadFixture(fixture);
      await expect(connected(license, bob).setUser(1, bob.address, deadline)).to.revert(ethers);
      await connected(license, alice).approve(operator.address, 1);
      await connected(license, operator).setUser(1, bob.address, deadline);
      await expect(connected(license, bob).transferFrom(alice.address, bob.address, 1)).to.revert(ethers);
      await expect(connected(license, bob).setUser(1, operator.address, deadline)).to.revert(ethers);
      await connected(license, alice).setUser(1, ethers.ZeroAddress, 123);
      expect(await license.userExpires(1)).to.equal(0);
      expect(await license.canUse(alice.address, 1, 1)).to.equal(true);
      await expect(connected(license, alice).setUser(1, bob.address, 1)).to.be.revertedWithCustomError(
        license,
        "InvalidExpiry",
      );
      await expect(connected(license, alice).setUser(99, bob.address, deadline)).to.revert(ethers);
    });
    it("clears delegation on a transfer and preserves immutable product terms", async function () {
      const { license, registry, alice, bob, operator, deadline } = await networkHelpers.loadFixture(fixture);
      await connected(license, alice).setUser(1, bob.address, deadline);
      await expect(connected(license, alice).transferFrom(alice.address, operator.address, 1))
        .to.emit(license, "UpdateUser")
        .withArgs(1, ethers.ZeroAddress, 0);
      expect(await license.canUse(operator.address, 1, 1)).to.equal(true);
      expect(await license.canUse(bob.address, 1, 1)).to.equal(false);
      expect((await registry.getProduct(await license.licenseProduct(1))).termsHash).to.equal(termsHash);
    });
    it("withdraws only the caller's primary sale proceeds", async function () {
      const { license, publisher, bob } = await networkHelpers.loadFixture(fixture);
      await connected(license, bob).purchase(1, bob.address, { value: price });
      await expect(connected(license, bob).withdraw(bob.address)).to.be.revertedWithCustomError(
        license,
        "InvalidWithdrawal",
      );
      await expect(license.withdraw(ethers.ZeroAddress)).to.be.revertedWithCustomError(license, "InvalidWithdrawal");
      await expect(license.withdraw(publisher.address)).to.changeEtherBalances(
        ethers,
        [license, publisher],
        [-price, price],
      );
      expect(await license.proceeds(publisher.address)).to.equal(0);
    });
  });

  describe("LicenseMarket", function () {
    it("settles atomically without NFT escrow and splits immutable royalties", async function () {
      const { license, market, publisher, alice, bob, list } = await networkHelpers.loadFixture(fixture);
      const id = await list();
      expect(await license.ownerOf(1)).to.equal(alice.address);
      await expect(connected(market, bob).buy(1, id, { value: resalePrice }))
        .to.emit(market, "Sold")
        .withArgs(1, id, bob.address, resalePrice, resalePrice / 20n);
      expect(await license.ownerOf(1)).to.equal(bob.address);
      expect(await market.proceeds(publisher.address)).to.equal(resalePrice / 20n);
      expect(await market.proceeds(alice.address)).to.equal((resalePrice * 19n) / 20n);
      expect((await market.listings(1)).id).to.equal(0);
      await expect(connected(market, alice).withdraw(alice.address)).to.changeEtherBalances(
        ethers,
        [market, alice],
        [(-resalePrice * 19n) / 20n, (resalePrice * 19n) / 20n],
      );
      await expect(market.withdraw(publisher.address)).to.changeEtherBalances(
        ethers,
        [market, publisher],
        [-resalePrice / 20n, resalePrice / 20n],
      );
    });
    it("requires ownership and approval, a positive price and future deadline", async function () {
      const { license, market, alice, bob, deadline } = await networkHelpers.loadFixture(fixture);
      await expect(connected(market, bob).list(1, resalePrice, deadline)).to.be.revertedWithCustomError(
        market,
        "NotSeller",
      );
      await expect(connected(market, alice).list(1, resalePrice, deadline)).to.be.revertedWithCustomError(
        market,
        "NotApproved",
      );
      await connected(license, alice).approve(await market.getAddress(), 1);
      await expect(connected(market, alice).list(1, 0, deadline)).to.be.revertedWithCustomError(
        market,
        "InvalidListing",
      );
      await expect(connected(market, alice).list(1, resalePrice, 1)).to.be.revertedWithCustomError(
        market,
        "InvalidListing",
      );
      await connected(license, alice).setUser(1, bob.address, deadline);
      await expect(connected(market, alice).list(1, resalePrice, deadline)).to.be.revertedWithCustomError(
        market,
        "ActiveLoan",
      );
    });
    it("allows cancellation and rejects unauthorized cancellation or buying twice", async function () {
      const { market, alice, bob, list } = await networkHelpers.loadFixture(fixture);
      const id = await list();
      await expect(connected(market, bob).cancel(1)).to.be.revertedWithCustomError(market, "NotSeller");
      await expect(connected(market, alice).cancel(1)).to.emit(market, "Cancelled").withArgs(1, id);
      await expect(connected(market, bob).buy(1, id, { value: resalePrice })).to.be.revertedWithCustomError(
        market,
        "InvalidListing",
      );
      const next = await list();
      await connected(market, bob).buy(1, next, { value: resalePrice });
      await expect(market.buy(1, next, { value: resalePrice })).to.be.revertedWithCustomError(market, "InvalidListing");
    });
    it("rejects under/overpayment, self-purchases, replaced and expired listings", async function () {
      const { market, alice, bob, deadline, list } = await networkHelpers.loadFixture(fixture);
      const id = await list();
      for (const value of [resalePrice - 1n, resalePrice + 1n])
        await expect(connected(market, bob).buy(1, id, { value })).to.be.revertedWithCustomError(
          market,
          "IncorrectPayment",
        );
      await expect(connected(market, alice).buy(1, id, { value: resalePrice })).to.be.revertedWithCustomError(
        market,
        "InvalidListing",
      );
      await connected(market, alice).list(1, resalePrice, deadline);
      await expect(connected(market, bob).buy(1, id, { value: resalePrice })).to.be.revertedWithCustomError(
        market,
        "InvalidListing",
      );
      const current = (await market.listings(1)).id;
      await networkHelpers.time.increaseTo(deadline + 1n);
      await expect(connected(market, bob).buy(1, current, { value: resalePrice })).to.be.revertedWithCustomError(
        market,
        "InvalidListing",
      );
    });
    it("invalidates listings after transfer away and back, even with renewed approval", async function () {
      const { license, market, alice, bob, list } = await networkHelpers.loadFixture(fixture);
      const id = await list();
      await connected(license, alice).transferFrom(alice.address, bob.address, 1);
      await connected(license, bob).transferFrom(bob.address, alice.address, 1);
      await connected(license, alice).approve(await market.getAddress(), 1);
      await expect(connected(market, bob).buy(1, id, { value: resalePrice })).to.be.revertedWithCustomError(
        market,
        "StaleListing",
      );
    });
    it("invalidates listings when usage changes, even after clearing the loan", async function () {
      const { license, market, alice, bob, deadline, list } = await networkHelpers.loadFixture(fixture);
      const id = await list();
      await connected(license, alice).setUser(1, bob.address, deadline);
      await connected(license, alice).setUser(1, ethers.ZeroAddress, 0);
      await expect(connected(market, bob).buy(1, id, { value: resalePrice })).to.be.revertedWithCustomError(
        market,
        "StaleListing",
      );
    });
    it("allows sellers to revoke approval without locking their license", async function () {
      const { license, market, alice, bob, list } = await networkHelpers.loadFixture(fixture);
      const id = await list();
      await connected(license, alice).approve(ethers.ZeroAddress, 1);
      await expect(connected(market, bob).buy(1, id, { value: resalePrice })).to.be.revertedWithCustomError(
        market,
        "NotApproved",
      );
      await connected(license, alice).transferFrom(alice.address, bob.address, 1);
      expect(await license.ownerOf(1)).to.equal(bob.address);
    });
    it("rolls back settlement if the recipient rejects the NFT and blocks callback reentrancy", async function () {
      const { license, market, alice, publisher, list } = await networkHelpers.loadFixture(fixture);
      const actor = await ethers.deployContract("MarketActor");
      const id = await list();
      const purchase = market.interface.encodeFunctionData("buy", [1, id]);
      await actor.configure(true, ethers.ZeroAddress, "0x");
      await expect(actor.execute(await market.getAddress(), purchase, { value: resalePrice })).to.be.revertedWith(
        "NFT rejected",
      );
      expect(await license.ownerOf(1)).to.equal(alice.address);
      expect(await market.proceeds(alice.address)).to.equal(0);
      expect(await market.proceeds(publisher.address)).to.equal(0);
      expect((await market.listings(1)).id).to.equal(id);
      await actor.configure(false, await market.getAddress(), purchase);
      await actor.execute(await market.getAddress(), purchase, { value: resalePrice });
      expect(await actor.reentrySucceeded()).to.equal(false);
      expect(await license.ownerOf(1)).to.equal(await actor.getAddress());
    });
    it("a publisher rejecting ETH can sell and withdraw to another recipient", async function () {
      const { registry, license, bob } = await networkHelpers.loadFixture(fixture);
      const actor = await ethers.deployContract("MarketActor");
      const registration = registry.interface.encodeFunctionData("registerProduct", [
        ethers.id("actor"),
        "Actor",
        "ipfs://terms",
        termsHash,
        "ipfs://meta",
        price,
        10000,
      ]);
      await actor.execute(await registry.getAddress(), registration);
      await connected(license, bob).purchase(2, bob.address, { value: price });
      await expect(
        actor.execute(
          await license.getAddress(),
          license.interface.encodeFunctionData("withdraw", [await actor.getAddress()]),
        ),
      ).to.be.revertedWithCustomError(license, "PaymentFailed");
      expect(await license.proceeds(await actor.getAddress())).to.equal(price);
      await expect(
        actor.execute(await license.getAddress(), license.interface.encodeFunctionData("withdraw", [bob.address])),
      ).to.changeEtherBalances(ethers, [license, bob], [-price, price]);
    });
  });
});
