#!/usr/bin/env node
/**
 * Đóng gói bản Offline cho IT Support Tool:
 *   dist-offline/
 *   ├── IT_Tool.exe                 (nếu truyền --exe <path>)
 *   ├── README.txt
 *   └── offline_packages/
 *       ├── manifest.json
 *       └── <slug>.<installer_type> (đã tải & verify SHA-256 nếu có)
 *
 * Ví dụ:
 *   node scripts/build-offline.mjs --api http://localhost:3000/api/v1 --zip
 *   node scripts/build-offline.mjs --api https://api.example.com/api/v1 --bundles goi-van-phong --exe apps/client/src-tauri/target/release/IT_Tool.exe --zip
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { pipeline } from 'node:stream/promises';
import { Readable } from 'node:stream';

function parseArgs(argv) {
  const opts = {
    api: process.env.API_BASE_URL || 'http://localhost:3000/api/v1',
    out: 'dist-offline',
    bundles: '',
    exe: '',
    skipDownload: false,
    zip: false,
  };

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--api' && argv[i + 1]) opts.api = argv[++i];
    else if (arg === '--out' && argv[i + 1]) opts.out = argv[++i];
    else if (arg === '--bundles' && argv[i + 1]) opts.bundles = argv[++i];
    else if (arg === '--exe' && argv[i + 1]) opts.exe = argv[++i];
    else if (arg === '--skip-download') opts.skipDownload = true;
    else if (arg === '--zip') opts.zip = true;
    else if (arg === '--help' || arg === '-h') {
      console.log(`
Cách dùng:
  pnpm build:offline -- [options]

Tùy chọn:
  --api <url>         URL Backend API (mặc định: http://localhost:3000/api/v1)
  --out <dir>         Thư mục xuất bản offline (mặc định: dist-offline)
  --bundles <slugs>   Chỉ đóng gói các gói cài chỉ định (vd: goi-van-phong,goi-ke-toan)
  --exe <path>        Đường dẫn file IT_Tool.exe đã build để chép kèm vào gói
  --skip-download     Chỉ xuất manifest.json, không tải bộ cài
  --zip               Nén thư mục xuất thành file .zip
`);
      process.exit(0);
    }
  }

  opts.api = opts.api.replace(/\/+$/, '');
  return opts;
}

async function computeSha256(filePath) {
  const hash = crypto.createHash('sha256');
  await new Promise((resolve, reject) => {
    const stream = fs.createReadStream(filePath);
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('end', resolve);
    stream.on('error', reject);
  });
  return hash.digest('hex').toLowerCase();
}

async function downloadFile(url, destPath) {
  const tempPath = `${destPath}.part`;
  const res = await fetch(url, { redirect: 'follow' });
  if (!res.ok || !res.body) {
    throw new Error(`HTTP ${res.status} khi tải ${url}`);
  }
  const fileStream = fs.createWriteStream(tempPath);
  await pipeline(Readable.fromWeb(res.body), fileStream);
  fs.renameSync(tempPath, destPath);
}

function createZipArchive(sourceDir, zipPath) {
  if (fs.existsSync(zipPath)) {
    fs.unlinkSync(zipPath);
  }
  if (process.platform === 'win32') {
    execFileSync(
      'powershell.exe',
      [
        '-NoProfile',
        '-Command',
        `Compress-Archive -Path "${sourceDir}\\*" -DestinationPath "${zipPath}" -Force`,
      ],
      { stdio: 'inherit' }
    );
  } else {
    execFileSync('zip', ['-r', path.resolve(zipPath), '.'], {
      cwd: sourceDir,
      stdio: 'inherit',
    });
  }
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const outDir = path.resolve(opts.out);
  const packagesDir = path.join(outDir, 'offline_packages');

  fs.mkdirSync(packagesDir, { recursive: true });

  const manifestUrl = new URL(`${opts.api}/offline-manifest`);
  if (opts.bundles) {
    manifestUrl.searchParams.set('bundles', opts.bundles);
  }

  console.log(`[offline] Đang lấy manifest từ: ${manifestUrl.toString()}`);
  const manifestRes = await fetch(manifestUrl);
  if (!manifestRes.ok) {
    throw new Error(`Không thể lấy offline manifest (HTTP ${manifestRes.status})`);
  }
  const manifest = await manifestRes.json();

  const manifestPath = path.join(packagesDir, 'manifest.json');
  fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), 'utf8');
  console.log(
    `[offline] Đã ghi manifest.json (${manifest.softwares.length} phần mềm, ${manifest.bundles.length} gói cài).`
  );

  if (!opts.skipDownload) {
    for (const sw of manifest.softwares) {
      const localName = sw.local_filename || `${sw.slug}.${sw.installer_type}`;
      const destPath = path.join(packagesDir, localName);

      if (fs.existsSync(destPath) && sw.sha256) {
        const existingHash = await computeSha256(destPath);
        if (existingHash === sw.sha256.toLowerCase()) {
          console.log(`[skip] ${localName} (đã tồn tại & khớp SHA-256)`);
          continue;
        }
      }

      const downloadUrl = sw.is_private_repo
        ? `${opts.api}/softwares/${sw.id}/download`
        : sw.download_url;

      console.log(`[download] ${sw.name} -> offline_packages/${localName}`);
      await downloadFile(downloadUrl, destPath);

      if (sw.sha256) {
        const actualHash = await computeSha256(destPath);
        if (actualHash !== sw.sha256.toLowerCase()) {
          fs.unlinkSync(destPath);
          throw new Error(
            `Lệch SHA-256 cho ${sw.name} (expected ${sw.sha256}, got ${actualHash})`
          );
        }
        console.log(`  ✔ SHA-256 OK`);
      }
    }
  } else {
    console.log('[offline] Bỏ qua bước tải bộ cài (--skip-download).');
  }

  if (opts.exe) {
    const exeSource = path.resolve(opts.exe);
    if (!fs.existsSync(exeSource)) {
      throw new Error(`Không tìm thấy file executable: ${exeSource}`);
    }
    const exeDest = path.join(outDir, path.basename(exeSource));
    fs.copyFileSync(exeSource, exeDest);
    console.log(`[offline] Đã chép file chạy: ${path.basename(exeSource)}`);
  }

  const readmeContent = [
    'IT Support, Printer & Audio Fix Tool — Bản Offline',
    '==================================================',
    `Ngày đóng gói: ${new Date().toISOString()}`,
    `Số phần mềm : ${manifest.softwares.length}`,
    `Số gói cài  : ${manifest.bundles.length}`,
    '',
    'Hướng dẫn sử dụng:',
    '1. Giải nén (hoặc chép nguyên thư mục này) vào USB / máy trạm.',
    '2. Giữ nguyên thư mục "offline_packages" nằm cạnh file .exe.',
    '3. Chạy file .exe bằng quyền Administrator để sử dụng Offline Mode.',
    '',
  ].join('\n');
  fs.writeFileSync(path.join(outDir, 'README.txt'), readmeContent, 'utf8');

  if (opts.zip) {
    const zipPath = `${outDir}.zip`;
    console.log(`[offline] Đang nén thành ${zipPath}...`);
    createZipArchive(outDir, zipPath);
    console.log(`[offline] Hoàn tất file nén: ${zipPath}`);
  } else {
    console.log(`[offline] Hoàn tất đóng gói tại: ${outDir}`);
  }
}

main().catch((err) => {
  console.error('[offline] Lỗi:', err.message);
  process.exit(1);
});
