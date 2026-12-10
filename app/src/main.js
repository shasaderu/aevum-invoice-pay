import { ethers } from 'ethers';
import { CONFIG, INVOICE_PAY_ABI, ERC20_ABI } from './config.js';

const $ = (id) => document.getElementById(id);
const short = (a) => (a ? `${a.slice(0, 6)}…${a.slice(-4)}` : '—');
const fmtUSD8 = (v) => ethers.formatUnits(v, CONFIG.token.decimals);
const explorerTx = (h) => `${CONFIG.explorer}/tx/${h}`;
const explorerAddr = (a) => `${CONFIG.explorer}/address/${a}`;

const readProvider = new ethers.JsonRpcProvider(CONFIG.rpcUrl);
let provider = null; // BrowserProvider
let signer = null;
let account = null;
let pay = null; // InvoicePay contract (signer)
let payRead = null; // InvoicePay contract (read-only)
let token = null;

const STATUS = { 0: 'Open', 1: 'Paid', 2: 'Cancelled' };

function showStatus(html, kind = '') {
  const box = $('statusBox');
  box.hidden = false;
  box.className = `status ${kind}`;
  box.innerHTML = html;
}

function contractsReady() {
  return !!CONFIG.contractAddress && !!payRead;
}

function init() {
  if (!CONFIG.contractAddress) {
    $('deployBanner').hidden = false;
    $('contractLink').textContent = 'Contract: not deployed yet';
    $('contractLink').removeAttribute('href');
  } else {
    payRead = new ethers.Contract(CONFIG.contractAddress, INVOICE_PAY_ABI, readProvider);
    $('contractLink').href = explorerAddr(CONFIG.contractAddress);
    $('contractLink').textContent = `Contract ${short(CONFIG.contractAddress)} on explorer ↗`;
  }
  $('connectBtn').onclick = connect;
  $('switchBtn').onclick = switchNetwork;
  $('refreshBtn').onclick = loadInvoices;
  $('createBtn').onclick = createInvoice;
  if (window.ethereum) {
    window.ethereum.on?.('accountsChanged', () => location.reload());
    window.ethereum.on?.('chainChanged', () => location.reload());
  }
  loadInvoices();
}

async function connect() {
  if (!window.ethereum) {
    showStatus('No injected wallet found. Install MetaMask (or another EVM wallet) and try again.', 'err');
    return;
  }
  try {
    provider = new ethers.BrowserProvider(window.ethereum);
    await provider.send('eth_requestAccounts', []);
    signer = await provider.getSigner();
    account = await signer.getAddress();
    const net = await provider.getNetwork();
    pay = CONFIG.contractAddress ? new ethers.Contract(CONFIG.contractAddress, INVOICE_PAY_ABI, signer) : null;
    token = new ethers.Contract(CONFIG.token.address, ERC20_ABI, signer);
    $('walletAddr').textContent = account;
    $('connectBtn').textContent = short(account);
    $('netName').textContent = Number(net.chainId) === CONFIG.chainId
      ? `${CONFIG.chainName} ✓`
      : `Wrong network (chain ${net.chainId})`;
    const badge = $('networkBadge');
    if (Number(net.chainId) === CONFIG.chainId) {
      badge.textContent = CONFIG.chainName;
      badge.className = 'badge ok';
      $('switchBtn').hidden = true;
    } else {
      badge.textContent = `Wrong network — chain ${net.chainId}`;
      badge.className = 'badge bad';
      $('switchBtn').hidden = false;
    }
    await loadBalances();
    await loadInvoices();
  } catch (e) {
    showStatus(`Connect failed: ${e?.info?.error?.message || e.message || e}`, 'err');
  }
}

async function switchNetwork() {
  try {
    await window.ethereum.request({
      method: 'wallet_switchEthereumChain',
      params: [{ chainId: CONFIG.chainIdHex }],
    });
  } catch (e) {
    if (e.code === 4902) {
      await window.ethereum.request({
        method: 'wallet_addEthereumChain',
        params: [{
          chainId: CONFIG.chainIdHex,
          chainName: CONFIG.chainName,
          rpcUrls: [CONFIG.rpcUrl],
          blockExplorerUrls: [CONFIG.explorer],
          nativeCurrency: { name: CONFIG.nativeSymbol, symbol: CONFIG.nativeSymbol, decimals: 18 },
        }],
      });
    } else {
      showStatus(`Network switch failed: ${e.message || e}`, 'err');
    }
  }
}

