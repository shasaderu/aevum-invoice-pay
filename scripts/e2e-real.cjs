// Real-testnet end-to-end test. Run by scripts/deploy-real.sh after deployment.
// Needs: deployer funded with tQDAY (gas) + tUSD8 (Discord /faucet gives 1 + 5).
// Flow: deployer (merchant) creates invoices for a fresh payer wallet, funds it
// with tUSD8, payer pays (approve+pay), payer permit-pays, merchant cancels.
// Results are merged into ../deployment.json.
const { ethers } = require('/home/hatch/workspace/nonce-tools/node_modules/ethers');
const fs = require('fs');
const path = require('path');

const ROOT = path.join(__dirname, '..');
const RPC = 'https://rpc-test.qday.info';
const TUSD8 = '0x456569838f1d43009A91ebA4263147Afd7233483';

async function main() {
  const provider = new ethers.JsonRpcProvider(RPC);
  const dep = JSON.parse(fs.readFileSync(path.join(ROOT, 'deployer.json'), 'utf8'));
  const deployer = new ethers.Wallet(dep.data[0].private_key, provider);
  const deployment = JSON.parse(fs.readFileSync(path.join(ROOT, 'deployment.json'), 'utf8'));
  const payAddr = deployment.contract;
  if (!payAddr) throw new Error('deployment.json has no contract address');

  const artifact = JSON.parse(fs.readFileSync(path.join(ROOT, 'contracts/out/InvoicePay.sol/InvoicePay.json'), 'utf8'));
  const pay = new ethers.Contract(payAddr, artifact.abi, deployer);
  const tusd8 = new ethers.Contract(TUSD8, [
    'function balanceOf(address) view returns (uint256)',
    'function approve(address,uint256) returns (bool)',
    'function transfer(address,uint256) returns (bool)',
    'function nonces(address) view returns (uint256)',
  ], deployer);

  const log = (...a) => console.log(...a);
  const out = { e2e: {} };

  const gas = await provider.getBalance(deployer.address);
  const tusd8Bal = await tusd8.balanceOf(deployer.address);
  log('deployer:', deployer.address, '| tQDAY:', ethers.formatEther(gas), '| tUSD8:', ethers.formatUnits(tusd8Bal, 6));
  if (gas < ethers.parseEther('0.01')) throw new Error('deployer has < 0.01 tQDAY — run the Discord /faucet step first');
  if (tusd8Bal < 2_000_000n) throw new Error('deployer has < 2 tUSD8 — run the Discord /faucet step first');

  // Fresh payer wallet, funded with 2 tUSD8 + gas by the deployer.
  // The payer key is SAVED to e2e-payer.json and REUSED on re-runs, so a
  // failed run never strands funds in a throwaway wallet again.
  const PAYER_FILE = path.join(ROOT, 'e2e-payer.json');
  let payer;
  if (fs.existsSync(PAYER_FILE)) {
    payer = new ethers.Wallet(JSON.parse(fs.readFileSync(PAYER_FILE, 'utf8')).privateKey, provider);
    log('payer (reused):', payer.address);
  } else {
    payer = ethers.Wallet.createRandom().connect(provider);
    fs.writeFileSync(PAYER_FILE, JSON.stringify({ address: payer.address, privateKey: payer.privateKey }), { mode: 0o600 });
    log('payer (fresh, key saved):', payer.address);
  }
  const gasTx = await deployer.sendTransaction({ to: payer.address, value: ethers.parseEther('0.01') });
  await gasTx.wait();
  log('funded payer with 0.01 tQDAY gas, tx:', gasTx.hash);
  const fundTx = await tusd8.transfer(payer.address, 2_000_000n);
  await fundTx.wait();
  log('funded payer with 2 tUSD8, tx:', fundTx.hash);

  const payAsPayer = new ethers.Contract(payAddr, artifact.abi, payer);
  const tusd8AsPayer = tusd8.connect(payer);
  const due = Math.floor(Date.now() / 1000) + 7 * 86400;

  // Invoice A: approve + pay, 1 tUSD8.
  const count0 = Number(await pay.invoiceCount());
  const cA = await pay.createInvoice(payer.address, 1_000_000n, due, 'Aevum Invoice Pay — real testnet demo A');
  await cA.wait();
  log('invoice A created (#%d), tx: %s', count0, cA.hash);
  const ap = await tusd8AsPayer.approve(payAddr, 1_000_000n);
  await ap.wait();
  const pA = await payAsPayer.payInvoice(count0);
  await pA.wait();
  const invA = await pay.getInvoice(count0);
  if (Number(invA.status) !== 1) throw new Error('invoice A not Paid');
  log('invoice A PAID, tx:', pA.hash);
  out.e2e.payTx = pA.hash;

  // Invoice B: permit pay, 1 tUSD8, submitted by the deployer (third party).
  const count1 = Number(await pay.invoiceCount());
  const cB = await pay.createInvoice(payer.address, 1_000_000n, due, 'Aevum Invoice Pay — real testnet demo B (permit)');
  await cB.wait();
  log('invoice B created (#%d), tx: %s', count1, cB.hash);
  const deadline = Math.floor(Date.now() / 1000) + 3600;
  const nonce = await tusd8.nonces(payer.address);
  const domain = { name: 'tUSD8', version: '2', chainId: 44005, verifyingContract: TUSD8 };
  const types = { Permit: [
    { name: 'owner', type: 'address' }, { name: 'spender', type: 'address' },
    { name: 'value', type: 'uint256' }, { name: 'nonce', type: 'uint256' },
    { name: 'deadline', type: 'uint256' } ] };
  const sig = await payer.signTypedData(domain, types, { owner: payer.address, spender: payAddr, value: 1_000_000n, nonce, deadline });
  const { v, r, s } = ethers.Signature.from(sig);
  const pB = await pay.payInvoiceWithPermit(count1, deadline, v, r, s);
  await pB.wait();
  const invB = await pay.getInvoice(count1);
  if (Number(invB.status) !== 1) throw new Error('invoice B not Paid');
  log('invoice B PERMIT-PAID (submitted by deployer), tx:', pB.hash);
  out.e2e.permitPayTx = pB.hash;

  // Invoice C: cancel, 1 tUSD8.
  const count2 = Number(await pay.invoiceCount());
  const cC = await pay.createInvoice(payer.address, 1_000_000n, due, 'Aevum Invoice Pay — real testnet demo C (cancel)');
  await cC.wait();
  const xC = await pay.cancelInvoice(count2);
  await xC.wait();
  const invC = await pay.getInvoice(count2);
  if (Number(invC.status) !== 2) throw new Error('invoice C not Cancelled');
  log('invoice C CANCELLED, tx:', xC.hash);
  out.e2e.cancelTx = xC.hash;
  out.e2e.payer = payer.address;
  out.e2e.invoiceIds = [count0, count1, count2];

  const merged = { ...deployment, ...out, e2eAt: new Date().toISOString() };
  fs.writeFileSync(path.join(ROOT, 'deployment.json'), JSON.stringify(merged, null, 2));
  log('REAL TESTNET E2E: ALL STEPS PASSED — deployment.json updated');
}

main().catch((e) => { console.error('REAL E2E FAILED:', e.message || e); process.exit(1); });
