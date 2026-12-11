// Solana mainnet reads via public JSON-RPC. Read-only: no wallet, no signing.
const RPCS = ['https://api.mainnet-beta.solana.com','https://solana-rpc.publicnode.com','https://solana.drpc.org'];
const B58 = '123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz';

export function isMintAddress(s) {
  return typeof s === 'string' && s.length >= 32 && s.length <= 44 && [...s].every(c => B58.includes(c));
}

async function rpc(method, params) {
  let lastErr;
  for (const RPC of RPCS) {
   try { return await rpcOnce(RPC, method, params); } catch (e) { lastErr = e; }
  }
  throw lastErr;
}
async function rpcOnce(RPC, method, params) {
  const res = await fetch(RPC, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
  });
  const j = await res.json();
  if (j.error) {
    // Public RPC rate-limits heavy methods (e.g. getTokenLargestAccounts);
    // one delayed retry, then surface the error for graceful degradation.
    if (j.error.code === 429 && !rpc._retried) {
      rpc._retried = true;
      await new Promise(r => setTimeout(r, 2500));
      try { return await rpc(method, params); } finally { rpc._retried = false; }
    }
    throw new Error(`Solana RPC ${method}: ${j.error.message}`);
  }
  return j.result;
}

// Parse SPL mint account: mintAuthority COption (0..36), supply u64 (36..44),
// decimals (44), isInitialized (45), freezeAuthority COption (46..82).
function parseMint(b64) {
  const bin = atob(b64); const b = Uint8Array.from(bin, c => c.charCodeAt(0));
  const has = (off) => (b[off] | (b[off+1]<<8) | (b[off+2]<<16) | (b[off+3]<<24)) === 1;
  const pk = (off) => base58Encode(b.subarray(off + 4, off + 36));
  return {
    mintAuthority: has(0) ? pk(0) : null,       // null = renounced / fixed supply
    freezeAuthority: has(46) ? pk(46) : null,   // non-null = issuer can freeze holders
    decimals: b[44],
  };
}

function base58Encode(buf) {
  let n = 0n;
  for (const byte of buf) n = n * 256n + BigInt(byte);
  let out = '';
  while (n > 0n) { out = B58[Number(n % 58n)] + out; n /= 58n; }
  for (const byte of buf) { if (byte === 0) out = '1' + out; else break; }
  return out || '1';
}

export async function onchainReport(mint) {
  const [supply, largest, info, sigs] = await Promise.allSettled([
    rpc('getTokenSupply', [mint]),
    rpc('getTokenLargestAccounts', [mint]),
    rpc('getAccountInfo', [mint, { encoding: 'base64' }]),
    rpc('getSignaturesForAddress', [mint, { limit: 20 }]),
  ]);
  const out = { mint, errors: [] };
  if (supply.status === 'fulfilled') out.supply = supply.value.value;
  else out.errors.push('supply: ' + supply.reason.message);
  if (largest.status === 'fulfilled' && out.supply?.uiAmount > 0) {
    const accts = largest.value.value;
    const total = out.supply.uiAmount;
    out.topHolders = accts.slice(0, 10).map(a => ({ address: a.address, uiAmount: a.uiAmount, pct: (a.uiAmount / total) * 100 }));
    out.top1Pct = out.topHolders[0]?.pct ?? null;
    out.top10Pct = out.topHolders.reduce((s, a) => s + a.pct, 0);
  } else if (largest.status === 'rejected') out.errors.push('holders: ' + largest.reason.message);
  if (info.status === 'fulfilled' && info.value.value) {
    out.mintInfo = parseMint(info.value.value.data[0]);
    out.programOwner = info.value.value.owner;
  } else if (info.status === 'rejected') out.errors.push('mintInfo: ' + info.reason.message);
  if (sigs.status === 'fulfilled' && sigs.value.length) {
    out.recentTx = { count: sigs.value.length, latestBlockTime: sigs.value[0].blockTime };
  }
  return out;
}
