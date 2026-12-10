// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

import "forge-std/Test.sol";
import "../src/InvoicePay.sol";
import "./MockUSD8.sol";

contract InvoicePayTest is Test {
    InvoicePay public pay;
    MockUSD8 public token;

    address merchant = address(0xA11CE);
    address payer;
    address stranger = address(0xC0FFEE);
    uint256 payerKey = 0xB0B;

    uint256 constant AMOUNT = 25_000_000; // 25 tUSD8 (6 decimals)

    function setUp() public {
        payer = vm.addr(payerKey);
        token = new MockUSD8();
        pay = new InvoicePay(address(token));
        token.mint(payer, 1_000_000_000); // 1,000 tUSD8
    }

    function _create() internal returns (uint256 id) {
        vm.prank(merchant);
        id = pay.createInvoice(payer, AMOUNT, block.timestamp + 7 days, "Design work - Dec 2026");
    }

    function testCreateInvoice() public {
        uint256 id = _create();
        assertEq(id, 0);
        assertEq(pay.invoiceCount(), 1);
        InvoicePay.Invoice memory inv = pay.getInvoice(0);
        assertEq(inv.merchant, merchant);
        assertEq(inv.payer, payer);
        assertEq(inv.amount, AMOUNT);
        assertEq(uint256(inv.status), uint256(InvoicePay.Status.Open));
        assertEq(inv.paidAt, 0);
        assertEq(inv.memo, "Design work - Dec 2026");
    }

    function testPayInvoice() public {
        uint256 id = _create();
        vm.prank(payer);
        token.approve(address(pay), AMOUNT);
        vm.prank(payer);
        pay.payInvoice(id);

        InvoicePay.Invoice memory inv = pay.getInvoice(id);
        assertEq(uint256(inv.status), uint256(InvoicePay.Status.Paid));
        assertEq(inv.paidAt, block.timestamp);
        assertEq(token.balanceOf(merchant), AMOUNT);
        assertEq(token.balanceOf(payer), 1_000_000_000 - AMOUNT);
    }

    function testPayTwiceReverts() public {
        uint256 id = _create();
        vm.prank(payer);
        token.approve(address(pay), AMOUNT * 2);
        vm.prank(payer);
        pay.payInvoice(id);
        vm.prank(payer);
        vm.expectRevert(InvoicePay.InvoiceNotOpen.selector);
        pay.payInvoice(id);
    }

    function testPayByNonPayerReverts() public {
        uint256 id = _create();
        vm.prank(stranger);
        vm.expectRevert(InvoicePay.NotPayer.selector);
        pay.payInvoice(id);
    }

    function testPayWithoutApprovalReverts() public {
        uint256 id = _create();
        vm.prank(payer);
        vm.expectRevert("allowance");
        pay.payInvoice(id);
    }

    function testPayWithPermitSingleTx() public {
        uint256 id = _create();
        uint256 deadline = block.timestamp + 1 hours;
        uint256 nonce = token.nonces(payer);
        bytes32 structHash = keccak256(
            abi.encode(
                keccak256("Permit(address owner,address spender,uint256 value,uint256 nonce,uint256 deadline)"),
                payer,
                address(pay),
                AMOUNT,
                nonce,
                deadline
            )
        );
        bytes32 digest = keccak256(abi.encodePacked("\x19\x01", token.DOMAIN_SEPARATOR(), structHash));
        (uint8 v, bytes32 r, bytes32 s) = vm.sign(payerKey, digest);

        // No prior approve at all — the permit inside the pay call authorises it.
        assertEq(token.allowance(payer, address(pay)), 0);
        vm.prank(stranger); // anyone may submit; the payer's signature does the work
        pay.payInvoiceWithPermit(id, deadline, v, r, s);

        InvoicePay.Invoice memory inv = pay.getInvoice(id);
        assertEq(uint256(inv.status), uint256(InvoicePay.Status.Paid));
        assertEq(token.balanceOf(merchant), AMOUNT);
    }

    function testCancelByMerchant() public {
        uint256 id = _create();
        vm.prank(merchant);
        pay.cancelInvoice(id);
        assertEq(uint256(pay.getInvoice(id).status), uint256(InvoicePay.Status.Cancelled));
        vm.prank(payer);
        token.approve(address(pay), AMOUNT);
        vm.prank(payer);
        vm.expectRevert(InvoicePay.InvoiceNotOpen.selector);
        pay.payInvoice(id);
    }

    function testCancelByNonMerchantReverts() public {
        uint256 id = _create();
        vm.prank(stranger);
        vm.expectRevert(InvoicePay.NotMerchant.selector);
        pay.cancelInvoice(id);
    }

    function testCreateValidation() public {
        vm.prank(merchant);
        vm.expectRevert(InvoicePay.ZeroAmount.selector);
        pay.createInvoice(payer, 0, block.timestamp + 1 days, "");
        vm.prank(merchant);
        vm.expectRevert(InvoicePay.DueDateInPast.selector);
        pay.createInvoice(payer, AMOUNT, block.timestamp, "");
        vm.prank(merchant);
        vm.expectRevert(InvoicePay.SelfInvoice.selector);
        pay.createInvoice(merchant, AMOUNT, block.timestamp + 1 days, "");
    }

    function testOverdueAndLatePayment() public {
        uint256 id = _create();
        assertFalse(pay.isOverdue(id));
        vm.warp(block.timestamp + 8 days);
        assertTrue(pay.isOverdue(id));
        // Late payment is still accepted.
        vm.prank(payer);
        token.approve(address(pay), AMOUNT);
        vm.prank(payer);
        pay.payInvoice(id);
        assertEq(uint256(pay.getInvoice(id).status), uint256(InvoicePay.Status.Paid));
    }

    function testGetUnknownInvoiceReverts() public {
        vm.expectRevert(InvoicePay.InvoiceNotFound.selector);
        pay.getInvoice(99);
    }
}
