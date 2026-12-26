import { connectorsForWallets } from "@rainbow-me/rainbowkit";
import {
  base,
  ledgerWallet,
  metaMaskWallet,
  phantomWallet,
  rainbowWallet,
  safeWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import { rainbowkitBurnerWallet } from "burner-connector";
import * as chains from "viem/chains";
import { createConnector } from "wagmi";
import { injected } from "wagmi/connectors";
import scaffoldConfig, { type ScaffoldConfig } from "~~/scaffold.config";

const { burnerWalletMode, targetNetworks } = scaffoldConfig as ScaffoldConfig;

const hasOnlyLocalTargetNetworks = targetNetworks.every(network => network.id === (chains.hardhat as chains.Chain).id);
const showBurnerWallet =
  burnerWalletMode !== "disabled" && (burnerWalletMode === "allNetworks" || hasOnlyLocalTargetNetworks);

// An installed extension already exposes EIP-1193: no SDK bridge or relay is needed.
// Keep RainbowKit's mobile/WalletConnect option when the extension is not present.
const metaMaskExtensionWallet: typeof metaMaskWallet = options => {
  const wallet = metaMaskWallet(options);
  if (!wallet.installed) return wallet;
  return {
    ...wallet,
    createConnector: walletDetails =>
      createConnector(config => ({
        ...injected({
          target: { id: "metaMask", name: "MetaMask", provider: browser => browser?.ethereum },
        })(config),
        ...walletDetails,
      })),
  };
};

// Local test wallets remain available, but a first visit must not silently choose one.
const explicitBurnerWallet: typeof rainbowkitBurnerWallet = () => {
  const wallet = rainbowkitBurnerWallet();
  return {
    ...wallet,
    createConnector: details =>
      createConnector(config => {
        const connector = wallet.createConnector(details)(config);
        const key = "ownware.burner.connected";
        return {
          ...connector,
          async connect(parameters) {
            const result = await connector.connect(parameters);
            await config.storage?.setItem(key, true);
            return result;
          },
          async disconnect() {
            await config.storage?.removeItem(key);
            return connector.disconnect();
          },
          async isAuthorized() {
            return (await config.storage?.getItem(key)) === true && (await connector.isAuthorized());
          },
        };
      }),
  };
};

const wallets = [
  metaMaskExtensionWallet,
  walletConnectWallet,
  ledgerWallet,
  base,
  rainbowWallet,
  phantomWallet,
  safeWallet,
  ...(showBurnerWallet ? [explicitBurnerWallet] : []),
];

/**
 * wagmi connectors for the wagmi context
 */
export const wagmiConnectors = () => {
  return connectorsForWallets(
    [
      {
        groupName: "Supported Wallets",
        wallets,
      },
    ],

    {
      appName: "Ownware",
      projectId: scaffoldConfig.walletConnectProjectId,
    },
  );
};
