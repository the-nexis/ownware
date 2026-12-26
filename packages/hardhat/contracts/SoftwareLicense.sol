// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { ERC721 } from "@openzeppelin/contracts/token/ERC721/ERC721.sol";
import { ERC721Royalty } from "@openzeppelin/contracts/token/ERC721/extensions/ERC721Royalty.sol";
import { ProductRegistry } from "./ProductRegistry.sol";
import { Revenue } from "./Revenue.sol";
import { IERC4907 } from "./interfaces/IERC4907.sol";

/// @notice Perpetual transferable licenses. No admin, pause, burn, upgrade or revocation mechanism.
contract SoftwareLicense is ERC721Royalty, IERC4907, Revenue {
    struct UserInfo {
        address user;
        uint64 expires;
    }
    ProductRegistry public immutable registry;
    uint256 public totalIssued;
    mapping(uint256 => uint256) public licenseProduct;
    // Changes on every transfer (including self-transfers) and delegation update.
    mapping(uint256 => uint256) public licenseVersion;
    mapping(uint256 => UserInfo) private _users;

    error InvalidRegistry();
    error OnlyPublisher();
    error IncorrectPayment();
    error InvalidExpiry();
    event LicenseIssued(uint256 indexed tokenId, uint256 indexed productId, address indexed recipient);

    constructor(ProductRegistry registry_) ERC721("Ownware Software License", "OWNWARE") {
        if (address(registry_).code.length == 0) revert InvalidRegistry();
        registry = registry_;
    }

    /// @notice Anyone can purchase for themselves or another recipient at the immutable product price.
    function purchase(uint256 productId, address recipient) external payable nonReentrant returns (uint256) {
        ProductRegistry.Product memory product = registry.getProduct(productId);
        if (msg.value != product.price) revert IncorrectPayment();
        proceeds[product.publisher] += msg.value;
        return _issue(productId, recipient, product);
    }

    /// @notice Publisher issuance supports off-chain purchases and gifts; it grants no rights over existing tokens.
    function issue(uint256 productId, address recipient) external nonReentrant returns (uint256) {
        ProductRegistry.Product memory product = registry.getProduct(productId);
        if (msg.sender != product.publisher) revert OnlyPublisher();
        return _issue(productId, recipient, product);
    }

    function _issue(
        uint256 productId,
        address recipient,
        ProductRegistry.Product memory product
    ) private returns (uint256 tokenId) {
        tokenId = ++totalIssued;
        licenseProduct[tokenId] = productId;
        _setTokenRoyalty(tokenId, product.publisher, product.royaltyBps);
        _safeMint(recipient, tokenId);
        emit LicenseIssued(tokenId, productId, recipient);
    }

    function tokenURI(uint256 tokenId) public view override returns (string memory) {
        _requireOwned(tokenId);
        return registry.getProduct(licenseProduct[tokenId]).licenseURI;
    }

    /// @notice Revocable lending: owner/approved operator may replace or clear the user at any time.
    function setUser(uint256 tokenId, address user, uint64 expires) external {
        _checkAuthorized(_requireOwned(tokenId), msg.sender, tokenId);
        if (user != address(0) && expires <= block.timestamp) revert InvalidExpiry();
        if (user == address(0)) expires = 0;
        _users[tokenId] = UserInfo(user, expires);
        ++licenseVersion[tokenId];
        emit UpdateUser(tokenId, user, expires);
    }

    function userOf(uint256 tokenId) public view returns (address) {
        // ERC-4907's reference behavior includes the expiration timestamp itself.
        return _users[tokenId].expires >= block.timestamp ? _users[tokenId].user : address(0);
    }

    function userExpires(uint256 tokenId) external view returns (uint256) {
        return _users[tokenId].expires;
    }

    /// @notice Single-token verification, with exclusive usage during an active delegation.
    function canUse(address account, uint256 productId, uint256 tokenId) external view returns (bool) {
        address owner = _ownerOf(tokenId);
        if (account == address(0) || owner == address(0) || licenseProduct[tokenId] != productId) return false;
        address user = userOf(tokenId);
        return account == (user == address(0) ? owner : user);
    }

    function _update(address to, uint256 tokenId, address auth) internal override returns (address from) {
        from = super._update(to, tokenId, auth);
        ++licenseVersion[tokenId];
        if (from != to && _users[tokenId].user != address(0)) {
            delete _users[tokenId];
            emit UpdateUser(tokenId, address(0), 0);
        }
    }

    function supportsInterface(bytes4 interfaceId) public view override returns (bool) {
        return interfaceId == type(IERC4907).interfaceId || super.supportsInterface(interfaceId);
    }
}
