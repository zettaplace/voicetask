import fs from 'node:fs';
import path from 'node:path';

const distDir = path.resolve(process.cwd(), 'dist');
const publicDir = path.resolve(process.cwd(), 'public');
const indexPath = path.join(distDir, 'index.html');

if (!fs.existsSync(indexPath)) {
  console.error('[postbuild-web] dist/index.html が見つかりません');
  process.exit(1);
}

// public/ 配下の PWA ファイル（manifest.json, icon-*.png）を確実に dist/ へ配置
if (fs.existsSync(publicDir)) {
  for (const file of fs.readdirSync(publicDir)) {
    const src = path.join(publicDir, file);
    const dst = path.join(distDir, file);
    if (fs.statSync(src).isFile()) {
      fs.copyFileSync(src, dst);
    }
  }
}

let html = fs.readFileSync(indexPath, 'utf8');

// 言語を日本語に、viewport に viewport-fit=cover を追加
html = html.replace('<html lang="en">', '<html lang="ja">');
html = html.replace(
  'content="width=device-width, initial-scale=1, shrink-to-fit=no"',
  'content="width=device-width, initial-scale=1, viewport-fit=cover, shrink-to-fit=no"'
);

// PWA 用メタタグと manifest リンクを <head> へ注入（重複防止）
if (!html.includes('rel="manifest"')) {
  const pwaTags = [
    '    <link rel="manifest" href="/manifest.json" />',
    '    <meta name="theme-color" content="#0284C7" />',
    '    <meta name="mobile-web-app-capable" content="yes" />',
    '    <meta name="apple-mobile-web-app-capable" content="yes" />',
    '    <meta name="apple-mobile-web-app-status-bar-style" content="default" />',
    '    <meta name="apple-mobile-web-app-title" content="VoiceTask" />',
    '    <link rel="apple-touch-icon" href="/icon-512.png" />',
  ].join('\n');

  html = html.replace('</title>', `</title>\n${pwaTags}`);
}

fs.writeFileSync(indexPath, html, 'utf8');
console.log('[postbuild-web] PWA メタタグとマニフェストの組み込みが完了しました');
