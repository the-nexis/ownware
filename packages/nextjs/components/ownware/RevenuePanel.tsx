"use client";

import { ActionButton } from "./ui";
import { formatEther } from "viem";
import { useAccount } from "wagmi";
import { useScaffoldReadContract, useScaffoldWriteContract } from "~~/hooks/scaffold-eth";

export function RevenuePanel({ salesOnly = false }: { salesOnly?: boolean }) {
  const { address } = useAccount();
  const { data: primary, refetch: refreshPrimary } = useScaffoldReadContract({
    contractName: "SoftwareLicense",
    functionName: "proceeds",
    args: [address],
  });
  const { data: secondary, refetch: refreshSecondary } = useScaffoldReadContract({
    contractName: "LicenseMarket",
    functionName: "proceeds",
    args: [address],
  });
  const { writeContractAsync: withdrawPrimary, isMining: firstPending } = useScaffoldWriteContract({
    contractName: "SoftwareLicense",
  });
  const { writeContractAsync: withdrawSecondary, isMining: secondPending } = useScaffoldWriteContract({
    contractName: "LicenseMarket",
  });
  if (!address || (salesOnly && !secondary)) return null;
  return (
    <section className="surface">
      <h2 className="text-xl mb-2">{salesOnly ? "Available sale proceeds" : "Available revenue"}</h2>
      <p className="small-note mb-6">Withdraw the available balance to your connected wallet.</p>
      <div className={salesOnly ? "" : "revenue-grid"}>
        {!salesOnly && (
          <div className="revenue-box">
            <span>Primary sales</span>
            <strong>{primary === undefined ? "—" : formatEther(primary)} ETH</strong>
            <ActionButton
              className="btn-outline btn-sm"
              disabled={!primary}
              pending={firstPending}
              onAction={async () => {
                await withdrawPrimary({ functionName: "withdraw", args: [address] });
                await refreshPrimary();
              }}
            >
              Withdraw
            </ActionButton>
          </div>
        )}
        <div className="revenue-box">
          <span>Resales & royalties</span>
          <strong>{secondary === undefined ? "—" : formatEther(secondary)} ETH</strong>
          <ActionButton
            className="btn-outline btn-sm"
            disabled={!secondary}
            pending={secondPending}
            onAction={async () => {
              await withdrawSecondary({ functionName: "withdraw", args: [address] });
              await refreshSecondary();
            }}
          >
            Withdraw
          </ActionButton>
        </div>
      </div>
    </section>
  );
}
