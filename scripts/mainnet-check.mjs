/**
 * XORR v2 mainnet readiness, read-only. Nothing is signed or sent, and no secret is printed (env vars are reported
 * by NAME as set / missing).
 *
 *   node scripts/mainnet-check.mjs [--api https://api.xorr.finance] [--env server/.env.production]
 *
 * Checks: the RPC answers with mainnet's genesis; the server's public accounts (delegate, payer, venue vault)
 * exist and the payer can pay fees; the Jupiter referral account and its USDC / SOL fee token accounts exist
 * (either derivation the adapter accepts); every production env var the mainnet image needs is set; the venue
 * APIs answer; and, with --api, the deployed server's /readyz says solana-mainnet. Writes
 * docs/proof/mainnet-check.json. Exit code 1 when anything required is missing.
 */
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(new URL('../server/package.json', import.meta.url));
const { Connection, PublicKey } = require('@solana/web3.js');
const { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } = require('@solana/spl-token');

const args = process.argv.slice(2), opt = (f) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : null; };
const MAINNET = '5eykt4UsFv8P8NJdTREpY1vzqKqZKvdpKuc147dw2N9d';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v', WSOL = 'So11111111111111111111111111111111111111112';
const REFERRAL_PROGRAM = new PublicKey('REFER4ZgmyYx9c6He5XfaTMiGfdLwRnkV4RPp9t9iF3');
// Public addresses of the hosted server's keys (README "Hosted on Solana mainnet").
const ACCOUNTS = { delegate: 'ACikuhfPnynwUs9yYzGmNybAdRK2AtfMLLovWzdkcSEL', payer: '6usPSsycKfrcmEc8zxmRmjVvUCGu2Ygf89RHk7peauhc',
  venueVault: 'CZ1JQUm7CbTrvUimxzpZZAPRbe65d5SV2R91yjAa82i9' };
// infra/prod/.env.example names the mainnet image needs (the rest there are optional tuning).
const REQUIRED = ['DATABASE_URL', 'XORR_CHAIN', 'ALLOW_MAINNET', 'SOLANA_RPC_URL', 'HELIUS_API_KEY', 'JUPITER_API_KEY',
  'XORR_KEY_DELEGATE', 'XORR_KEY_PAYER', 'XORR_KEY_VENUE_VAULT', 'PRIVY_APP_ID', 'PRIVY_APP_SECRET', 'OPERATOR_TOKEN', 'ALLOWED_ORIGINS'];
const OPTIONAL = ['XORR_REFERRAL_ACCOUNT', 'XORR_FEE_BPS', 'ANTHROPIC_API_KEY', 'PREDICT_REGION_SECRET', 'XORR_MARKETS_MAINNET_CREATOR',
  'XORR_TREASURY_ADDRESS', 'MOONPAY_API_KEY', 'PHOENIX_RPC', 'JUPPERPS_RPC', 'MEMES_RPC', 'PYTH_RPC'];

async function envFrom(file) {
  if (!file) return process.env;
  const out = {};
  for (const line of (await readFile(file, 'utf8')).split('\n')) {
    const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(line);
    if (m && m[2].trim() && !m[2].trim().startsWith('#')) out[m[1]] = m[2].trim();
  }
  return out;
}
const env = await envFrom(opt('--env'));
const rpc = opt('--rpc') || 'https://api.mainnet-beta.solana.com';
const conn = new Connection(rpc, 'confirmed');
const checks = [];
const check = (name, ok, detail, required = true) => { checks.push({ name, ok: !!ok, required, detail }); console.log(`${ok ? 'OK  ' : required ? 'FAIL' : 'WARN'} ${name}${detail ? ` · ${detail}` : ''}`); };

check('RPC is Solana mainnet', (await conn.getGenesisHash()) === MAINNET, new URL(rpc).host);
check('XORR_CHAIN=solana-mainnet', env.XORR_CHAIN === 'solana-mainnet', env.XORR_CHAIN ? `is ${env.XORR_CHAIN}` : 'unset');
check('ALLOW_MAINNET=yes', env.ALLOW_MAINNET === 'yes', env.ALLOW_MAINNET ? 'set' : 'unset');
const missing = REQUIRED.filter((k) => !env[k]);
check('required production env vars set', !missing.length, missing.length ? `missing: ${missing.join(', ')}` : `${REQUIRED.length} set`);
check('optional env vars', true, `unset: ${OPTIONAL.filter((k) => !env[k]).join(', ') || 'none'}`, false);

