"use client";

import { type ReactNode, useEffect, useId, useRef } from "react";
import Link from "next/link";
import { action } from "./helpers";
import { useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount, useBalance, useSwitchChain, useWalletClient } from "wagmi";
import {
  ArrowRightIcon,
  ArrowUpRightIcon,
  CheckIcon,
  ExclamationTriangleIcon,
  ShieldCheckIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { FaucetButton } from "~~/components/scaffold-eth";
import { useProtocol } from "~~/hooks/ownware/useOwnware";

export function OwnwareMark({ className = "" }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" fill="none" aria-hidden="true" className={className}>
      <path d="M8 3h16l5 5v16l-5 5H8l-5-5V8l5-5Z" stroke="currentColor" strokeWidth="2.6" />
      <path d="m11 16 4 4 7-8" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
export function AppIcon({ id, small = false }: { id: bigint; small?: boolean }) {
  return (
    <div className={`app-icon tone-${Number(id % 4n)} ${small ? "app-icon-small" : ""}`} aria-hidden="true">
      <svg viewBox="0 0 32 32" fill="none">
        <rect x="8" y="4" width="19" height="24" rx="4" stroke="currentColor" strokeWidth="1.7" />
        <path
          d="M5 10h6M5 16h6M5 22h6M15 11h7M15 16h7M15 21h4"
          stroke="currentColor"
          strokeWidth="1.7"
          strokeLinecap="round"
        />
      </svg>
    </div>
  );
}
export function PageIntro({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-intro">
      <div>
        {eyebrow && <p className="eyebrow">{eyebrow}</p>}
        <h1>{title}</h1>
        <p className="intro-copy">{description}</p>
      </div>
      {children}
    </div>
  );
}
export function ActionButton({
  children,
  onAction,
  pending = false,
  disabled = false,
  className = "btn-primary",
  connectLabel = "Connect wallet",
}: {
  children: ReactNode;
  onAction: () => void | Promise<unknown>;
  pending?: boolean;
  disabled?: boolean;
  className?: string;
  connectLabel?: string;
}) {
  const { address, chainId, status } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { data: walletClient } = useWalletClient();
  const { targetNetwork } = useProtocol();
  const { switchChainAsync, isPending } = useSwitchChain();
  if (!address)
    return (
      <button
        type="button"
        className={`btn ${className}`}
        disabled={!openConnectModal || status === "connecting" || status === "reconnecting"}
        onClick={openConnectModal}
      >
        {status === "connecting" || status === "reconnecting" ? "Connecting…" : connectLabel}
      </button>
    );
  if (chainId !== targetNetwork.id)
    return (
      <button
        type="button"
        className={`btn ${className}`}
        disabled={isPending}
        onClick={() => void action(() => switchChainAsync({ chainId: targetNetwork.id }))}
      >
        {isPending ? "Switching…" : `Switch to ${targetNetwork.name}`}
      </button>
    );
  return (
    <button
      type="button"
      className={`btn ${className}`}
      onClick={() =>
        void action(async () => {
          await onAction();
        })
      }
      disabled={disabled || pending || !walletClient || status !== "connected"}
    >
      {pending && <span className="loading loading-spinner loading-xs" />}
      {!walletClient || status !== "connected" ? "Preparing wallet…" : children}
    </button>
  );
}
export function ProtocolNotice() {
  const { ready, targetNetwork } = useProtocol();
  if (ready) return null;
  return (
    <div className="notice notice-warning" role="status">
      <ExclamationTriangleIcon />
      <div>
        <strong>Contracts unavailable on {targetNetwork.name}</strong>
        <p>Contracts have not been deployed on this network. Purchases and license management are unavailable.</p>
      </div>
    </div>
  );
}
export function NetworkGuide() {
  const { address, chainId } = useAccount();
  const { targetNetwork } = useProtocol();
  const { data: balance } = useBalance({
    address,
    chainId: targetNetwork.id,
    query: { enabled: Boolean(address && chainId === targetNetwork.id), refetchInterval: 20_000 },
  });
  if (!address) return null;
  if (chainId !== targetNetwork.id)
    return (
      <div className="network-guide">
        <div>
          <strong>Switch to the selected network</strong>
          <span>
            Ownware is currently running on{" "}
            {targetNetwork.name === "Hardhat" ? "the local demo network" : targetNetwork.name}.
          </span>
        </div>
        <ActionButton onAction={() => {}}>Continue</ActionButton>
      </div>
    );
  if (!balance || balance.value > 0n) return null;
  return (
    <div className="network-guide">
      <div>
        <strong>Test ETH required</strong>
        <span>
          {targetNetwork.id === 31337
            ? "Use the local faucet to try purchases and transfers."
            : "You’ll need Sepolia ETH for purchases and network fees."}
        </span>
      </div>
      {targetNetwork.id === 31337 ? (
        <FaucetButton label="Get test ETH" />
      ) : (
        <a
          className="btn btn-secondary btn-sm"
          href="https://sepolia-faucet.pk910.de/#/"
          target="_blank"
          rel="noreferrer"
        >
          Get Sepolia ETH
          <ArrowUpRightIcon className="size-4" />
        </a>
      )}
    </div>
  );
}
export function EmptyState({
  title,
  children,
  icon = "collection",
  action: cta,
}: {
  title: string;
  children: ReactNode;
  icon?: "collection" | "wallet" | "market";
  action?: ReactNode;
}) {
  return (
    <div className="empty-state">
      <div className="empty-icon">{icon === "wallet" ? <OwnwareMark /> : <ShieldCheckIcon />}</div>
      <h2>{title}</h2>
      <p>{children}</p>
      {cta}
    </div>
  );
}
export function LoadState({
  loading,
  error,
  onRetry,
  children,
}: {
  loading: boolean;
  error?: unknown;
  onRetry: () => unknown;
  children: ReactNode;
}) {
  if (loading)
    return (
      <div className="card-grid" aria-label="Loading software" aria-busy="true">
        {[1, 2, 3].map(id => (
          <div key={id} className="card border border-base-300 bg-base-100 p-6 gap-5">
            <div className="skeleton h-32 w-full rounded-xl" />
            <div className="skeleton h-5 w-2/3" />
            <div className="skeleton h-4 w-full" />
          </div>
        ))}
      </div>
    );
  if (error)
    return (
      <EmptyState
        title="Unable to load data"
        action={
          <button className="btn btn-outline" type="button" onClick={() => void onRetry()}>
            Try again
          </button>
        }
      >
        Check that the selected network is available, then try again. Your wallet and licenses are unaffected.
      </EmptyState>
    );
  return <>{children}</>;
}
export function Modal({
  open,
  onClose,
  title,
  children,
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    if (open && !ref.current?.open) ref.current?.showModal();
    if (!open && ref.current?.open) ref.current?.close();
  }, [open]);
  return (
    <dialog
      ref={ref}
      className="modal own-modal"
      aria-labelledby={id}
      onCancel={event => {
        event.preventDefault();
        onClose();
      }}
      onClose={onClose}
      onClick={event => {
        if (event.target === event.currentTarget) onClose();
      }}
    >
      <div className="modal-box">
        <div className="dialog-heading">
          <h2 id={id}>{title}</h2>
          <button className="btn btn-ghost btn-circle btn-sm" type="button" aria-label="Close dialog" onClick={onClose}>
            <XMarkIcon className="size-5" />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Success({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="success-panel" role="status">
      <div className="success-icon">
        <CheckIcon />
      </div>
      <h2>{title}</h2>
      {children}
    </div>
  );
}
export function LearnStrip() {
  return (
    <section className="learn-strip">
      <div>
        <h2>Manage your licenses</h2>
        <p>View owned and borrowed licenses, verify usage rights, and manage transfers, lending and resale.</p>
      </div>
      <Link href="/licenses" className="btn btn-outline">
        View my licenses
        <ArrowRightIcon className="size-4" />
      </Link>
    </section>
  );
}
