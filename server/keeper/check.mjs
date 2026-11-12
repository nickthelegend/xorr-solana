/** Read-only readiness. Never imports the signer, requests funds, or opens a key. */
import { connectionFor, guard, MINT, PROGRAM } from './guards.mjs';
import { publicCreator } from './paths.mjs';
import { PublicKey } from '@solana/web3.js';
import { getAssociatedTokenAddressSync } from '@solana/spl-token';
const result = {
  cluster: 'devnet',
  mainnet: 'BLOCKED: Nick must fund a creator wallet and explicitly approve mainnet',
  checks: [],
};
try {
  const conn = connectionFor();
  await guard(conn);
  result.checks.push({ check: 'devnet genesis', status: 'passed' });
  const program = await conn.getAccountInfo(new PublicKey(PROGRAM));
  result.checks.push({
    check: 'pm-AMM program executable',
    status: program?.executable ? 'passed' : 'BLOCKED',
  });
  const owner = new PublicKey(await publicCreator());
  const lamports = await conn.getBalance(owner);
  const ata = getAssociatedTokenAddressSync(new PublicKey(MINT), owner);
  const balance = await conn.getAccountInfo(ata);
  const raw = balance ? (await conn.getTokenAccountBalance(ata)).value.amount : '0';
  result.checks.push({
    check: 'creator funding',
    publicKey: owner.toBase58(),
    lamports,
    musdcRaw: raw,
    status:
      lamports >= 500000000 && BigInt(raw) >= 600000000n
        ? 'passed'
        : 'BLOCKED: fund devnet SOL and mUSDC for all 12 templates',
  });
} catch (e) {
  result.checks.push({
    check: 'creator readiness',
    status: e.message.startsWith('Setup required:')
      ? e.message
      : 'BLOCKED: devnet RPC/read unavailable',
  });
}
result.checks.push({
  check: 'Pyth authentication',
  status: process.env.PYTH_API_KEY
    ? 'configured; verify with keeper live test'
    : 'Setup required: PYTH_API_KEY',
});
console.log(JSON.stringify(result, null, 2));
if (result.checks.some((c) => c.status !== 'passed' && !c.status.startsWith('configured')))
  process.exitCode = 1;
