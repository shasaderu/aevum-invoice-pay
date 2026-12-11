// Aevum Invoice Pay — network + contract configuration.
// Update CONTRACT_ADDRESS after the real testnet deployment, then rebuild.
export const CONFIG = {
  chainId: 44005,
  chainIdHex: '0xabe5',
  chainName: 'QDay Aevum Testnet',
  rpcUrl: 'https://rpc-test.qday.info',
  explorer: 'https://explorer-test.qday.info',
  nativeSymbol: 'tQDAY',
  token: {
    address: '0x456569838f1d43009A91ebA4263147Afd7233483',
    symbol: 'tUSD8',
    decimals: 6,
    name: 'tUSD8',
  },
  // Set by scripts/deploy-real.sh after deployment. Empty = not deployed yet.
  contractAddress: '0x813260be9a2d8ce148ba443fbab3bbcb16855ce1',
  faucetUrl: 'https://faucet.qday.info',
  repoUrl: 'https://github.com/shasaderu/aevum-invoice-pay',
  hackathonUrl: 'https://dorahacks.io/hackathon/qday/detail',
};

export const INVOICE_PAY_ABI = [
  'function createInvoice(address payer, uint256 amount, uint256 dueAt, string memo) returns (uint256)',
  'function payInvoice(uint256 id)',
  'function payInvoiceWithPermit(uint256 id, uint256 deadline, uint8 v, bytes32 r, bytes32 s)',
  'function cancelInvoice(uint256 id)',
  'function getInvoice(uint256 id) view returns (tuple(address merchant, address payer, uint256 amount, uint256 dueAt, uint256 paidAt, uint8 status, string memo))',
  'function invoiceCount() view returns (uint256)',
  'function isOverdue(uint256 id) view returns (bool)',
  'function token() view returns (address)',
  'event InvoiceCreated(uint256 indexed id, address indexed merchant, address indexed payer, uint256 amount, uint256 dueAt)',
  'event InvoicePaid(uint256 indexed id, address indexed payer, address indexed merchant, uint256 amount, uint256 paidAt)',
  'event InvoiceCancelled(uint256 indexed id, address indexed merchant)',
];

export const ERC20_ABI = [
  'function balanceOf(address) view returns (uint256)',
  'function allowance(address,address) view returns (uint256)',
  'function approve(address,uint256) returns (bool)',
  'function decimals() view returns (uint8)',
  'function symbol() view returns (string)',
  'function nonces(address) view returns (uint256)',
  'function DOMAIN_SEPARATOR() view returns (bytes32)',
];
