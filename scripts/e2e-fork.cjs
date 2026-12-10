// End-to-end test of InvoicePay against a local anvil fork of Aevum testnet.
// Uses the REAL tUSD8 contract (0x4565...3483) from the fork.
// Steps: deploy -> fund payer from the tUSD8 faucet contract (impersonated)
//        -> create invoice -> approve+pay -> permit-pay -> cancel -> verify.
const { ethers } = require('/home/hatch/workspace/nonce-tools/node_modules/ethers');
const fs = require('fs');

const RPC = 'http://127.0.0.1:8555';
const TUSD8 = '0x456569838f1d43009A91ebA4263147Afd7233483';
const TUSD8_FAUCET = '0x4551B2a3dE4F43e6613E23edf798Ab4FB0211564';

const K0 = '0xac0974bec39a17e36ba4a6b4d238ff944bacb478cbed5efcae784d7bf4f3ff80'; // deployer
const K1 = '0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d'; // payer
const K2 = '0x5de4111afa1a4b94908f83103eb1f1706367c2e68ca870fc3fb9a804cdab365a'; // merchant

const ERC20_ABI = [
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address,address) view returns (uint256)',
  'function approve(address,uint256) returns (bool)',
  'function transfer(address,uint256) returns (bool)',
  'function transferFrom(address,address,uint256) returns (bool)',
  'function decimals() view returns (uint8)',
  'function name() view returns (string)',
  'function nonces(address) view returns (uint256)',
  'function DOMAIN_SEPARATOR() view returns (bytes32)',
  'function permit(address,address,uint256,uint256,uint8,bytes32,bytes32)',
];

