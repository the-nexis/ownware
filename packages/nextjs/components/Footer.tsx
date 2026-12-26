"use client";

import Link from "next/link";
import { SwitchTheme } from "~~/components/SwitchTheme";
import { OwnwareMark } from "~~/components/ownware/ui";
import { useTargetNetwork } from "~~/hooks/scaffold-eth";

export const Footer = () => {
  const { targetNetwork } = useTargetNetwork();
  return (
    <footer className="site-footer">
      <div className="footer-inner">
        <div className="footer-brand">
          <OwnwareMark className="size-5" />
          <span>Ownware · Software licensing</span>
        </div>
        <div className="footer-links">
          <span className="hidden sm:inline">Testnet proof of concept</span>
          <Link href="/debug">Contract tools</Link>
          {targetNetwork.id === 31337 && <Link href="/blockexplorer">Block explorer</Link>}
          <a href="https://github.com/scaffold-eth/scaffold-eth-2" target="_blank" rel="noreferrer">
            Built on Scaffold-ETH
          </a>
          <SwitchTheme />
        </div>
      </div>
    </footer>
  );
};
