import { parseAbi, parseAbiItem } from "viem";

// Read interfaces are network-independent, including before Sepolia has a deployment.
// Transactions still use Scaffold-ETH's generated deployment ABIs.
export const registryReadAbi = parseAbi([
  "function productCount() view returns (uint256)",
  "function getProduct(uint256 productId) view returns ((address publisher, string name, string termsURI, bytes32 termsHash, string licenseURI, uint256 price, uint96 royaltyBps))",
]);
export const licenseReadAbi = parseAbi([
  "function ownerOf(uint256 tokenId) view returns (address)",
  "function userOf(uint256 tokenId) view returns (address)",
  "function userExpires(uint256 tokenId) view returns (uint256)",
  "function licenseProduct(uint256 tokenId) view returns (uint256)",
  "function licenseVersion(uint256 tokenId) view returns (uint256)",
  "function getApproved(uint256 tokenId) view returns (address)",
  "function isApprovedForAll(address owner, address operator) view returns (bool)",
]);
export const marketReadAbi = parseAbi([
  "function listings(uint256 tokenId) view returns (address seller, uint256 price, uint64 expires, uint256 licenseVersion, uint256 id)",
]);
export const issuedEvent = parseAbiItem(
  "event LicenseIssued(uint256 indexed tokenId, uint256 indexed productId, address indexed recipient)",
);
export const registeredEvent = parseAbiItem(
  "event ProductRegistered(uint256 indexed productId, address indexed publisher, bytes32 indexed key)",
);
