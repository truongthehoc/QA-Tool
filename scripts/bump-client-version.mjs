#!/usr/bin/env node
/**
 * Tăng đồng bộ version của Desktop Client ở cả 3 file:
 *   - apps/client/package.json
 *   - apps/client/src-tauri/tauri.conf.json
 *   - apps/client/src-tauri/Cargo.toml
 *
 * Ví dụ:
 *   pnpm bump:client patch   (0.3.10 -> 0.3.11)
 *   pnpm bump:client minor   (0.3.10 -> 0.4.0)
 *   pnpm bump:client major   (0.3.10 -> 1.0.0)
 *   pnpm bump:client 0.4.2
 */
import fs from 'node:fs';
import path from 'node:path';

const arg = process.argv[2];
if (!arg) {
  console.error('Cách dùng: pnpm bump:client <patch|minor|major|x.y.z>');
  process.exit(1);
}

const root = process.cwd();
const tauriConfPath = path.join(root, 'apps/client/src-tauri/tauri.conf.json');
const pkgPath = path.join(root, 'apps/client/package.json');
const cargoPath = path.join(root, 'apps/client/src-tauri/Cargo.toml');

const tauriConf = JSON.parse(fs.readFileSync(tauriConfPath, 'utf8'));
const current = tauriConf.version;

function computeNext(cur, input) {
  if (/^\d+\.\d+\.\d+$/.test(input)) return input;
  const parts = cur.split('.').map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    throw new Error(`Version hiện tại không hợp lệ: ${cur}`);
  }
  if (input === 'patch') return `${parts[0]}.${parts[1]}.${parts[2] + 1}`;
  if (input === 'minor') return `${parts[0]}.${parts[1] + 1}.0`;
  if (input === 'major') return `${parts[0] + 1}.0.0`;
  throw new Error(`Đối số không hợp lệ: ${input} (chọn patch | minor | major | x.y.z)`);
}

const next = computeNext(current, arg);

tauriConf.version = next;
fs.writeFileSync(tauriConfPath, `${JSON.stringify(tauriConf, null, 2)}\n`, 'utf8');

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
pkg.version = next;
fs.writeFileSync(pkgPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');

const cargo = fs.readFileSync(cargoPath, 'utf8');
const updatedCargo = cargo.replace(/^version\s*=\s*"[^"]+"/m, `version = "${next}"`);
fs.writeFileSync(cargoPath, updatedCargo, 'utf8');

console.log(`Đã cập nhật version Desktop Client: ${current} -> ${next}`);
console.log(`Tiếp theo chỉ cần commit & push lên main — GitHub Actions sẽ tự build & phát hành v${next}.`);
