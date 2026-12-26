// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

/// @notice Append-only product versions. New terms require a new publisher-scoped key.
contract ProductRegistry {
    struct Product {
        address publisher;
        string name;
        string termsURI;
        bytes32 termsHash;
        string licenseURI;
        uint256 price;
        uint96 royaltyBps;
    }

    uint256 public productCount;
    mapping(uint256 => Product) private _products;
    mapping(address => mapping(bytes32 => uint256)) public productIds;

    error InvalidProduct();
    error DuplicateProduct();
    error UnknownProduct();
    event ProductRegistered(uint256 indexed productId, address indexed publisher, bytes32 indexed key);

    function registerProduct(
        bytes32 key,
        string calldata name,
        string calldata termsURI,
        bytes32 termsHash,
        string calldata licenseURI,
        uint256 price,
        uint96 royaltyBps
    ) external returns (uint256 productId) {
        if (
            key == bytes32(0) ||
            bytes(name).length == 0 ||
            bytes(termsURI).length == 0 ||
            termsHash == bytes32(0) ||
            bytes(licenseURI).length == 0 ||
            royaltyBps > 10_000
        ) revert InvalidProduct();
        if (productIds[msg.sender][key] != 0) revert DuplicateProduct();
        productId = ++productCount;
        productIds[msg.sender][key] = productId;
        _products[productId] = Product(msg.sender, name, termsURI, termsHash, licenseURI, price, royaltyBps);
        emit ProductRegistered(productId, msg.sender, key);
    }

    function getProduct(uint256 productId) external view returns (Product memory) {
        if (_products[productId].publisher == address(0)) revert UnknownProduct();
        return _products[productId];
    }
}
