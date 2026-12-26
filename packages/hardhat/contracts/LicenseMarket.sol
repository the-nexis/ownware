// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { SoftwareLicense } from "./SoftwareLicense.sol";
import { Revenue } from "./Revenue.sol";

/// @notice Optional, non-escrow ETH marketplace. Settlement atomically transfers the NFT and credits revenue.
contract LicenseMarket is Revenue {
    struct Listing {
        address seller;
        uint256 price;
        uint64 expires;
        uint256 licenseVersion;
        uint256 id;
    }
    SoftwareLicense public immutable license;
    uint256 public listingCount;
    mapping(uint256 => Listing) public listings;
    error InvalidLicense();
    error InvalidListing();
    error NotSeller();
    error NotApproved();
    error ActiveLoan();
    error StaleListing();
    error IncorrectPayment();
    event Listed(
        uint256 indexed tokenId,
        uint256 indexed listingId,
        address indexed seller,
        uint256 price,
        uint64 expires
    );
    event Cancelled(uint256 indexed tokenId, uint256 indexed listingId);
    event Sold(
        uint256 indexed tokenId,
        uint256 indexed listingId,
        address indexed buyer,
        uint256 price,
        uint256 royalty
    );

    constructor(SoftwareLicense license_) {
        if (address(license_).code.length == 0) revert InvalidLicense();
        license = license_;
    }

    function list(uint256 tokenId, uint256 price, uint64 expires) external {
        if (license.ownerOf(tokenId) != msg.sender) revert NotSeller();
        if (price == 0 || expires <= block.timestamp) revert InvalidListing();
        if (!_approved(tokenId, msg.sender)) revert NotApproved();
        if (license.userOf(tokenId) != address(0)) revert ActiveLoan();
        uint256 id = ++listingCount;
        listings[tokenId] = Listing(msg.sender, price, expires, license.licenseVersion(tokenId), id);
        emit Listed(tokenId, id, msg.sender, price, expires);
    }

    function cancel(uint256 tokenId) external {
        Listing memory listing = listings[tokenId];
        if (listing.seller != msg.sender) revert NotSeller();
        delete listings[tokenId];
        emit Cancelled(tokenId, listing.id);
    }

    /// @param expectedListingId Protects a buyer from a replaced listing at the same price.
    function buy(uint256 tokenId, uint256 expectedListingId) external payable nonReentrant {
        Listing memory listing = listings[tokenId];
        if (
            listing.id == 0 ||
            listing.id != expectedListingId ||
            listing.expires < block.timestamp ||
            listing.seller == msg.sender
        ) revert InvalidListing();
        if (msg.value != listing.price) revert IncorrectPayment();
        if (license.ownerOf(tokenId) != listing.seller || license.licenseVersion(tokenId) != listing.licenseVersion)
            revert StaleListing();
        if (license.userOf(tokenId) != address(0)) revert ActiveLoan();
        if (!_approved(tokenId, listing.seller)) revert NotApproved();
        delete listings[tokenId];
        (address receiver, uint256 royalty) = license.royaltyInfo(tokenId, msg.value);
        proceeds[receiver] += royalty;
        proceeds[listing.seller] += msg.value - royalty;
        license.safeTransferFrom(listing.seller, msg.sender, tokenId);
        emit Sold(tokenId, listing.id, msg.sender, msg.value, royalty);
    }

    function _approved(uint256 tokenId, address owner) private view returns (bool) {
        return license.getApproved(tokenId) == address(this) || license.isApprovedForAll(owner, address(this));
    }
}