const infos = await conn.getMultipleAccountsInfo(Object.values(ACCOUNTS).map((a) => new PublicKey(a)));
// The delegate only signs as the approved authority; the payer pays its fees, so it needs no account of its own.
Object.keys(ACCOUNTS).forEach((role, i) => check(`${role} ${ACCOUNTS[role]}`, infos[i] || role === 'delegate', infos[i] ? `${infos[i].lamports / 1e9} SOL` : 'no account (signs only; the payer pays)', role !== 'delegate'));
check('payer can pay fees and new token-account rent (≥ 0.05 SOL)', (infos[1]?.lamports || 0) >= 0.05e9, `${(infos[1]?.lamports || 0) / 1e9} SOL`);

const referral = env.XORR_REFERRAL_ACCOUNT;
if (!referral) check('Jupiter referral account (XORR_REFERRAL_ACCOUNT)', false, 'unset: 0% XORR fee until Nick creates it', false);
else {
  const info = await conn.getAccountInfo(new PublicKey(referral));
  check('Jupiter referral account owned by the referral program', info?.owner.equals(REFERRAL_PROGRAM), referral);
  for (const [label, mint] of [['USDC', USDC], ['SOL', WSOL]]) {
    const m = new PublicKey(mint), ata = getAssociatedTokenAddressSync(m, new PublicKey(referral), true, TOKEN_PROGRAM_ID);
    const [legacy] = PublicKey.findProgramAddressSync([Buffer.from('referral_ata'), new PublicKey(referral).toBuffer(), m.toBuffer()], REFERRAL_PROGRAM);
    const [a, b] = await conn.getMultipleAccountsInfo([ata, legacy]);
    check(`referral ${label} fee token account`, a || b, a ? ata.toBase58() : b ? legacy.toBase58() : 'missing: fees in this mint are dropped', label === 'USDC');
  }
}

for (const [name, url] of [['Phoenix API', 'https://perp-api.phoenix.trade/v1/exchange/snapshot'], ['Jupiter Perps API', `https://perps-api.jup.ag/v2/positions?walletAddress=${ACCOUNTS.payer}`],
  ['Jupiter token API', 'https://lite-api.jup.ag/tokens/v2/tag?query=verified']]) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000) }).catch((e) => ({ ok: false, status: e.message }));
  check(name, r.ok, `HTTP ${r.status}`, false);
}
const api = opt('--api');
if (api) {
  const r = await fetch(new URL('/readyz', api), { signal: AbortSignal.timeout(20000) }).catch((e) => ({ ok: false, statusText: e.message }));
  const body = r.ok ? await r.json().catch(() => ({})) : {};
  // v2 servers answer /readyz; the v1 executor only has /health, which is reported below.
  check(`deployed server ${api}/readyz (v2 only)`, r.ok && body.ready, r.ok ? JSON.stringify(body).slice(0, 160) : 'absent: this is not a v2 server', false);
  const h = await fetch(new URL('/health', api), { signal: AbortSignal.timeout(20000) }).then((x) => x.json()).catch(() => ({}));
  check('deployed server reports solana-mainnet', h.chain === 'solana-mainnet', `chain=${h.chain} sha=${h.sha || h.build || '?'}`);
}

const failed = checks.filter((c) => c.required && !c.ok);
await mkdir(new URL('../docs/proof/', import.meta.url), { recursive: true });
await writeFile(new URL('../docs/proof/mainnet-check.json', import.meta.url),
  JSON.stringify({ ran: new Date().toISOString(), rpc: new URL(rpc).host, envSource: opt('--env') ? 'file (values not stored)' : 'process env', api: api || null, checks, ready: !failed.length }, null, 2) + '\n');
console.log(failed.length ? `NOT READY: ${failed.length} required check(s) failed -> docs/proof/mainnet-check.json` : 'READY -> docs/proof/mainnet-check.json');
process.exitCode = failed.length ? 1 : 0;
