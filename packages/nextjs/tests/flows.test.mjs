import assert from "node:assert/strict";
import { test } from "node:test";
import { chromium } from "playwright";
import { privateKeyToAccount } from "viem/accounts";

// Public Hardhat development accounts only. This test never connects to a public chain.
const alice = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
const bob = privateKeyToAccount("0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a");
const accounts = new Map([alice, bob].map(account => [account.address.toLowerCase(), account]));
const port = Number(process.env.OWNWARE_WALLET_TEST_PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid test port");
const origin = `http://localhost:${port}`;
async function rpc(method, params = []) {
  const response = await fetch("http://127.0.0.1:8545", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const data = await response.json();
  if (data.error) throw new Error(data.error.message);
  return data.result;
}

test(
  "guided local UI: purchase, signed access, lending, resale, transfer and publishing",
  { timeout: 240_000 },
  async () => {
    assert.equal(await rpc("eth_chainId"), "0x7a69", "UI transactions must run on local Hardhat");
    const browser = await chromium.launch({
      headless: true,
      executablePath: process.env.OWNWARE_WALLET_TEST_CHROMIUM || undefined,
    });
    const context = await browser.newContext({ viewport: { width: 1440, height: 1000 } });
    await context.grantPermissions(["clipboard-read", "clipboard-write"]);
    const page = await context.newPage();
    page.setDefaultTimeout(20_000);
    const errors = [];
    const authorizationRequests = [];
    await page.route("**/api/authorization/**", async route => {
      authorizationRequests.push(route.request().url());
      await route.abort();
    });
    page.on("pageerror", error => errors.push(error.message));
    try {
      await page.exposeFunction("__ownwareWalletRPC", async ({ method, params = [] }) => {
        if (method === "personal_sign") {
          const account = accounts.get(params[1].toLowerCase());
          if (!account) throw new Error("Unknown local test signer");
          return account.signMessage({ message: { raw: params[0] } });
        }
        if (method === "eth_sendTransaction" && !accounts.has(params[0].from.toLowerCase()))
          throw new Error("Unknown local sender");
        return rpc(method, params);
      });
      await page.addInitScript(initial => {
        let current = localStorage.getItem("ownware.test.account") || initial;
        let authorized = localStorage.getItem("ownware.test.authorized") === "true";
        const listeners = new Map();
        const provider = {
          isMetaMask: true,
          on(name, callback) {
            listeners.set(name, [...(listeners.get(name) || []), callback]);
            return provider;
          },
          removeListener(name, callback) {
            listeners.set(
              name,
              (listeners.get(name) || []).filter(item => item !== callback),
            );
            return provider;
          },
          async request({ method, params = [] }) {
            if (method === "personal_sign" && window.__rejectOwnwareSignature)
              throw Object.assign(new Error("User rejected the signature request."), { code: 4001 });
            if (method === "eth_accounts") return authorized ? [current] : [];
            if (method === "eth_requestAccounts") {
              authorized = true;
              localStorage.setItem("ownware.test.authorized", "true");
              return [current];
            }
            if (method === "wallet_requestPermissions") return [{ parentCapability: "eth_accounts" }];
            if (method === "wallet_getPermissions") return authorized ? [{ parentCapability: "eth_accounts" }] : [];
            if (method === "wallet_getCapabilities") return {};
            if (method === "wallet_switchEthereumChain") return null;
            return window.__ownwareWalletRPC({ method, params });
          },
        };
        Object.defineProperty(window, "ethereum", { value: provider, configurable: true });
        Object.defineProperty(window, "__switchOwnwareAccount", {
          value: next => {
            current = next;
            localStorage.setItem("ownware.test.account", current);
            authorized = true;
            localStorage.setItem("ownware.test.authorized", "true");
            for (const listener of listeners.get("accountsChanged") || []) listener([current]);
          },
        });
        const announce = () =>
          window.dispatchEvent(
            new CustomEvent("eip6963:announceProvider", {
              detail: {
                provider,
                info: {
                  name: "MetaMask",
                  rdns: "io.metamask",
                  uuid: "350670db-19fa-4704-a166-e52e178b59d2",
                  icon: 'data:image/svg+xml,<svg xmlns="http://www.w3.org/2000/svg"/>',
                },
              },
            }),
          );
        window.addEventListener("eip6963:requestProvider", announce);
        announce();
      }, alice.address);
      await page.goto(`${origin}/products/1`, { waitUntil: "domcontentloaded", timeout: 60_000 });
      await page.getByRole("button", { name: "Connect Wallet", exact: true }).click();
      await page.getByRole("dialog").getByRole("button", { name: "MetaMask", exact: true }).click();
      await page.getByText("0x7099...79C8", { exact: true }).waitFor();
      const another = page.getByRole("button", { name: "Get another license", exact: true });
      const terms = page.getByRole("checkbox", { name: "I’ve read the licensing terms." });
      await Promise.any([another.waitFor({ timeout: 20_000 }), terms.waitFor({ timeout: 20_000 })]);
      if (await another.isVisible()) await another.click();
      await terms.check();
      await page.getByRole("button", { name: "Buy license", exact: true }).click();
      await page.getByRole("heading", { name: "License purchased", exact: true }).waitFor({ timeout: 30_000 });
      await page.getByRole("link", { name: "View software", exact: true }).click();
      await page.evaluate(() => {
        window.__rejectOwnwareSignature = true;
      });
      await page.getByRole("button", { name: "Authorize", exact: true }).click();
      await page.getByRole("region", { name: "License authorization" }).getByRole("alert").waitFor();
      assert.equal(
        await page.getByTestId("authorization-result").count(),
        0,
        "A cancelled signature creates no verification record",
      );
      await page.evaluate(() => {
        window.__rejectOwnwareSignature = false;
      });
      await page.getByRole("button", { name: "Authorize", exact: true }).click();
      await page.getByRole("heading", { name: "License verified", exact: true }).waitFor({ timeout: 30_000 });
      const verified = page.getByTestId("authorization-result");
      assert.equal(
        await verified
          .locator(".authorization-check")
          .filter({ hasText: "Ownership verified" })
          .getByText("Yes", { exact: true })
          .count(),
        1,
      );
      await verified.getByText("Verification details", { exact: true }).click();
      await verified.getByText("Wallet signature", { exact: true }).waitFor();
      assert.ok((await verified.innerText()).includes(origin));
      await page.getByRole("button", { name: "Copy verification record", exact: true }).click();
      await page.getByRole("button", { name: "Record copied", exact: true }).waitFor();
      const copied = JSON.parse(await page.evaluate(() => navigator.clipboard.readText()));
      assert.equal(copied.ownsLicense, true);
      assert.equal(copied.verificationMode, "browser");
      assert.ok(copied.signature.startsWith("0x"));
      assert.ok(copied.message.includes("urn:ownware:31337:"));
      if (process.env.OWNWARE_UI_SCREENSHOTS)
        await page.screenshot({
          path: `${process.env.OWNWARE_UI_SCREENSHOTS}/authorization-desktop.png`,
          fullPage: true,
        });
      console.log("Purchase, ownership authorization and inspectable signature passed");
      await page.getByRole("link", { name: "Go to my licenses" }).click();
      const card = page.locator("[data-testid^='license-card-']").first();
      await card.waitFor({ timeout: 20_000 });
      const tokenId = (await card.getAttribute("data-testid")).replace("license-card-", "");
      await card.getByRole("button", { name: "Lend", exact: true }).click();
      await page.getByRole("dialog").getByPlaceholder("0x… or an ENS name").fill(bob.address);
      await page.getByLabel("Access duration").selectOption("600");
      await page.getByRole("button", { name: "Confirm lending", exact: true }).click();
      await page.getByRole("heading", { name: "Lending confirmed" }).waitFor({ timeout: 30_000 });
      await page.getByRole("button", { name: "Back to my licenses", exact: true }).click();
      await page.evaluate(account => window.__switchOwnwareAccount(account), bob.address);
      await page
        .getByTestId(`license-card-${tokenId}`)
        .getByText("Borrowed access", { exact: true })
        .waitFor({ timeout: 30_000 });
      assert.equal(
        await page
          .getByTestId(`license-card-${tokenId}`)
          .getByRole("button", { name: "Transfer", exact: true })
          .count(),
        0,
      );
      await page
        .getByTestId(`license-card-${tokenId}`)
        .getByRole("link", { name: "View software", exact: true })
        .click();
      await page.getByRole("button", { name: "Authorize", exact: true }).click();
      await page.getByRole("heading", { name: "License verified", exact: true }).waitFor({ timeout: 30_000 });
      assert.equal(
        await page
          .getByTestId("authorization-result")
          .locator(".authorization-check")
          .filter({ hasText: "Ownership verified" })
          .getByText("No", { exact: true })
          .count(),
        1,
      );
      console.log("Borrower authorization without ownership passed");
      await page.evaluate(account => window.__switchOwnwareAccount(account), alice.address);
      await page.getByRole("button", { name: "Authorize", exact: true }).waitFor();
      assert.equal(
        await page.getByTestId("authorization-result").count(),
        0,
        "Switching wallets clears the previous proof",
      );
      await page.getByRole("button", { name: "Authorize", exact: true }).click();
      await page.getByRole("heading", { name: "License on loan", exact: true }).waitFor();
      assert.equal(
        await page
          .getByTestId("authorization-result")
          .locator(".authorization-check")
          .filter({ hasText: "Usage rights verified" })
          .getByText("No", { exact: true })
          .count(),
        1,
      );
      await page.getByRole("link", { name: "Go to my licenses" }).click();
      await page
        .getByTestId(`license-card-${tokenId}`)
        .getByRole("button", { name: "End lending", exact: true })
        .click();
      await page.getByRole("button", { name: "End lending now", exact: true }).click();
      await page.getByRole("heading", { name: "Lending ended" }).waitFor({ timeout: 30_000 });
      await page.getByRole("button", { name: "Back to my licenses", exact: true }).click();
      await page.getByTestId(`license-card-${tokenId}`).getByRole("button", { name: "Resell", exact: true }).click();
      await page.getByRole("button", { name: "Approve & list", exact: true }).click();
      await page.getByRole("heading", { name: "License listed" }).waitFor({ timeout: 40_000 });
      await page.getByRole("button", { name: "Back to my licenses", exact: true }).click();
      await page.evaluate(account => window.__switchOwnwareAccount(account), bob.address);
      await page.goto(`${origin}/market`, { waitUntil: "domcontentloaded" });
      await page.getByTestId(`resale-card-${tokenId}`).getByRole("button", { name: "View offer" }).click();
      await page.getByRole("button", { name: "Buy for 0.02 ETH", exact: true }).click();
      await page.getByRole("heading", { name: "License purchased" }).waitFor({ timeout: 30_000 });
      await page.getByRole("link", { name: "View my licenses", exact: true }).click();
      await page.getByTestId(`license-card-${tokenId}`).getByRole("button", { name: "Transfer", exact: true }).click();
      await page.getByRole("dialog").getByPlaceholder("0x… or an ENS name").fill(alice.address);
      await page.getByRole("dialog").getByRole("checkbox").check();
      await page.getByRole("button", { name: "Transfer license", exact: true }).click();
      await page.getByRole("heading", { name: "Ownership transferred" }).waitFor({ timeout: 30_000 });
      await page.getByRole("button", { name: "Back to my licenses", exact: true }).click();
      await page.evaluate(account => window.__switchOwnwareAccount(account), alice.address);
      await page
        .getByTestId(`license-card-${tokenId}`)
        .getByText("Owned by you", { exact: true })
        .waitFor({ timeout: 30_000 });
      await page.getByRole("heading", { name: "Available sale proceeds" }).waitFor();
      await page.getByRole("button", { name: "Withdraw", exact: true }).click();
      await page.getByRole("heading", { name: "Available sale proceeds" }).waitFor({ state: "hidden" });
      console.log("Resale, direct transfer and seller withdrawal passed");
      await page.goto(`${origin}/publish`, { waitUntil: "domcontentloaded" });
      await page.getByText("0x7099...79C8", { exact: true }).waitFor();
      await page.getByRole("heading", { name: "Your published software", exact: true }).waitFor();
      await page.getByLabel("Software name", { exact: true }).fill(`UI flow sample ${Date.now()}`);
      await page.getByRole("button", { name: "Review product", exact: true }).click();
      await page.getByRole("button", { name: "Publish this version", exact: true }).click();
      await page.getByRole("heading", { name: "Product registered" }).waitFor({ timeout: 30_000 });
      await page.getByRole("link", { name: "View your product", exact: true }).click();
      await page.getByRole("checkbox", { name: "I’ve read the licensing terms." }).check();
      await page.getByRole("button", { name: "Buy license", exact: true }).click();
      await page.getByRole("heading", { name: "License purchased", exact: true }).waitFor();
      await page.getByRole("link", { name: "View software", exact: true }).click();
      await page.getByRole("button", { name: "Authorize", exact: true }).click();
      await page.getByRole("heading", { name: "License verified", exact: true }).waitFor();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.getByText("Verification details", { exact: true }).click();
      assert.equal(
        await page.evaluate(() => document.documentElement.scrollWidth > innerWidth),
        false,
        "Signature details fit the mobile viewport",
      );
      if (process.env.OWNWARE_UI_SCREENSHOTS)
        await page.screenshot({
          path: `${process.env.OWNWARE_UI_SCREENSHOTS}/authorization-mobile.png`,
          fullPage: true,
        });
      console.log("Publishing and authorization of a second product passed");
      assert.deepEqual(authorizationRequests, [], "The complete browser journey works without an authorization API");
      assert.deepEqual(errors, [], "No uncaught browser errors during the user journey");
    } catch (error) {
      console.error("Journey URL:", page.url());
      console.error("Visible page:", await page.locator("body").innerText());
      throw error;
    } finally {
      await context.close();
      await browser.close();
    }
  },
);
