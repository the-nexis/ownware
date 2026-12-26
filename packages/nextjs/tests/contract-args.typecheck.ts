import { type Address, type Hex, parseAbi } from "viem";
import type { ScaffoldFunctionArgs } from "~~/utils/scaffold-eth/contract";

export const transferTestAbi = parseAbi([
  "function safeTransferFrom(address from, address to, uint256 tokenId)",
  "function safeTransferFrom(address from, address to, uint256 tokenId, bytes data)",
  "function approve(address spender, uint256 tokenId)",
]);

type Assert<T extends true> = T;
type TransferArgs = ScaffoldFunctionArgs<typeof transferTestAbi, "safeTransferFrom">;

// Compile-time regression checks, run by next:check-types and the production build.
export type ThreeArgumentTransfer = Assert<readonly [Address, Address, bigint] extends TransferArgs ? true : false>;
export type FourArgumentTransfer = Assert<readonly [Address, Address, bigint, Hex] extends TransferArgs ? true : false>;
export type OptionalHookInput = Assert<readonly [Address, undefined, bigint] extends TransferArgs ? true : false>;
export type RejectMissingToken = Assert<readonly [Address, Address] extends TransferArgs ? false : true>;
export type RejectInvalidToken = Assert<readonly [Address, Address, string] extends TransferArgs ? false : true>;
export type RejectInvalidData = Assert<readonly [Address, Address, bigint, number] extends TransferArgs ? false : true>;
export type SingleSignature = Assert<
  readonly [Address, bigint] extends ScaffoldFunctionArgs<typeof transferTestAbi, "approve"> ? true : false
>;
