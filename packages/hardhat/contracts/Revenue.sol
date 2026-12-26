// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import { ReentrancyGuard } from "@openzeppelin/contracts/utils/ReentrancyGuard.sol";

/// @dev Pull payments prevent a receiver that rejects ETH from blocking sales.
/// No administrator can move another account's revenue.
abstract contract Revenue is ReentrancyGuard {
    mapping(address => uint256) public proceeds;
    error InvalidWithdrawal();
    error PaymentFailed();
    event Withdrawn(address indexed account, address indexed recipient, uint256 amount);

    function withdraw(address payable recipient) external nonReentrant {
        uint256 amount = proceeds[msg.sender];
        if (amount == 0 || recipient == address(0)) revert InvalidWithdrawal();
        proceeds[msg.sender] = 0;
        (bool success, ) = recipient.call{ value: amount }("");
        if (!success) revert PaymentFailed();
        emit Withdrawn(msg.sender, recipient, amount);
    }
}
