# Aevum Builder Challenge #1 — Submission Checklist

Event: https://dorahacks.io/hackathon/qday/detail
Submissions close: **Fri 11 Dec 2026, 15:00 WIB** (16:00 HKT / 08:00 UTC).
Registered as: solo, GitHub `shasaderu` (registered 16 Nov 2026).

> Status at writing: contract built + tested, demo built and verified serving
> locally, **repo creation + real testnet deployment pending two one-minute human
> steps** (the VM's GitHub token cannot create repos, and the deployer wallet
> needs testnet tQDAY from the Discord faucet):
> 1. Create the EMPTY public repo `aevum-invoice-pay` at https://github.com/new,
>    then run `bash scripts/push-to-github.sh` (pushes code, publishes demo,
>    enables Pages).
> 2. Discord `/faucet` for `0xFdf6870BFF4bE0C312172335d3E2818ea3EcfD71`,
>    then run `bash scripts/deploy-real.sh` (deploys contract + real E2E).
> After both, fill the fields below from `deployment.json`. Do NOT submit before
> the contract address and demo are live with the real deployment.

## Fields to paste into the DoraHacks submission form

| Form field | Value |
|---|---|
| Project name | **Aevum Invoice Pay** |
| Tagline / one-liner | Non-custodial tUSD8 invoicing on QDay Aevum testnet — create an invoice, pay it in stablecoin, or settle in one click with an EIP-2612 permit. |
| Description | A merchant creates an invoice denominated in tUSD8 (amount, payer, due date, memo). The payer settles it on-chain with approve + pay, or in a single transaction via EIP-2612 permit — no separate approval needed. Funds move directly payer → merchant; the contract never holds user funds, charges no fees, and has no owner. Includes overdue detection (late payment still accepted) and merchant cancel. Built with Solidity (Foundry, 11 tests) and a Vite + ethers v6 demo. Tested end-to-end against the real tUSD8 contract on a fork of Aevum testnet, then on real testnet after deployment. |
| GitHub repo (public) | https://github.com/shasaderu/aevum-invoice-pay |
| Live demo | https://shasaderu.github.io/aevum-invoice-pay/ |
| Contract address (Aevum testnet, chain 44005) | From `deployment.json` → `contract` (after `deploy-real.sh`) |
| Contract explorer link | https://explorer-test.qday.info/address/<contract> |
| Deploy tx hash | From `deployment.json` → `deployTx` |
| tUSD8 used | `0x456569838f1d43009A91ebA4263147Afd7233483` (6 decimals) |
| Demo flow for judges | 1. Open the demo, connect a wallet, switch to QDay Aevum testnet (chain 44005). 2. Get test tokens at https://faucet.qday.info. 3. Create an invoice (you are the merchant). 4. As the payer: "Pay (approve + pay)" or "Pay in 1 click (permit)" — the permit path settles in a single transaction. 5. Check the invoice status and the tx on explorer-test.qday.info. |
| Video | **Not required at submission.** Only the top 5 finalists are invited to a 3–5 min live video-call demo (Demo Day 15 Dec). |
| Team | Solo — Wahyu Nur Prasetyo (GitHub `shasaderu`) |

## Pre-submit verification (run through before submitting)

- [ ] `deployment.json` exists with contract address + deploy tx + E2E tx hashes.
- [ ] Contract has code on the explorer link above (verified via RPC `eth_getCode`).
- [ ] Demo loads at the Pages URL, connects a wallet, and shows the deployed contract address (no "deployment pending" banner).
- [ ] One real-testnet invoice was created AND paid (tx hashes in `deployment.json`).
- [ ] README lists the real contract address (no "TBD").
- [ ] Repo is PUBLIC on github.com/shasaderu/aevum-invoice-pay.
