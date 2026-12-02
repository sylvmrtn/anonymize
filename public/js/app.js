import { analyze, restore, GROUPS, norm } from './detect.js';
import { extractText } from './extract.js';

const $ = (id) => document.getElementById(id);
const els = {
  input: $('input'), output: $('output'), summary: $('summary'), filters: $('filters'),
  copyOut: $('copy-out'), clear: $('clear'), file: $('file'), drop: $('drop'),
  progress: $('progress'), progressLabel: $('progress-label'), progressPct: $('progress-pct'), progressBar: $('progress-bar'),
  error: $('error'), always: $('always'), never: $('never'),
  reply: $('reply'), restored: $('restored'), restoreSummary: $('restore-summary'), restoreHint: $('restore-hint'),
  copyRestored: $('copy-restored'), mapping: $('mapping'), mapCount: $('map-count'), mapCount2: $('map-count-2'),
  maskSel: $('mask-sel'), toast: $('toast'),
};

const state = {
  enabled: new Set(GROUPS.filter((g) => g.on).map((g) => g.id)),
  kept: new Set(),
  result: null,
  busy: false,
};

const outputEmpty = els.output.innerHTML;
const restoredEmpty = els.restored.innerHTML;
const NEVER_KEY = 'anonymiseur.jamais';

try { els.never.value = localStorage.getItem(NEVER_KEY) || ''; } catch { /* stockage indisponible */ }

const lines = (v) => v.split('\n').map((s) => s.trim()).filter(Boolean);
const plural = (n, one, many) => `${n} ${n > 1 ? many : one}`;

// ---------- Anonymisation ----------

function run() {
  const text = els.input.value;
  if (!text.trim()) {
    state.result = null;
    els.output.innerHTML = outputEmpty;
    els.summary.textContent = '';
    els.filters.replaceChildren();
    els.copyOut.disabled = true;
    updateMapping();
    return;
  }
  const opts = { always: lines(els.always.value), never: lines(els.never.value), kept: state.kept };
  const res = analyze(text, { ...opts, enabled: state.enabled });
  const all = analyze(text, { ...opts, enabled: new Set(GROUPS.map((g) => g.id)) });
  state.result = res;

  const frag = document.createDocumentFragment();
  let pos = 0;
  for (const s of res.spans) {
    if (s.start > pos) frag.append(text.slice(pos, s.start));
    const b = document.createElement('button');
    b.type = 'button';
    b.className = `tag t-${s.group}${s.kept ? ' kept' : ''}`;
    b.dataset.value = s.value;
    b.textContent = s.kept ? s.value : s.label;
    b.dataset.orig = s.kept ? `Laissé visible · cliquer pour masquer à nouveau` : `${s.value} · cliquer pour laisser visible`;
    b.setAttribute('aria-label', s.kept ? `${s.value}, laissé visible. Masquer à nouveau` : `${s.label} : ${s.value}. Laisser visible`);
    frag.append(b);
    pos = s.end;
  }
  if (pos < text.length) frag.append(text.slice(pos));
  els.output.replaceChildren(frag);

  const masked = res.spans.filter((s) => !s.kept).length;
  const distinct = res.mapping.size;
  els.summary.textContent = masked
    ? `${plural(masked, 'élément masqué', 'éléments masqués')} · ${plural(distinct, 'étiquette', 'étiquettes')}`
    : 'Aucune donnée détectée. Relisez le texte et sélectionnez ce qui doit être masqué.';
  els.copyOut.disabled = false;

  // filtres par famille de données
  const counts = {};
  for (const s of all.spans) counts[s.group] = (counts[s.group] || 0) + 1;
  els.filters.replaceChildren(...GROUPS.filter((g) => counts[g.id]).map((g) => {
    const c = document.createElement('button');
    c.type = 'button';
    c.className = `chip t-${g.id}`;
    c.dataset.group = g.id;
    c.setAttribute('aria-pressed', String(state.enabled.has(g.id)));
    c.title = state.enabled.has(g.id) ? `Ne plus masquer : ${g.label.toLowerCase()}` : `Masquer : ${g.label.toLowerCase()}`;
    c.innerHTML = `<span class="dot"></span>${g.label} <span class="n">${counts[g.id]}</span>`;
    return c;
  }));
  updateMapping();
}

let timer;
const schedule = () => { clearTimeout(timer); timer = setTimeout(run, 120); };

els.input.addEventListener('input', schedule);
els.always.addEventListener('input', schedule);
els.never.addEventListener('input', () => {
  try { localStorage.setItem(NEVER_KEY, els.never.value); } catch { /* stockage indisponible */ }
  schedule();
});

