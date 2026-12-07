#!/usr/bin/env node
// ============================================================
// tools/check.js - verificações automáticas do projeto
//
// Como correr (na pasta do projeto):
//   node tools/check.js
//
// Resultado:
//   ✗ ERRO  → algo que quebra uma regra do CLAUDE.md. O script sai com
//             código 1 (falha), por isso não se deve fazer merge assim.
//   ⚠ AVISO → algo para olhar com atenção, mas pode estar certo.
//
// Regra para acrescentar uma verificação aqui: só entra o que é
// mecânico e sem falsos alarmes. O que precisa de juízo ("isto é
// seguro?", "isto funciona bem no telemóvel?") fica para os agentes
// em .claude/agents/.
//
// Este ficheiro não é publicado no site (ver .vercelignore).
// ============================================================

const fs   = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

// Corre sempre a partir da raiz do projeto, venha de onde vier
process.chdir(path.join(__dirname, '..'));

const errors   = [];
const warnings = [];
const err  = (check, msg) => errors.push(`[${check}] ${msg}`);
const warn = (check, msg) => warnings.push(`[${check}] ${msg}`);

const read    = f => fs.readFileSync(f, 'utf8');
const jsFiles = fs.readdirSync('js').filter(f => f.endsWith('.js')).map(f => 'js/' + f);

// Percorre as linhas de um ficheiro: fn(linha, númeroDaLinha)
function eachLine(file, fn) {
  read(file).split(/\r?\n/).forEach((l, i) => fn(l, i + 1));
}