async function loadBalances() {
  if (!account) return;
  try {
    const [gas, bal] = await Promise.all([
      provider.getBalance(account),
      token.balanceOf(account),
    ]);
    $('gasBal').textContent = `${ethers.formatEther(gas)} ${CONFIG.nativeSymbol}`;
    $('tokenBal').textContent = `${fmtUSD8(bal)} ${CONFIG.token.symbol}`;
  } catch (e) {
    console.warn('balance load failed', e);
  }
}

async function loadInvoices() {
  const list = $('invoiceList');
  if (!contractsReady()) {
    list.innerHTML = '<p class="empty">The contract is not deployed yet — invoices will appear here once it is live on Aevum testnet.</p>';
    return;
  }
  list.innerHTML = '<p class="empty">Loading invoices…</p>';
  try {
    const count = Number(await payRead.invoiceCount());
    if (count === 0) {
      list.innerHTML = '<p class="empty">No invoices yet. Create the first one above.</p>';
      return;
    }
    const items = [];
    for (let i = count - 1; i >= 0 && items.length < 50; i--) {
      const inv = await payRead.getInvoice(i);
      const overdue = await payRead.isOverdue(i);
      items.push({ id: i, inv, overdue });
    }
    list.innerHTML = '';
    for (const { id, inv, overdue } of items) {
      list.appendChild(renderInvoice(id, inv, overdue));
    }
  } catch (e) {
    list.innerHTML = `<p class="empty">Failed to load invoices: ${e?.info?.error?.message || e.message || e}</p>`;
  }
}

function renderInvoice(id, inv, overdue) {
  const el = document.createElement('div');
  el.className = 'invoice';
  const status = Number(inv.status);
  const pill = overdue && status === 0
    ? '<span class="status-pill overdue">Overdue</span>'
    : `<span class="status-pill ${STATUS[status].toLowerCase()}">${STATUS[status]}</span>`;
  const due = new Date(Number(inv.dueAt) * 1000).toLocaleString();
  const paidAt = Number(inv.paidAt) ? new Date(Number(inv.paidAt) * 1000).toLocaleString() : '—';
  const isMerchant = account && account.toLowerCase() === inv.merchant.toLowerCase();
  const isPayer = account && account.toLowerCase() === inv.payer.toLowerCase();
  el.innerHTML = `
    <div class="top">
      <div><span class="amt">${fmtUSD8(inv.amount)} tUSD8</span> ${pill}</div>
      <div class="meta">#${id}</div>
    </div>
    <div class="meta">
      Merchant: <a href="${explorerAddr(inv.merchant)}" target="_blank" rel="noopener">${short(inv.merchant)}</a>${isMerchant ? ' (you)' : ''}<br>
      Payer: <a href="${explorerAddr(inv.payer)}" target="_blank" rel="noopener">${short(inv.payer)}</a>${isPayer ? ' (you)' : ''}<br>
      Due: ${due} · Paid: ${paidAt}<br>
      Memo: ${escapeHtml(inv.memo) || '—'}
    </div>
    <div class="actions"></div>`;
  const actions = el.querySelector('.actions');
  if (status === 0 && account) {
    if (isPayer) {
      const payBtn = document.createElement('button');
      payBtn.className = 'btn primary small';
      payBtn.textContent = 'Pay (approve + pay)';
      payBtn.onclick = () => payInvoice(id, inv.amount);
      actions.appendChild(payBtn);
      const permitBtn = document.createElement('button');
      permitBtn.className = 'btn small';
      permitBtn.textContent = 'Pay in 1 click (permit)';
      permitBtn.onclick = () => payWithPermit(id, inv.amount);
      actions.appendChild(permitBtn);
    }
    if (isMerchant) {
      const cancelBtn = document.createElement('button');
      cancelBtn.className = 'btn small';
      cancelBtn.textContent = 'Cancel';
      cancelBtn.onclick = () => cancelInvoice(id);
      actions.appendChild(cancelBtn);
    }
  }
  if (status === 0 && !account) {
    actions.innerHTML = '<span class="hint">Connect the payer wallet to settle this invoice.</span>';
  }
  return el;
}

function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function needWallet() {
  if (!account || !pay) {
    showStatus('Connect your wallet on Aevum testnet first.', 'err');
    return false;
  }
  return true;
}