async function main() {
  const provider = new ethers.JsonRpcProvider(RPC);
  const deployer = new ethers.Wallet(K0, provider);
  const payer = new ethers.Wallet(K1, provider);
  const merchant = new ethers.Wallet(K2, provider);
  const log = (...a) => console.log(...a);

  // Explicit nonce tracking: on an anvil fork, eth_getTransactionCount('pending')
  // can lag behind just-mined txs, so track nonces locally per sender.
  const nonceMap = new Map();
  async function nextNonce(signer) {
    const addr = signer.address;
    if (!nonceMap.has(addr)) nonceMap.set(addr, await provider.getTransactionCount(addr, 'latest'));
    const n = nonceMap.get(addr);
    nonceMap.set(addr, n + 1);
    return n;
  }

  // On a fork, anvil's default accounts keep their forked (usually zero)
  // balances, so fund them with testnet gas first.
  for (const w of [deployer, payer, merchant]) {
    await provider.send('anvil_setBalance', [w.address, '0x56BC75E2D63100000']); // 100 tQDAY
  }

  log('chain:', await provider.getNetwork().then(n => n.chainId));
  const tusd8 = new ethers.Contract(TUSD8, ERC20_ABI, provider);
  log('tUSD8:', await tusd8.name(), 'decimals:', await tusd8.decimals());
  log('tUSD8 faucet contract balance:', ethers.formatUnits(await tusd8.balanceOf(TUSD8_FAUCET), 6));

  // Deploy InvoicePay
  const artifact = JSON.parse(fs.readFileSync('/home/hatch/workspace/aevum/contracts/out/InvoicePay.sol/InvoicePay.json', 'utf8'));
  const factory = new ethers.ContractFactory(artifact.abi, artifact.bytecode, deployer);
  const pay = await factory.deploy(TUSD8, { nonce: await nextNonce(deployer) });
  await pay.waitForDeployment();
  const payAddr = await pay.getAddress();
  log('InvoicePay deployed at:', payAddr, 'tx:', pay.deploymentTransaction().hash);
  log('token() on contract:', await pay.token());

  // Fund payer: impersonate the tUSD8 faucet contract on the fork
  await provider.send('anvil_impersonateAccount', [TUSD8_FAUCET]);
  await provider.send('anvil_setBalance', [TUSD8_FAUCET, '0x56BC75E2D63100000']); // 100 ETH gas
  const faucetSigner = await provider.getSigner(TUSD8_FAUCET);
  const tusd8AsFaucet = tusd8.connect(faucetSigner);
  const fundTx = await tusd8AsFaucet.transfer(payer.address, 100_000_000n); // 100 tUSD8
  await fundTx.wait();
  await provider.send('anvil_stopImpersonatingAccount', [TUSD8_FAUCET]);
  log('payer funded, balance:', ethers.formatUnits(await tusd8.balanceOf(payer.address), 6), 'tUSD8');

  // --- Invoice #0: approve + pay ---
  const due = Math.floor(Date.now() / 1000) + 7 * 86400;
  const tx1 = await pay.connect(merchant).createInvoice(payer.address, 25_000_000n, due, 'Design work - Dec 2026', { nonce: await nextNonce(merchant) });
  const r1 = await tx1.wait();
  log('invoice #0 created, tx:', r1.hash);
  let inv = await pay.getInvoice(0);
  log('invoice #0:', JSON.stringify({ merchant: inv[0], payer: inv[1], amount: inv[2].toString(), dueAt: inv[3].toString(), status: inv[5].toString() }));
  const appr = await tusd8.connect(payer).approve(payAddr, 25_000_000n, { nonce: await nextNonce(payer) });
  await appr.wait();
  const payTx = await pay.connect(payer).payInvoice(0, { nonce: await nextNonce(payer) });
  const rPay = await payTx.wait();
  log('invoice #0 paid, tx:', rPay.hash);
  inv = await pay.getInvoice(0);
  log('after pay: status =', inv[5].toString(), '(1=Paid), paidAt =', inv[4].toString());
  log('merchant tUSD8:', ethers.formatUnits(await tusd8.balanceOf(merchant.address), 6));
  log('payer tUSD8:', ethers.formatUnits(await tusd8.balanceOf(payer.address), 6));

  // --- Invoice #1: permit pay (single tx, no prior approve) ---
  const tx2 = await pay.connect(merchant).createInvoice(payer.address, 10_000_000n, due, 'Permit demo - 10 tUSD8', { nonce: await nextNonce(merchant) });
  await tx2.wait();
  const deadline = Math.floor(Date.now() / 1000) + 3600;
  const nonce = await tusd8.nonces(payer.address);
  const domain = { name: 'tUSD8', version: '2', chainId: 44005, verifyingContract: TUSD8 };
  const types = { Permit: [
    { name: 'owner', type: 'address' }, { name: 'spender', type: 'address' },
    { name: 'value', type: 'uint256' }, { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' } ] };
  const sig = await payer.signTypedData(domain, types, { owner: payer.address, spender: payAddr, value: 10_000_000n, nonce, deadline });
  const { v, r, s } = ethers.Signature.from(sig);
  const permitTx = await pay.connect(deployer).payInvoiceWithPermit(1, deadline, v, r, s, { nonce: await nextNonce(deployer) });
  const rPermit = await permitTx.wait();
  log('invoice #1 permit-paid (submitted by third party), tx:', rPermit.hash);
  inv = await pay.getInvoice(1);
  log('after permit pay: status =', inv[5].toString(), '(1=Paid)');
  log('merchant tUSD8 now:', ethers.formatUnits(await tusd8.balanceOf(merchant.address), 6));

  // --- Invoice #2: cancel ---
  const tx3 = await pay.connect(merchant).createInvoice(payer.address, 5_000_000n, due, 'Cancelled demo', { nonce: await nextNonce(merchant) });
  await tx3.wait();
  const cancelTx = await pay.connect(merchant).cancelInvoice(2, { nonce: await nextNonce(merchant) });
  await cancelTx.wait();
  inv = await pay.getInvoice(2);
  log('invoice #2 after cancel: status =', inv[5].toString(), '(2=Cancelled)');
  log('invoiceCount:', (await pay.invoiceCount()).toString());
  log('E2E FORK: ALL STEPS PASSED');
}

main().catch((e) => { console.error('E2E FAILED:', e); process.exit(1); });
