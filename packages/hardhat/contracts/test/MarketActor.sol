// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { IERC721Receiver } from "@openzeppelin/contracts/token/ERC721/IERC721Receiver.sol";

/// @dev Adversarial test fixture only; not included in deployment scripts.
contract MarketActor is IERC721Receiver {
    bool public rejectNFT;
    address public reentryTarget;
    bytes public reentryData;
    bool public reentrySucceeded;

    function configure(bool reject, address target, bytes calldata data) external {
        rejectNFT = reject;
        reentryTarget = target;
        reentryData = data;
    }

    function execute(address target, bytes calldata data) external payable returns (bytes memory) {
        (bool success, bytes memory result) = target.call{ value: msg.value }(data);
        if (!success)
            assembly {
                revert(add(result, 32), mload(result))
            }
        return result;
    }

    function onERC721Received(address, address, uint256, bytes calldata) external returns (bytes4) {
        require(!rejectNFT, "NFT rejected");
        if (reentryTarget != address(0)) {
            (reentrySucceeded, ) = reentryTarget.call(reentryData);
        }
        return IERC721Receiver.onERC721Received.selector;
    }

    receive() external payable {
        revert("ETH rejected");
    }
}
