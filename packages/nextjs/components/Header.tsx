"use client";

import { useRef } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { Bars3Icon } from "@heroicons/react/24/outline";
import { OwnwareMark } from "~~/components/ownware/ui";
import { RainbowKitCustomConnectButton } from "~~/components/scaffold-eth";
import { useOutsideClick } from "~~/hooks/scaffold-eth";

const links = [
  { label: "Software", href: "/" },
  { label: "My licenses", href: "/licenses" },
  { label: "Resale", href: "/market" },
  { label: "Publish", href: "/publish" },
];
export const HeaderMenuLinks = () => {
  const pathname = usePathname();
  return (
    <>
      {links.map(link => (
        <li key={link.href}>
          <Link
            className={`nav-link ${pathname === link.href || (link.href !== "/" && pathname.startsWith(link.href)) ? "nav-link-active" : ""}`}
            href={link.href}
            aria-current={pathname === link.href ? "page" : undefined}
          >
            {link.label}
          </Link>
        </li>
      ))}
    </>
  );
};
export const Header = () => {
  const ref = useRef<HTMLDetailsElement>(null);
  useOutsideClick(ref, () => ref.current?.removeAttribute("open"));
  return (
    <header className="site-header">
      <div className="header-inner">
        <div className="flex items-center gap-3">
          <details className="dropdown lg:hidden" ref={ref}>
            <summary role="button" className="btn btn-ghost btn-square btn-sm" aria-label="Open navigation">
              <Bars3Icon className="size-5" />
            </summary>
            <ul
              className="menu dropdown-content bg-base-100 shadow-lg border border-base-300 rounded-xl p-2 w-52 mt-4"
              onClick={() => ref.current?.removeAttribute("open")}
            >
              <HeaderMenuLinks />
            </ul>
          </details>
          <Link href="/" className="brand" aria-label="Ownware home">
            <OwnwareMark className="size-8" />
            <span>
              ownware<span className="brand-period">.</span>
            </span>
          </Link>
        </div>
        <nav aria-label="Main navigation" className="hidden lg:block">
          <ul className="flex gap-1 items-center">
            <HeaderMenuLinks />
          </ul>
        </nav>
        <div className="header-wallet">
          <RainbowKitCustomConnectButton />
        </div>
      </div>
    </header>
  );
};