els.output.addEventListener('click', (e) => {
  const tag = e.target.closest('.tag');
  if (!tag || tag.classList.contains('demo')) return;
  const key = norm(tag.dataset.value);
  if (state.kept.has(key)) state.kept.delete(key); else state.kept.add(key);
  run();
});

els.filters.addEventListener('click', (e) => {
  const chip = e.target.closest('.chip');
  if (!chip) return;
  const g = chip.dataset.group;
  if (state.enabled.has(g)) state.enabled.delete(g); else state.enabled.add(g);
  run();
  els.filters.querySelector(`[data-group="${g}"]`)?.focus();
});

// Masquer une sélection
function selectionInOutput() {
  const sel = window.getSelection();
  if (!sel || sel.isCollapsed || !sel.rangeCount) return null;
  const range = sel.getRangeAt(0);
  if (!els.output.contains(range.commonAncestorContainer)) return null;
  const frag = range.cloneContents();
  if (frag.querySelector && frag.querySelector('.tag:not(.kept)')) return null;
  const text = sel.toString().replace(/\s+/g, ' ').trim();
  if (text.length < 2 || text.length > 120 || !state.result) return null;
  return { text, rect: range.getBoundingClientRect() };
}
function updateMaskButton() {
  const s = selectionInOutput();
  if (!s) { els.maskSel.hidden = true; return; }
  els.maskSel.hidden = false;
  els.maskSel.dataset.text = s.text;
  els.maskSel.lastChild.textContent = ` Masquer « ${s.text.length > 28 ? s.text.slice(0, 27) + '…' : s.text} »`;
  const bw = els.maskSel.offsetWidth;
  const left = Math.min(Math.max(8, s.rect.left + s.rect.width / 2 - bw / 2 + scrollX), document.documentElement.clientWidth - bw - 8 + scrollX);
  els.maskSel.style.left = `${left}px`;
  els.maskSel.style.top = `${s.rect.top + scrollY - 40}px`;
}
document.addEventListener('selectionchange', () => requestAnimationFrame(updateMaskButton));
els.maskSel.addEventListener('mousedown', (e) => e.preventDefault());
els.maskSel.addEventListener('click', () => {
  const t = els.maskSel.dataset.text;
  if (!t) return;
  state.kept.delete(norm(t));
  const current = lines(els.always.value);
  if (!current.some((x) => norm(x) === norm(t))) els.always.value = [...current, t].join('\n');
  els.maskSel.hidden = true;
  window.getSelection()?.removeAllRanges();
  run();
  toast(`« ${t} » sera masqué partout dans le texte.`);
});

// ---------- Fichiers ----------

function showProgress(st) {
  els.progress.hidden = false;
  const hasPct = typeof st.progress === 'number';
  els.progress.classList.toggle('indeterminate', !hasPct);
  els.progressLabel.textContent = st.page ? `${st.step} · page ${st.page} sur ${st.pages}` : st.step;
  els.progressPct.textContent = hasPct ? `${Math.round(st.progress * 100)} %` : '';
  els.progressBar.style.width = hasPct ? `${Math.round(st.progress * 100)}%` : '';
}

async function handleFile(file) {
  if (!file || state.busy) return;
  state.busy = true;
  els.error.hidden = true;
  els.input.disabled = true;
  showProgress({ step: /pdf/i.test(file.type + file.name) ? 'Ouverture du PDF' : 'Préparation de la lecture (plus long la première fois)' });
  try {
    const { text, method } = await extractText(file, showProgress);
    if (!text.trim()) throw new Error('Aucun texte lisible n’a été trouvé dans ce fichier. Essayez une image plus nette ou collez le texte.');
    els.input.value = text;
    state.kept.clear();
    run();
    toast(`Texte extrait de « ${file.name} » (${method}). Vérifiez la lecture avant de copier.`);
  } catch (err) {
    els.error.textContent = err.message || 'La lecture du fichier a échoué.';
    els.error.hidden = false;
  } finally {
    state.busy = false;
    els.input.disabled = false;
    els.progress.hidden = true;
    els.file.value = '';
  }
}

els.file.addEventListener('change', () => handleFile(els.file.files[0]));

let dragDepth = 0;
document.addEventListener('dragenter', (e) => {
  if (![...(e.dataTransfer?.types || [])].includes('Files')) return;
  e.preventDefault();
  dragDepth++;
  els.drop.classList.add('over');
});
document.addEventListener('dragleave', () => { if (--dragDepth <= 0) { dragDepth = 0; els.drop.classList.remove('over'); } });
document.addEventListener('dragover', (e) => { if ([...(e.dataTransfer?.types || [])].includes('Files')) e.preventDefault(); });
document.addEventListener('drop', (e) => {
  if (!e.dataTransfer?.files?.length) return;
  e.preventDefault();
  dragDepth = 0;
  els.drop.classList.remove('over');
  selectTab('anon');
  handleFile(e.dataTransfer.files[0]);
});
els.input.addEventListener('paste', (e) => {
  const item = [...(e.clipboardData?.items || [])].find((i) => i.kind === 'file');
  if (item) { e.preventDefault(); handleFile(item.getAsFile()); }
});

