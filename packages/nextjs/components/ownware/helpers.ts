import { BaseError } from "viem";
import { notification } from "~~/utils/scaffold-eth";

export function positiveId(value: string) {
  return /^[1-9]\d{0,77}$/.test(value) ? BigInt(value) : undefined;
}

export async function action(run: () => Promise<unknown>) {
  try {
    await run();
  } catch (error) {
    notification.error(
      error instanceof BaseError ? error.shortMessage : error instanceof Error ? error.message : "Transaction failed",
    );
  }
}
