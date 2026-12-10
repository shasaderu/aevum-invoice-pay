#!/usr/bin/env bash
# One-command real-testnet deploy for Aevum Invoice Pay.
# Prerequisite (ONE human step): Discord /faucet for the deployer address
#   0xFdf6870BFF4bE0C312172335d3E2818ea3EcfD71  (gives 1 tQDAY + 5 tUSD8)
# Then: bash scripts/deploy-real.sh
#   1. tops up tQDAY from the on-chain faucet contract (5 tQDAY per claim)
#   2. deploys InvoicePay to Aevum testnet (chain 44005)
#   3. runs the full real-testnet E2E (create -> pay -> permit-pay -> cancel)
#   4. updates the demo config, rebuilds, commits, pushes, republishes Pages
set -euo pipefail
export PATH="$HOME/.foundry/bin:$PATH"
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$ROOT"

RPC="https://rpc-test.qday.info"
FAUCET="0x33d19Bde2e1798c13808f17BfBa1780b28e4bACC"
KEY="$(python3 -c "import json; print(json.load(open('deployer.json'))['data'][0]['private_key'])")"
ADDR="$(python3 -c "import json; print(json.load(open('deployer.json'))['data'][0]['address'])")"
echo "deployer: $ADDR"

BAL_WEI="$(cast balance "$ADDR" --rpc-url "$RPC")"
echo "tQDAY balance: $BAL_WEI wei"
if [ "$BAL_WEI" = "0" ]; then
  echo "ERROR: deployer has 0 tQDAY. Do the Discord /faucet step first:"
  echo "  QDay Discord -> verify in #verify -> /faucet $ADDR  (1 tQDAY + 5 tUSD8)"
  echo "  Web faucet alternative: https://faucet.qday.info (needs captcha + ETH-mainnet eligibility)"
  exit 1
fi

# Top up gas from the on-chain faucet contract if a claim is available.
COOLDOWN="$(cast call "$FAUCET" "timeUntilNextClaim(address) view returns (uint256)" "$ADDR" --rpc-url "$RPC")"
if [ "$COOLDOWN" = "0" ]; then
  echo "claiming 5 tQDAY from the on-chain faucet..."
  cast send "$FAUCET" "claim(address)" "$ADDR" --private-key "$KEY" --rpc-url "$RPC" --json >/dev/null
  echo "tQDAY after claim: $(cast balance "$ADDR" --rpc-url "$RPC") wei"
else
  echo "faucet cooldown: $COOLDOWN s — skipping top-up"
fi

# Deploy.
echo "deploying InvoicePay..."
forge script contracts/script/Deploy.s.sol --rpc-url "$RPC" --private-key "$KEY" --broadcast >/tmp/aevum-deploy.log 2>&1
tail -5 /tmp/aevum-deploy.log
RUN_JSON="$(ls -t contracts/broadcast/Deploy.s.sol/44005/run-*.json | head -1)"
CONTRACT="$(python3 -c "import json,sys; d=json.load(open('$RUN_JSON')); print([t['contractAddress'] for t in d['transactions'] if t.get('contractAddress')][0])")"
DEPLOY_TX="$(python3 -c "import json; d=json.load(open('$RUN_JSON')); print([t['hash'] for t in d['transactions'] if t.get('contractAddress')][0])")"
echo "contract: $CONTRACT"
echo "deploy tx: $DEPLOY_TX"
python3 - "$CONTRACT" "$DEPLOY_TX" <<'EOF'
import json, sys
data = {
  "contract": sys.argv[1],
  "deployTx": sys.argv[2],
  "chainId": 44005,
  "rpc": "https://rpc-test.qday.info",
  "explorer": "https://explorer-test.qday.info",
  "tusd8": "0x456569838f1d43009A91ebA4263147Afd7233483",
  "deployer": "0xFdf6870BFF4bE0C312172335d3E2818ea3EcfD71",
}
json.dump(data, open("deployment.json", "w"), indent=2)
print("deployment.json written")
EOF

# Real-testnet E2E (also updates deployment.json with E2E tx hashes).
node scripts/e2e-real.cjs

# Update the demo config + README with the real address.
python3 - "$CONTRACT" <<'EOF'
import re, sys
addr = sys.argv[1]
p = "app/src/config.js"
s = open(p).read()
s = re.sub(r"contractAddress: '.*?',", f"contractAddress: '{addr}',", s)
open(p, "w").write(s)
p = "README.md"
s = open(p).read()
s = s.replace("`TBD — deploys after the faucet step below` (see [Deployment status](#deployment-status))",
              f"`{addr}`")
open(p, "w").write(s)
print("config + README updated")
EOF

# Rebuild frontend, commit, push, republish Pages.
cd app && npm run build >/dev/null 2>&1 && cd ..
git add -A
git -c user.name="shasaderu" -c user.email="shasaderu3@gmail.com" commit -m "Deploy InvoicePay to Aevum testnet: $CONTRACT" || echo "nothing new to commit (already up to date?)"
git push origin main
TMP="$(mktemp -d)"
git clone --quiet --branch gh-pages --single-branch . "$TMP/pages" 2>/dev/null || { git clone --quiet . "$TMP/pages"; git -C "$TMP/pages" checkout --orphan gh-pages; git -C "$TMP/pages" rm -rf . >/dev/null 2>&1; }
cp -r app/dist/* "$TMP/pages/"
git -C "$TMP/pages" add -A
git -C "$TMP/pages" -c user.name="shasaderu" -c user.email="shasaderu3@gmail.com" commit -m "Publish demo for $CONTRACT" || echo "pages unchanged"
git -C "$TMP/pages" push origin gh-pages
rm -rf "$TMP"
echo "DONE. Demo: https://shasaderu.github.io/aevum-invoice-pay/"
echo "Explorer: https://explorer-test.qday.info/address/$CONTRACT"
