const { spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');

const root = path.resolve(__dirname, '..');
const buildDir = path.join(root, 'dist', 'chrome');
const archivePath = path.join(root, 'dist', 'whatsapp-crm-chrome.zip');

// O Chrome carrega a extensao direto da pasta descompactada, entao o pacote
// precisa ter o manifest.json na raiz. O manifest.firefox.json fica de fora:
// ele so existe para o build do Firefox.
const manifest = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
if (manifest.manifest_version !== 3) {
  throw new Error(`manifest.json inesperado: manifest_version ${manifest.manifest_version}`);
}

fs.rmSync(buildDir, { recursive: true, force: true });
fs.mkdirSync(buildDir, { recursive: true });
fs.mkdirSync(path.dirname(archivePath), { recursive: true });
fs.copyFileSync(path.join(root, 'manifest.json'), path.join(buildDir, 'manifest.json'));
fs.copyFileSync(path.join(root, 'LICENSE'), path.join(buildDir, 'LICENSE'));

const directories = ['assets', 'src'];
const archiveFiles = ['manifest.json', 'LICENSE'];

function copyTree(relative) {
  const source = path.join(root, relative);
  for (const entry of fs.readdirSync(source, { withFileTypes: true })) {
    const childRelative = path.join(relative, entry.name);
    const childSource = path.join(root, childRelative);
    const childDestination = path.join(buildDir, childRelative);
    if (entry.isDirectory()) {
      fs.mkdirSync(childDestination, { recursive: true });
      copyTree(childRelative);
      continue;
    }
    if (!entry.isFile()) continue;
    fs.mkdirSync(path.dirname(childDestination), { recursive: true });
    fs.copyFileSync(childSource, childDestination);
    archiveFiles.push(childRelative.split(path.sep).join('/'));
  }
}

for (const directory of directories) copyTree(directory);

// Todo script referenciado pelas paginas precisa entrar no pacote, senao a
// extensao carrega no Chrome com painel quebrado.
for (const page of ['src/pages/popup.html', 'src/pages/sidepanel.html', 'src/pages/privacy.html']) {
  const html = fs.readFileSync(path.join(root, page), 'utf8');
  for (const match of html.matchAll(/(?:href|src)="([^"]+)"/g)) {
    const reference = match[1];
    if (/^(?:https?:|mailto:|#)/i.test(reference)) continue;
    const absolute = path.resolve(path.dirname(path.join(root, page)), reference);
    if (!fs.existsSync(absolute)) throw new Error(`Referência quebrada em ${page}: ${reference}`);
    const relative = path.relative(root, absolute).split(path.sep).join('/');
    if (!archiveFiles.includes(relative)) {
      throw new Error(`scripts/package-chrome.js não copiou ${relative} para o pacote`);
    }
  }
}

fs.rmSync(archivePath, { force: true });
const archive = spawnSync(
  'zip',
  ['-X', '-q', '-r', archivePath, ...archiveFiles],
  { cwd: buildDir, encoding: 'utf8' }
);
if (archive.error) throw archive.error;
if (archive.status !== 0) throw new Error(archive.stderr || 'Falha ao criar o ZIP Chrome');

const verification = spawnSync('zip', ['-T', archivePath], { encoding: 'utf8' });
if (verification.error) throw verification.error;
if (verification.status !== 0) throw new Error(verification.stderr || 'O ZIP gerado não passou na verificação');

console.log(`Pacote Chrome criado e verificado: ${path.relative(root, archivePath)}`);
