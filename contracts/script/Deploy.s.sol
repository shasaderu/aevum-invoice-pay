// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import "forge-std/Script.sol";
import "../src/InvoicePay.sol";

/// @notice Deploy InvoicePay to QDay Aevum testnet (chain 44005).
/// @dev Usage:
///   forge script script/Deploy.s.sol --rpc-url https://rpc-test.qday.info \
///     --private-key $PRIVATE_KEY --broadcast
contract Deploy is Script {
    address constant TUSD8 = 0x456569838f1d43009A91ebA4263147Afd7233483;

    function run() external {
        vm.startBroadcast();
        InvoicePay pay = new InvoicePay(TUSD8);
        vm.stopBroadcast();
        console2.log("InvoicePay deployed at:", address(pay));
        console2.log("tUSD8:", TUSD8);
        console2.log("chainId:", block.chainid);
    }
}
