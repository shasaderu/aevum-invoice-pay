// SPDX-License-Identifier: MIT
pragma solidity ^0.8.22;

/// @title Aevum Invoice Pay — non-custodial tUSD8 invoicing on QDay Aevum testnet
/// @notice A merchant creates an invoice denominated in tUSD8 (6 decimals).
///         The payer settles it with a plain ERC-20 `transferFrom` after an
///         `approve`, or in a single transaction via EIP-2612 `permit`.
///         Funds move directly payer -> merchant; this contract never holds
///         user funds. Built for Aevum Builder Challenge #1 (DoraHacks).
/// @dev Chain: QDay Aevum testnet, chain id 44005.
///      tUSD8: 0x456569838f1d43009A91ebA4263147Afd7233483 (6 decimals,
///      EIP-2612 permit, EIP-3009). Gas token: tQDAY.

interface IERC20 {
    function transferFrom(address from, address to, uint256 amount) external returns (bool);
    function allowance(address owner, address spender) external view returns (uint256);
    function balanceOf(address account) external view returns (uint256);
}

interface IERC20Permit {
    function permit(
        address owner,
        address spender,
        uint256 value,
        uint256 deadline,
        uint8 v,
        bytes32 r,
        bytes32 s
    ) external;
    function nonces(address owner) external view returns (uint256);
    function DOMAIN_SEPARATOR() external view returns (bytes32);
}

contract InvoicePay {
    // ------------------------------------------------------------------------
    // Types & storage
    // ------------------------------------------------------------------------

    enum Status {
        Open,
        Paid,
        Cancelled
    }

    struct Invoice {
        address merchant;
        address payer;
        uint256 amount; // tUSD8 base units (6 decimals)
        uint256 dueAt; // unix timestamp
        uint256 paidAt; // 0 until paid
        Status status;
        string memo;
    }

    IERC20 public immutable token;
    uint256 public invoiceCount;

    mapping(uint256 => Invoice) private _invoices;

    // Simple reentrancy guard (no OZ dependency).
    uint256 private _locked;

    // ------------------------------------------------------------------------
    // Events
    // ------------------------------------------------------------------------

    event InvoiceCreated(
        uint256 indexed id, address indexed merchant, address indexed payer, uint256 amount, uint256 dueAt
    );
    event InvoicePaid(uint256 indexed id, address indexed payer, address indexed merchant, uint256 amount, uint256 paidAt);
    event InvoiceCancelled(uint256 indexed id, address indexed merchant);

    // ------------------------------------------------------------------------
    // Errors
    // ------------------------------------------------------------------------

    error ZeroAmount();
    error DueDateInPast();
    error SelfInvoice();
    error InvoiceNotFound();
    error InvoiceNotOpen();
    error NotMerchant();
    error NotPayer();
    error TransferFailed();

    // ------------------------------------------------------------------------
    // Constructor
    // ------------------------------------------------------------------------

    constructor(address token_) {
        token = IERC20(token_);
    }

    // ------------------------------------------------------------------------
    // Mutating functions
    // ------------------------------------------------------------------------

    /// @notice Create an invoice for `payer` for `amount` tUSD8, due at `dueAt`.
    /// @return id The new invoice id.
    function createInvoice(address payer, uint256 amount, uint256 dueAt, string calldata memo)
        external
        returns (uint256 id)
    {
        if (amount == 0) revert ZeroAmount();
        if (dueAt <= block.timestamp) revert DueDateInPast();
        if (payer == msg.sender) revert SelfInvoice();

        id = invoiceCount;
        unchecked {
            invoiceCount = id + 1;
        }

        _invoices[id] = Invoice({
            merchant: msg.sender,
            payer: payer,
            amount: amount,
            dueAt: dueAt,
            paidAt: 0,
            status: Status.Open,
            memo: memo
        });

        emit InvoiceCreated(id, msg.sender, payer, amount, dueAt);
    }

    /// @notice Pay invoice `id` in full. The payer must have approved this
    ///         contract for at least `amount` tUSD8 first. Anyone may call it
    ///         as long as the transfer pulls from the invoice's payer.
    function payInvoice(uint256 id) external {
        _pay(id, msg.sender);
    }

    /// @notice Pay invoice `id` in a single transaction: the payer's EIP-2612
    ///         permit is submitted with the payment, so no separate `approve`
    ///         transaction is needed. The permit must authorise exactly
    ///         `amount` (or more) for this contract, expiring at `deadline`.
    function payInvoiceWithPermit(uint256 id, uint256 deadline, uint8 v, bytes32 r, bytes32 s) external {
        Invoice storage inv = _openInvoice(id);
        IERC20Permit(address(token)).permit(inv.payer, address(this), inv.amount, deadline, v, r, s);
        _settle(id, inv);
    }

    /// @notice Cancel an open invoice. Only the merchant, only while Open.
    function cancelInvoice(uint256 id) external {
        Invoice storage inv = _openInvoice(id);
        if (inv.merchant != msg.sender) revert NotMerchant();
        inv.status = Status.Cancelled;
        emit InvoiceCancelled(id, msg.sender);
    }

    // ------------------------------------------------------------------------
    // Views
    // ------------------------------------------------------------------------

    function getInvoice(uint256 id) external view returns (Invoice memory) {
        if (id >= invoiceCount) revert InvoiceNotFound();
        return _invoices[id];
    }

    /// @notice True when the invoice is Open and its due date has passed.
    function isOverdue(uint256 id) external view returns (bool) {
        if (id >= invoiceCount) revert InvoiceNotFound();
        Invoice storage inv = _invoices[id];
        return inv.status == Status.Open && block.timestamp > inv.dueAt;
    }

    // ------------------------------------------------------------------------
    // Internal
    // ------------------------------------------------------------------------

    function _openInvoice(uint256 id) internal view returns (Invoice storage inv) {
        if (id >= invoiceCount) revert InvoiceNotFound();
        inv = _invoices[id];
        if (inv.status != Status.Open) revert InvoiceNotOpen();
    }

    function _pay(uint256 id, address caller) internal {
        Invoice storage inv = _openInvoice(id);
        if (inv.payer != caller) revert NotPayer();
        _settle(id, inv);
    }

    function _settle(uint256 id, Invoice storage inv) internal {
        // Reentrancy guard: the token is a known stablecoin, but stay safe.
        if (_locked == 1) revert TransferFailed();
        _locked = 1;

        inv.status = Status.Paid;
        inv.paidAt = block.timestamp;

        bool ok = token.transferFrom(inv.payer, inv.merchant, inv.amount);
        if (!ok) revert TransferFailed();

        _locked = 0;
        emit InvoicePaid(id, inv.payer, inv.merchant, inv.amount, inv.paidAt);
    }
}
