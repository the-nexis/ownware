import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { chromium } from "playwright";

// Run against an already-running local frontend. No real wallet, keys or chain are needed.
const port = Number(process.env.OWNWARE_WALLET_TEST_PORT || 3000);
if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error("Invalid test port");
let browser;
before(async () => {
  browser = await chromium.launch({
    headless: true,
    executablePath: process.env.OWNWARE_WALLET_TEST_CHROMIUM || undefined,
  });
});
after(async () => {
  await browser?.close();
});

for (const host of ["localhost", "127.0.0.1"]) {
  for (const discovery of ["none", "legacy", "eip6963"]) {
    test(
      `${host}: initialization and ${discovery === "none" ? "wallet picker" : `${discovery} MetaMask connection`}`,
      { timeout: 60_000 },
      async () => {
        const context = await browser.newContext();
        try {
          if (discovery !== "none")
            await context.addInitScript(mode => {
              let accounts = [];
              const listeners = new Map();
              const requests = [];
              Object.defineProperty(window, "__ownwareWalletRequests", { value: requests });
              const provider = {
                isMetaMask: true,
                isConnected: () => true,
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
                async request({ method }) {
                  requests.push(method);
                  if (method === "eth_accounts") return accounts;
                  if (method === "eth_requestAccounts")
                    return (accounts = ["0x70997970C51812dc3A010C7d01b50e0d17dc79C8"]);
                  if (method === "eth_chainId") return "0x7a69";
                  if (method === "wallet_requestPermissions") return [{ parentCapability: "eth_accounts" }];
                  if (method === "wallet_getPermissions")
                    return accounts.length ? [{ parentCapability: "eth_accounts" }] : [];
                  if (method === "wallet_switchEthereumChain") return null;
                  throw Object.assign(new Error(`Unsupported test-wallet method: ${method}`), { code: 4200 });
                },
              };
              Object.defineProperty(window, "ethereum", { value: provider, configurable: true });
              if (mode === "eip6963") {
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
              }
            }, discovery);
          const page = await context.newPage();
          const errors = [];
          let navigations = 0;
          page.on("pageerror", error => errors.push(error.message));
          page.on("framenavigated", frame => {
            if (frame === page.mainFrame()) navigations++;
          });
          await page.goto(`http://${host}:${port}/`, { waitUntil: "domcontentloaded", timeout: 45_000 });
          const connect = page.getByRole("button", { name: "Connect Wallet", exact: true });
          await connect.click({ timeout: 20_000 });
          await page.getByRole("dialog").waitFor({ timeout: 10_000 });
          if (discovery !== "none") {
            await page.getByRole("dialog").getByRole("button", { name: "MetaMask", exact: true }).click();
            await page.waitForFunction(
              () => window.__ownwareWalletRequests.includes("eth_requestAccounts"),
              undefined,
              { timeout: 10_000 },
            );
            await page.getByText("0x7099...79C8", { exact: true }).waitFor({ timeout: 10_000 });
          }
          // Catch the Turbopack restart loop, which can briefly render a usable button.
          const initialNavigations = navigations;
          await page.waitForTimeout(3000);
          assert.equal(navigations, initialNavigations, "Page must stay hydrated instead of repeatedly reloading");
          assert.deepEqual(errors, [], "No uncaught browser errors");
        } finally {
          await context.close();
        }
      },
    );
  }
}