async function createInvoice() {
  if (!needWallet()) return;
  const payerAddr = $('payerInput').value.trim();
  const amountStr = $('amountInput').value.trim();
  const dueStr = $('dueInput').value;
  const memo = $('memoInput').value.trim();
  if (!ethers.isAddress(payerAddr)) return showStatus('Enter a valid payer wallet address.', 'err');
  if (payerAddr.toLowerCase() === account.toLowerCase()) return showStatus('Payer cannot be yourself — you are the merchant.', 'err');
  let amount;
  try {
    amount = ethers.parseUnits(amountStr, CONFIG.token.decimals);
  } catch {
    return showStatus('Enter a valid amount, e.g. 25.00', 'err');
  }
  if (amount <= 0n) return showStatus('Amount must be greater than 0.', 'err');
  const dueAt = Math.floor(new Date(dueStr).getTime() / 1000);
  if (!dueAt || dueAt <= Math.floor(Date.now() / 1000)) return showStatus('Pick a due date in the future.', 'err');
  try {
    showStatus('Sending createInvoice… confirm in your wallet.');
    const tx = await pay.createInvoice(payerAddr, amount, dueAt, memo);
    showStatus(`Invoice submitted — <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">view tx ${short(tx.hash)}</a> (waiting for confirmation…)`);
    const receipt = await tx.wait();
    showStatus(`Invoice created ✓ — <a href="${explorerTx(receipt.hash)}" target="_blank" rel="noopener">tx ${short(receipt.hash)}</a>`, 'ok');
    await loadInvoices();
  } catch (e) {
    showStatus(`Create failed: ${e?.info?.error?.message || e.reason || e.message || e}`, 'err');
  }
}

async function payInvoice(id, amount) {
  if (!needWallet()) return;
  try {
    const allowance = await token.allowance(account, CONFIG.contractAddress);
    if (allowance < amount) {
      showStatus('Step 1/2: approving tUSD8… confirm in your wallet.');
      const atx = await token.approve(CONFIG.contractAddress, amount);
      await atx.wait();
    }
    showStatus('Step 2/2: paying invoice… confirm in your wallet.');
    const tx = await pay.payInvoice(id);
    showStatus(`Payment submitted — <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">view tx ${short(tx.hash)}</a>`);
    await tx.wait();
    showStatus(`Invoice #${id} paid ✓ — <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">tx ${short(tx.hash)}</a>`, 'ok');
    await loadBalances();
    await loadInvoices();
  } catch (e) {
    showStatus(`Payment failed: ${e?.info?.error?.message || e.reason || e.message || e}`, 'err');
  }
}

async function payWithPermit(id, amount) {
  if (!needWallet()) return;
  try {
    showStatus('Signing the permit… (no gas, just a signature).');
    const deadline = Math.floor(Date.now() / 1000) + 3600;
    const nonce = await token.nonces(account);
    const domain = {
      name: 'tUSD8',
      version: '2',
      chainId: CONFIG.chainId,
      verifyingContract: CONFIG.token.address,
    };
    const types = {
      Permit: [
        { name: 'owner', type: 'address' },
        { name: 'spender', type: 'address' },
        { name: 'value', type: 'uint256' },
        { name: 'nonce', type: 'uint256' },
        { name: 'deadline', type: 'uint256' },
      ],
    };
    const value = { owner: account, spender: CONFIG.contractAddress, value: amount, nonce, deadline };
    const sig = await signer.signTypedData(domain, types, value);
    const { v, r, s } = ethers.Signature.from(sig);
    showStatus('Permit signed. Submitting the payment… confirm in your wallet.');
    const tx = await pay.payInvoiceWithPermit(id, deadline, v, r, s);
    showStatus(`Payment submitted — <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">view tx ${short(tx.hash)}</a>`);
    await tx.wait();
    showStatus(`Invoice #${id} paid in one transaction ✓ — <a href="${explorerTx(tx.hash)}" target="_blank" rel="noopener">tx ${short(tx.hash)}</a>`, 'ok');
    await loadBalances();
    await loadInvoices();
  } catch (e) {
    showStatus(`Permit payment failed: ${e?.info?.error?.message || e.reason || e.message || e}`, 'err');
  }
}

async function cancelInvoice(id) {
  if (!needWallet()) return;
  try {
    showStatus('Cancelling invoice… confirm in your wallet.');
    const tx = await pay.cancelInvoice(id);
    await tx.wait();
    showStatus(`Invoice #${id} cancelled.`, 'ok');
    await loadInvoices();
  } catch (e) {
    showStatus(`Cancel failed: ${e?.info?.error?.message || e.reason || e.message || e}`, 'err');
  }
}

init();