els.clear.addEventListener('click', () => {
  els.input.value = '';
  els.always.value = '';
  els.reply.value = '';
  state.kept.clear();
  els.error.hidden = true;
  run();
  runRestore();
  els.input.focus();
  toast('Texte, résultat et table de correspondance effacés.');
});

// ---------- Copie ----------

async function copy(text, btn) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const t = document.createElement('textarea');
    t.value = text; document.body.append(t); t.select();
    document.execCommand('copy'); t.remove();
  }
  const label = btn.querySelector('span');
  const use = btn.querySelector('use');
  btn.classList.add('done');
  label.textContent = 'Copié';
  use.setAttribute('href', '#i-check');
  setTimeout(() => { btn.classList.remove('done'); label.textContent = 'Copier'; use.setAttribute('href', '#i-copy'); }, 1800);
}
els.copyOut.addEventListener('click', () => state.result && copy(state.result.output, els.copyOut));

// ---------- Rétablissement ----------

function updateMapping() {
  const map = state.result?.mapping || new Map();
  els.mapCount.hidden = !map.size;
  els.mapCount.textContent = map.size;
  els.mapCount2.textContent = map.size;
  const groupOf = new Map((state.result?.spans || []).map((s) => [s.label, s.group]));
  els.mapping.replaceChildren(...[...map].map(([label, value]) => {
    const tr = document.createElement('tr');
    const a = document.createElement('td');
    const tag = document.createElement('span');
    tag.className = `tag t-${groupOf.get(label) || 'perso'}`;
    tag.textContent = label;
    a.append(tag);
    const b = document.createElement('td');
    b.textContent = value;
    tr.append(a, b);
    return tr;
  }));
  if (!map.size) {
    const tr = document.createElement('tr');
    const td = document.createElement('td');
    td.colSpan = 2;
    td.textContent = 'Vide pour l’instant.';
    tr.append(td);
    els.mapping.append(tr);
  }
  runRestore();
}

function runRestore() {
  const text = els.reply.value;
  const map = state.result?.mapping;
  els.restoreHint.textContent = map?.size ? '' :
    'Anonymisez d’abord un document à l’étape 1 : la table de correspondance n’existe que dans cet onglet.';
  if (!text.trim()) {
    els.restored.innerHTML = restoredEmpty;
    els.restoreSummary.textContent = '';
    els.copyRestored.disabled = true;
    return;
  }
  const res = restore(text, map);
  const frag = document.createDocumentFragment();
  for (const p of res.parts) {
    if (p.label) {
      const m = document.createElement('mark');
      m.className = 'restored-value';
      m.title = p.label;
      m.textContent = p.text;
      frag.append(m);
    } else frag.append(p.text);
  }
  els.restored.replaceChildren(frag);
  const unknown = [...new Set([...res.output.matchAll(/\[([A-Z][A-Z_]*_\d+)\]/g)].map((m) => m[1]))];
  let msg = res.count ? `${plural(res.count, 'donnée remise en place', 'données remises en place')}` : 'Aucune étiquette trouvée dans la réponse.';
  if (unknown.length) msg += ` · étiquettes inconnues : ${unknown.join(', ')}`;
  els.restoreSummary.textContent = msg;
  els.copyRestored.disabled = false;
  state.restored = res.output;
}
els.reply.addEventListener('input', runRestore);
els.copyRestored.addEventListener('click', () => copy(state.restored || '', els.copyRestored));

// ---------- Onglets ----------

const tabs = [$('tab-anon'), $('tab-restore')];
function selectTab(which) {
  for (const t of tabs) {
    const on = t.id === `tab-${which}`;
    t.setAttribute('aria-selected', String(on));
    t.tabIndex = on ? 0 : -1;
    $(t.getAttribute('aria-controls')).hidden = !on;
  }
}
tabs.forEach((t, i) => {
  t.addEventListener('click', () => selectTab(t.id.slice(4)));
  t.addEventListener('keydown', (e) => {
    if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
    const next = tabs[(i + (e.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length];
    next.focus();
    selectTab(next.id.slice(4));
  });
});

// ---------- Divers ----------

let toastTimer;
function toast(msg) {
  els.toast.textContent = msg;
  els.toast.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { els.toast.hidden = true; }, 3200);
}

window.addEventListener('beforeunload', (e) => {
  if (state.result?.mapping.size && els.reply.value.trim() === '' ) { e.preventDefault(); e.returnValue = ''; }
});

run();
