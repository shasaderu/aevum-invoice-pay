# Aevum Invoice Pay

Non-custodial **tUSD8** invoicing on the **QDay Aevum testnet** (chain 44005).
Built for [Aevum Builder Challenge #1](https://dorahacks.io/hackathon/qday/detail) (DoraHacks, $1,500 USDT pool).

A merchant creates an invoice denominated in tUSD8. The payer settles it on-chain —
either with a classic `approve` + `pay`, or in **one transaction with an EIP-2612
permit**. Funds move directly payer → merchant; the contract never holds user funds.

- **Live demo:** https://shasaderu.github.io/aevum-invoice-pay/ (after the repo step below)
- **Contract:** `0x813260be9a2d8ce148ba443fbab3bbcb16855ce1`
- **Explorer:** https://explorer-test.qday.info

> **Two one-minute human steps remain** (both need the user's GitHub/Discord login,
> the VM's tokens cannot do them): **(1)** create the empty public repo
> `aevum-invoice-pay` at https://github.com/new, then run
> `bash scripts/push-to-github.sh` — it pushes the code and publishes the demo;
> **(2)** Discord `/faucet` for the deployer address, then run
> `bash scripts/deploy-real.sh` — it deploys the contract and runs the real
> testnet end-to-end test.

## What it does

| Flow | How |
|---|---|
| Create invoice | Merchant sets payer, amount (tUSD8, 6 decimals), due date, memo. `InvoiceCreated` event. |
| Pay (2 tx) | Payer `approve`s the contract, then `payInvoice(id)`. `InvoicePaid` event. |
| Pay in 1 click | Payer signs an EIP-2612 permit (no gas, just a signature); anyone submits `payInvoiceWithPermit(id, deadline, v, r, s)` and the payment settles in that single transaction. |
| Cancel | Merchant cancels an open invoice. Paid/cancelled invoices cannot be paid again. |
| Overdue | `isOverdue(id)` is true when an open invoice passes its due date; late payment is still accepted. |

Security notes: no owner, no upgradeability, no fees, no custody. Checks-effects-interactions
plus a reentrancy guard on settlement. Input validation: zero amount, past due date and
self-invoices all revert. The permit path only authorises the exact invoice amount.

## Network (verified live)

| Item | Value |
|---|---|
| Network | QDay Aevum Testnet |
| Chain ID | `44005` (`0xabe5`) |
| RPC | `https://rpc-test.qday.info` |
| Explorer | `https://explorer-test.qday.info` |
| Gas token | tQDAY (18 decimals, ~1 gwei) |
| Stablecoin | tUSD8 `0x456569838f1d43009A91ebA4263147Afd7233483` (6 decimals, EIP-2612 permit, EIP-712 domain `name: "tUSD8"`, `version: "2"`) |
| tQDAY faucet contract | `0x33d19Bde2e1798c13808f17BfBa1780b28e4bACC` — `claim(address)` drips 5 tQDAY |
| tUSD8 faucet contract | `0x4551B2a3dE4F43e6613E23edf798Ab4FB0211564` — 1 tUSD8 per claim via the web faucet |

## Deployment status

**Deployed to Aevum testnet ✅** — contract `0x813260be9a2d8ce148ba443fbab3bbcb16855ce1`
([explorer](https://explorer-test.qday.info/address/0x813260be9a2d8ce148ba443fbab3bbcb16855ce1)),
deploy tx `0x1a365140581d084473d9fb58f8c8db8539946d40f8fc3768edff4519ec4b2ef3`.
Live on-chain check (11 Dec 2026): invoice #0 created on real testnet, then cancelled —
status verified Open → Cancelled (cancel tx `0xd0086e9b492b49bb1138b8f045c9df40a27a7e8ee7be16b600e08df081fe2f3d`).
Pay + permit-pay are verified on a fork of Aevum testnet against the real tUSD8 contract
(see [Tests](#tests)); the full real-testnet pay flow is pending a second tUSD8 faucet
claim (Discord faucet is on a 24h cooldown).

### Get test tokens (one human step)

The web faucet (`faucet.qday.info`) requires solving a Turnstile captcha **and** an
anti-sybil check (the address must hold ≥ 0.0001 ETH on Ethereum mainnet), so a fresh
wallet cannot use it directly. The recommended path for challenge participants is the
**Discord faucet**:

1. Join the QDay Discord, react ✅ in `#verify` to get the **Verified** role.
2. In the faucet channel, run `/faucet` with the deployer address:
   `0xFdf6870BFF4bE0C312172335d3E2818ea3EcfD71`
3. You get **1 tQDAY + 5 tUSD8** within seconds.

Then run the one-command deploy (from this repo root):

```bash
bash scripts/deploy-real.sh
```

It claims 5 tQDAY from the on-chain faucet contract, deploys `InvoicePay`, runs the
full end-to-end flow on real testnet (create → pay → permit-pay → cancel), writes
`deployment.json`, updates the demo config, rebuilds the frontend and republishes it
to GitHub Pages.

## Run locally

```bash
# Contracts (Foundry 1.9.0)
cd contracts
forge test            # 11 tests, incl. permit-pay and overdue/late payment

# Fork end-to-end test against the REAL tUSD8 contract (no testnet funds needed)
anvil --fork-url https://rpc-test.qday.info --fork-block-number 5000000 \
  --hardfork shanghai --port 8555
node ../scripts/e2e-fork.cjs   # deploy + fund + create + pay + permit-pay + cancel

# Frontend (Vite + ethers v6)
cd ../app
npm install
npm run build           # -> dist/
npm run preview
```

Notes on the fork test: plain `anvil --fork-url` fails `eth_call` on Aevum with
`Excess blob gas not set` — `--hardfork shanghai` fixes it. On a fork, anvil's default
accounts keep their (usually zero) forked balances; the E2E script funds them with
`anvil_setBalance` and impersonates the tUSD8 faucet contract to fund the payer.

## Tests

- `forge test` — **11/11 pass** (`contracts/test/InvoicePay.t.sol`): create, pay,
  double-pay revert, wrong-payer revert, pay-without-approval revert, single-tx
  permit pay, cancel by merchant / non-merchant revert, create validation
  (zero amount / past due / self-invoice), overdue detection + late payment,
  unknown-invoice revert. The mock token (`test/MockUSD8.sol`) mirrors the real
  tUSD8 EIP-712 domain, and the real token's on-chain `DOMAIN_SEPARATOR`
  (`0x7838e6c4…658022`) was verified to match it exactly.
- `scripts/e2e-fork.cjs` — **all steps pass** against the real tUSD8 contract on a
  fork of Aevum testnet at block 5,000,000: deploy, fund payer, create invoice #0,
  approve + pay 25 tUSD8 (merchant balance 0.7 → 25.7), permit-pay invoice #1
  (10 tUSD8, submitted by a third party), cancel invoice #2.

## Architecture

```
app/            Vite + ethers v6 single-page demo (GitHub Pages)
  src/config.js   chain / token / contract addresses (update after deploy)
  src/main.js     connect, switch network, create / pay / permit-pay / cancel
  src/style.css
contracts/      Foundry project
  src/InvoicePay.sol   the invoice contract (no dependencies, Solidity 0.8.22, Shanghai)
  test/                11 forge tests + MockUSD8 (EIP-2612)
  script/Deploy.s.sol  deployment script for Aevum testnet
scripts/
  e2e-fork.cjs    fork end-to-end test (real tUSD8, anvil impersonation)
  e2e-real.cjs    real-testnet end-to-end test (runs inside deploy-real.sh)
  deploy-real.sh  claim gas -> deploy -> E2E -> update demo -> publish
```

## Submission

See [SUBMIT-CHECKLIST.md](SUBMIT-CHECKLIST.md) for the exact DoraHacks form fields.

## License

MIT