// ── 1. Sintaxe de todos os ficheiros JS ───────────────────────
// node --check só lê o ficheiro, não o executa
for (const f of jsFiles) {
  try { execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' }); }
  catch (e) { err('sintaxe', `${f}: ${String(e.stderr).split('\n').slice(0, 4).join(' ')}`); }
}

// ── 2. Traduções: EN, PT e KO com as mesmas chaves ────────────
// O i18n.js tem um objeto I18N = { en: {...}, pt: {...}, ko: {...} }.
// Lemos as chaves de cada bloco linha a linha (não executamos o ficheiro).
const i18nLines = read('js/i18n.js').split(/\r?\n/);
const starts = ['en', 'pt', 'ko'].map(k => i18nLines.findIndex(l => l.startsWith('  ' + k + ': {')));
const end    = i18nLines.findIndex((l, i) => i > starts[2] && l === '};');
const keyRe  = /^\s+([A-Za-z0-9_]+)\s*:/;
const blocks = starts.map((a, i) => {
  const map = new Map();   // chave → texto da linha
  i18nLines.slice(a + 1, i < 2 ? starts[i + 1] : end).forEach(l => {
    const m = l.match(keyRe);
    if (m) map.set(m[1], l);
  });
  return map;
});
const [en, pt, ko] = blocks;
for (const [name, b] of [['PT', pt], ['KO', ko]]) {
  for (const k of en.keys()) if (!b.has(k)) err('traduções', `chave "${k}" existe em EN mas falta em ${name}`);
  for (const k of b.keys())  if (!en.has(k)) err('traduções', `chave "${k}" existe em ${name} mas falta em EN`);
}

// Chaves usadas no código que não existem (aparecia o nome da chave no ecrã)
const used = new Map();   // chave → primeiro sítio onde é usada
const useRes = [
  /data-i18n(?:-html|-ph|-title)?="([a-z0-9_]+)"/g,
  /\bt\('([a-z0-9_]+)'\)/g,
];
for (const f of ['index.html', ...jsFiles]) {
  eachLine(f, (l, n) => {
    for (const re of useRes) for (const m of l.matchAll(re)) if (!used.has(m[1])) used.set(m[1], `${f}:${n}`);
  });
}
for (const [k, where] of used) if (!en.has(k)) err('traduções', `${where} usa a chave "${k}", que não existe no i18n.js`);

// "cues" não se usa na interface (o termo é "segments")
for (const [k, l] of en) if (/\bcues?\b/i.test(l.replace(keyRe, ''))) err('termos', `i18n "${k}" diz "cue(s)": usa "segments"`);

// ── 3. Popups do browser proibidos ────────────────────────────
// Usa siteAlert / siteConfirm / sitePrompt (app-router.js)
for (const f of jsFiles) {
  eachLine(f, (l, n) => {
    if (/^\s*\/\//.test(l)) return;   // comentário
    if (/(^|[^\w.$])(alert|confirm|prompt)\(/.test(l) || /window\.(alert|confirm|prompt)\(/.test(l))
      err('popups', `${f}:${n} usa alert/confirm/prompt do browser: usa siteAlert/siteConfirm/sitePrompt`);
  });
}

// ── 4. Nomes das cores mostrados sem tradução ─────────────────
// EFFECTS[id].name é o nome em português. Para mostrar: effectName(id).
// Exceções: effects.js (é onde o effectName vive), lab.js (página técnica
// em inglês) e mensagens do log de protocolo.
for (const f of jsFiles) {
  if (f === 'js/effects.js' || f === 'js/lab.js') continue;
  eachLine(f, (l, n) => {
    if (/EFFECTS\[[^\]]+\]\??\.name/.test(l) && !/\blog\(/.test(l))
      err('cores', `${f}:${n} mostra EFFECTS[...].name: usa effectName(id)`);
  });
}

// ── 5. Estado do Bluetooth ────────────────────────────────────
// data-i18n num [data-ble-text] apagava o "Ligado" ao mudar de língua
eachLine('index.html', (l, n) => {
  if (/data-ble-text/.test(l) && /data-i18n=/.test(l)) err('bluetooth', `index.html:${n} tem data-i18n num [data-ble-text]`);
});
// Mudar de vista recarregando a página desliga o lightstick: usa SPA.navigate
for (const f of jsFiles) {
  eachLine(f, (l, n) => {
    if (/^\s*\/\//.test(l)) return;
    if (/location\.(href\s*=|assign\(|replace\()\s*[`'"](\/|\?|#|index\.html|app\.html)/.test(l))
      err('bluetooth', `${f}:${n} recarrega a página (desliga o lightstick): usa SPA.navigate`);
  });
}

// ── 6. Funções apagadas que não podem voltar ──────────────────
// Lista vem da secção "DELETED" do CLAUDE.md
const banned = [
  'playerFades', 'renderFadeTrack', 'showFadePicker', 'hideFadePicker', 'confirmFade',
  'selectedFadeIdx', '_ctxIsFade', '_ctxFadeIdx', '_pendingFadeType', 'fadePickerOverlay',
  'fmtTime', '_escapeHtml', '_escHtml', '_esc', 'colorStrip', '_commExtractId', '_pvExtractId',
  '_pvEsc', '_extractVideoId', 'extractVid', '_tEsc', '_renderNavbarAuth',
];
const bannedRe = new RegExp('\\b(' + banned.join('|') + ')\\b');
for (const f of ['index.html', ...jsFiles]) {
  eachLine(f, (l, n) => {
    const m = l.match(bannedRe);
    if (m) err('apagado', `${f}:${n} usa "${m[1]}", que foi removido de propósito (ver CLAUDE.md)`);
  });
}
// escapeHtml e extractVideoId só existem no app-router.js
for (const f of jsFiles) {
  if (f === 'js/app-router.js') continue;
  eachLine(f, (l, n) => {
    if (/function\s+(escapeHtml|extractVideoId)\b/.test(l)) err('duplicado', `${f}:${n} redefine uma função que já existe no app-router.js`);
  });
}

// ── 7. Fins de linha CRLF ─────────────────────────────────────
// O projeto usa CRLF (Windows). Linhas só com LF aparecem como
// alteradas no git e estragam os scripts de patch.
const textFiles = ['index.html', 'CLAUDE.md', ...jsFiles,
  ...fs.readdirSync('css').filter(f => f.endsWith('.css')).map(f => 'css/' + f)];
for (const f of textFiles) {
  const lf = (read(f).match(/(?<!\r)\n/g) || []).length;
  if (lf) err('CRLF', `${f} tem ${lf} linha(s) só com LF`);
}

// ── 8. Avisos (para rever, não bloqueiam) ─────────────────────
// innerHTML com campos que costumam vir de utilizadores, sem escapeHtml
const userFields = /\$\{\s*([\w.?]+\.(?:title|name|message|text|displayName|userName|email|videoUrl))\s*\}/g;
for (const f of jsFiles) {
  if (f === 'js/lab.js' || f === 'js/i18n.js') continue;
  eachLine(f, (l, n) => {
    // log() e textContent escrevem texto simples: não precisam de escape
    if (/\blog\(|console\.|textContent/.test(l)) return;
    for (const m of l.matchAll(userFields)) warn('escape', `${f}:${n} \${${m[1]}} sem escapeHtml (confirma se o valor é seguro)`);
  });
}
// console.log esquecidos. Os que começam com uma etiqueta, como
// console.log("[LightStickWaves] ..."), são de propósito e não contam.
for (const f of jsFiles) {
  eachLine(f, (l, n) => { if (/^\s*console\.log\(\s*(?!["'`]\[)/.test(l)) warn('debug', `${f}:${n} console.log`); });
}

// ── Resultado ────────────────────────────────────────────────
for (const w of warnings) console.log('⚠ AVISO ' + w);
for (const e of errors)   console.log('✗ ERRO  ' + e);
console.log(`\n${errors.length} erro(s), ${warnings.length} aviso(s) · ${en.size} chaves de tradução por língua`);
if (!errors.length) console.log('✓ Tudo certo');
process.exit(errors.length ? 1 : 0);
