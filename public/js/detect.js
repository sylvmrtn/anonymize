// Moteur de détection et de pseudonymisation. Aucun accès réseau, aucun stockage.
import { PRENOMS } from './prenoms.js';

export const GROUPS = [
  { id: 'personne',   label: 'Personnes',       on: true },
  { id: 'contact',    label: 'E-mails et téléphones', on: true },
  { id: 'adresse',    label: 'Adresses',        on: true },
  { id: 'identifiant', label: 'NIR, IBAN, SIRET, plaques', on: true },
  { id: 'naissance',  label: 'Dates de naissance', on: true },
  { id: 'entreprise', label: 'Entreprises',     on: true },
  { id: 'montant',    label: 'Montants',        on: true },
  { id: 'date',       label: 'Autres dates',    on: false },
  { id: 'perso',      label: 'Termes ajoutés',  on: true },
];

// type -> [préfixe d'étiquette, groupe, priorité]
const TYPES = {
  EMAIL:          ['EMAIL', 'contact', 100],
  IBAN:           ['IBAN', 'identifiant', 95],
  NIR:            ['NIR', 'identifiant', 94],
  TVA:            ['TVA', 'identifiant', 93],
  SIRET:          ['SIRET', 'identifiant', 92],
  BIC:            ['BIC', 'identifiant', 91],
  TEL:            ['TEL', 'contact', 90],
  PLAQUE:         ['IMMAT', 'identifiant', 88],
  DATE_NAISSANCE: ['DATE_NAISSANCE', 'naissance', 87],
  PERSO:          ['MASQUE', 'perso', 86],
  MONTANT:        ['MONTANT', 'montant', 80],
  ADRESSE:        ['ADRESSE', 'adresse', 70],
  VILLE:          ['CP_VILLE', 'adresse', 69],
  ENTREPRISE:     ['ENTREPRISE', 'entreprise', 60],
  PERSONNE:       ['NOM', 'personne', 50],
  DATE:           ['DATE', 'date', 40],
};

export const typeGroup = (t) => TYPES[t][1];

export function norm(s) {
  return s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, ' ').trim();
}
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Prénoms qui sont aussi des mots courants : on ne les masque qu'avec un nom ou une civilité.
const AMBIGUS = new Set(('rose pierre marine olive france prudence constance ange aime aimee clement victoire blanche avril ' +
  'violette capucine jade perle ambre celeste claire fleur lune ocean noel aurore iris lilas fidele modeste desire ' +
  'alpha eden lou mai juin hiver ete printemps automne prince roi reine saint sainte grace joy love will bill ' +
  'florence lourdes germain lorraine vienne paris mercedes bonne sage loyal parfait juste ' +
  'marie-claire chance colombe dauphine') .split(' '));

// Mots en majuscule initiale qui ne sont jamais des noms dans un courrier.
const STOP = new Set(('le la les l de du des d un une au aux et ou en a à objet ref réf référence madame monsieur mademoiselle ' +
  'mme mlle m mr me maître maitre dr docteur pr professeur cher chère chers bonjour bonsoir merci cordialement ' +
  'salutations veuillez je nous vous il elle ils elles on ce cette ces mon ma mes ton ta votre vos notre nos leur leurs ' +
  'lundi mardi mercredi jeudi vendredi samedi dimanche janvier février mars avril mai juin juillet août septembre ' +
  'octobre novembre décembre tel tél téléphone mobile portable fax email e-mail mail courriel adresse contrat police ' +
  'sinistre dossier assuré assurée assurance client cliente pièce pièces jointe jointes ps nb dans pour par sur sous avec sans ' +
  'suite selon concernant après avant depuis si mais donc car comme tout tous toute toutes service direction ' +
  'france europe paris lyon marseille rue avenue boulevard place chemin page cedex sa sas sarl').split(' ').map(norm));

const CIVILITE = String.raw`(?:M\.|Mr\.?|MM\.|Mme\.?|Mmes|Mlle\.?|Monsieur|Madame|Mademoiselle|Maître|Maitre|Me|Dr\.?|Docteur|Pr\.?|Professeur)`;
const NAMEWORD = String.raw`(?:\p{Lu}[\p{Ll}\p{Lu}'’]*(?:-\p{Lu}[\p{Ll}\p{Lu}'’]*)*)`;
const PARTICLE = String.raw`(?:de|du|des|d['’]|van|von|der|den|le|la|di|da|dos|ben|el|al)`;
const SP = String.raw`[ \t ]+`;

const MOIS = 'janvier|février|fevrier|mars|avril|mai|juin|juillet|août|aout|septembre|octobre|novembre|décembre|decembre';
const DATE_RE = String.raw`(?:\d{1,2}[\/.\-]\d{1,2}[\/.\-](?:\d{4}|\d{2})|(?:1er|\d{1,2})${SP}(?:${MOIS})${SP}\d{4})`;

function luhn(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = +digits[digits.length - 1 - i];
    if (i % 2) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

function ibanValid(raw) {
  const s = raw.replace(/\s/g, '').toUpperCase();
  if (s.length < 15 || s.length > 34) return false;
  const r = (s.slice(4) + s.slice(0, 4)).replace(/[A-Z]/g, (c) => c.charCodeAt(0) - 55);
  let m = 0;
  for (const ch of r) m = (m * 10 + +ch) % 97;
  return m === 1;
}

function isPrenom(word) {
  return word.split('-').every((p) => PRENOMS.has(norm(p)));
}
function isNameWord(word) {
  const n = norm(word);
  return word.length >= 2 && !STOP.has(n) && !/\d/.test(word);
}

// ---------- Collecte des candidats ----------

function collect(text, opts) {
  const out = [];
  const add = (start, end, type, extra) => {
    // retire la ponctuation finale
    let value = text.slice(start, end);
    const trimmed = value.replace(/[\s,.;:]+$/u, '');
    end -= value.length - trimmed.length;
    if (end > start) out.push({ start, end, type, value: text.slice(start, end), ...extra });
  };
  const scan = (re, fn) => {
    re.lastIndex = 0;
    let m;
    while ((m = re.exec(text))) {
      fn(m);
      if (m[0].length === 0) re.lastIndex++;
    }
  };
  const before = (idx, n = 30) => text.slice(Math.max(0, idx - n), idx).toLowerCase();

  // E-mails
  scan(/[\p{L}\d._%+-]+@[\p{L}\d.-]+\.[\p{L}]{2,}/gu, (m) => add(m.index, m.index + m[0].length, 'EMAIL'));

  // IBAN (validé par clé, ou FR de longueur correcte)
  scan(/\b[A-Z]{2}\d{2}(?:[  ]?[A-Z0-9]{4}){2,7}(?:[  ]?[A-Z0-9]{1,3})?\b/g, (m) => {
    const compact = m[0].replace(/\s/g, '');
    if (ibanValid(m[0]) || (/^FR/.test(compact) && compact.length === 27)) add(m.index, m.index + m[0].length, 'IBAN');
  });
  // BIC (avec contexte)
  scan(/\b(?:BIC|SWIFT)\b[\s:]*([A-Z]{6}[A-Z0-9]{2}(?:[A-Z0-9]{3})?)\b/g, (m) => {
    const s = m.index + m[0].length - m[1].length;
    add(s, s + m[1].length, 'BIC');
  });

  // NIR (n° de sécurité sociale)
  scan(/\b[12][ .]?\d{2}[ .]?(?:0[1-9]|1[0-2]|[2-9]\d)[ .]?(?:\d{2}|2[AB])[ .]?\d{3}[ .]?\d{3}(?:[ .]?\d{2})?\b/g,
    (m) => add(m.index, m.index + m[0].length, 'NIR'));

  // TVA intracommunautaire
  scan(/\bFR[ ]?[0-9A-Z]{2}[ ]?\d{3}[ ]?\d{3}[ ]?\d{3}\b/g, (m) => add(m.index, m.index + m[0].length, 'TVA'));

  // SIREN / SIRET
  scan(/\b\d{3}[ . ]?\d{3}[ . ]?\d{3}(?:[ . ]?\d{5})?\b/g, (m) => {
    const digits = m[0].replace(/\D/g, '');
    const ctx = /sir[ée]n|siret|rcs|immatricul/.test(before(m.index, 40));
    const spaced = /^\d{3}[ . ]\d{3}[ . ]\d{3}/.test(m[0]);
    if ((digits.length === 9 || digits.length === 14) && luhn(digits) && (ctx || spaced)) add(m.index, m.index + m[0].length, 'SIRET');
    else if (ctx && (digits.length === 9 || digits.length === 14)) add(m.index, m.index + m[0].length, 'SIRET');
  });

  // Téléphones
  scan(/(?:(?:\+|00)33[ .\- ]?(?:\(0\)[ .\- ]?)?|\b0)[1-9](?:[ .\- ]?\d{2}){4}\b/g,
    (m) => add(m.index, m.index + m[0].length, 'TEL'));
  scan(/(?:\+|\b00)(?!33)\d{1,3}[ .\- ]?\(?\d{1,4}\)?(?:[ .\- ]?\d{2,4}){2,4}\b/g,
    (m) => add(m.index, m.index + m[0].length, 'TEL'));

  // Plaques d'immatriculation (SIV toujours, FNI avec contexte)
  scan(/\b[A-HJ-NP-TV-Z]{2}[- ]?\d{3}[- ]?[A-HJ-NP-TV-Z]{2}\b/g, (m) => add(m.index, m.index + m[0].length, 'PLAQUE'));
  scan(/\b\d{1,4}[ -]?[A-Z]{2,3}[ -]?(?:\d{2}|2[AB]|97\d)\b/g, (m) => {
    if (/immatricul|plaque|v[ée]hicule|voiture/.test(before(m.index, 40))) add(m.index, m.index + m[0].length, 'PLAQUE');
  });

  // Dates : de naissance (contexte) ou autres
  scan(new RegExp(DATE_RE, 'giu'), (m) => {
    const ctx = /(?:n[ée]e?|n[ée]\(e\)|naissance|ddn)(?![\p{L}])[\s:,]*(?:le)?[\s:]*$/u.test(before(m.index, 40));
    add(m.index, m.index + m[0].length, ctx ? 'DATE_NAISSANCE' : 'DATE');
  });

  // Montants
  scan(/(?:€|EUR)[  ]?\d{1,3}(?:[  . ]\d{3})*(?:,\d{1,2})?|\b\d{1,3}(?:[  . ]\d{3})*(?:,\d{1,2})?[   ]?(?:€|euros?\b|EUR\b|k€|M€)|\b\d+(?:,\d{1,2})?[   ]?(?:€|euros?\b|EUR\b|k€|M€)/giu,
    (m) => add(m.index, m.index + m[0].length, 'MONTANT'));

  // Adresses : numéro + type de voie + nom de voie
  const VOIE = String.raw`(?:rue|avenue|av\.?|boulevard|bd|bld|chemin|ch\.|impasse|imp\.?|all[ée]e|place|pl\.|route|rte|quai|cours|square|sq\.|passage|faubourg|fbg|esplanade|voie|sentier|r[ée]sidence|lotissement|hameau|lieu[- ]dit|cit[ée]|parvis|rond[- ]point|promenade|traverse|mont[ée]e|villa|zac|za|zi|domaine|clos|chauss[ée]e|carrefour|venelle|ruelle)`;
  const STREET = new RegExp(String.raw`\b\d{1,4}(?:[  ]?(?:bis|ter|quater|[A-Da-d]))?,?[  ]+${VOIE}(?:[ \t ]+(?:[\p{L}\d'’.\-]+))*`, 'giu');
  scan(STREET, (m) => {
    // garde au plus 7 mots après le type de voie, coupe aux mots en minuscule finaux
    const words = m[0].split(/([ \t ]+)/);
    let keep = [];
    let count = 0;
    for (let i = 0; i < words.length; i++) {
      keep.push(words[i]);
      if (!/^\s+$/.test(words[i])) count++;
      if (count >= 10) break;
    }
    let s = keep.join('');
    // coupe avant un code postal
    const cp = s.slice(4).search(/[ \t\u00a0]\d{5}\b|[ \t\u00a0]\d{2}[ \u00a0]\d{3}\b/);
    if (cp >= 0) s = s.slice(0, cp + 4);
    // coupe à la première ponctuation forte
    const cut = s.search(/[,;:()]/);
    if (cut > 0) s = s.slice(0, cut);
    // retire les mots de liaison/verbes finaux en minuscule
    const toks = s.split(/(?<=\S)(?=[ \t ])|(?<=[ \t ])(?=\S)/);
    while (toks.length > 3) {
      const last = toks[toks.length - 1];
      if (/^\s+$/.test(last)) { toks.pop(); continue; }
      if (/^\p{Ll}/u.test(last) && !/^(rue|avenue|bd|boulevard|chemin)$/i.test(last)) { toks.pop(); continue; }
      break;
    }
    s = toks.join('').replace(/\s+$/, '');
    add(m.index, m.index + s.length, 'ADRESSE');
  });
  scan(/\b(?:BP|CS|TSA|Bo[îi]te postale)[  ]?\d{1,6}\b/gu, (m) => add(m.index, m.index + m[0].length, 'ADRESSE'));
  scan(/\b(?:b[âa]t(?:iment)?\.?|appartement|appt\.?|apt\.?|[ée]tage|escalier|esc\.)[  ]?[\dA-Z]{1,4}\b/giu,
    (m) => add(m.index, m.index + m[0].length, 'ADRESSE'));

  // Code postal + ville
  scan(new RegExp(String.raw`\b(?:\d{5}|\d{2}[  ]\d{3})[  ]+\p{Lu}[\p{L}'’\-]*(?:[  \-]+(?:\p{Lu}[\p{L}'’\-]*|sur|sous|en|le|la|les|de|du|des|l[èe]s|lez|aux?|et))*(?:[  ]+CEDEX)?(?:(?<=CEDEX)[  ]?\d{1,2}\b)?`, 'gu'),
    (m) => {
      if (/euros?$/i.test(m[0])) return;
      let s = m[0].replace(/(?:[  \-]+(?:sur|sous|en|le|la|les|de|du|des|l[èe]s|lez|aux?|et))+$/u, '');
      add(m.index, m.index + s.length, 'VILLE');
    });

  // Entreprises : forme juridique ou mot déclencheur
  const FORME = String.raw`(?:SARL|SASU|SAS|SA|EURL|SCI|SNC|SCP|SELARL|SELAS|SCOP|SCM|GIE|EIRL|EI|SEM)`;
  const NW = String.raw`(?:[\p{Lu}\d][\p{L}\d&'’.\-]*)`;
  scan(new RegExp(String.raw`(?:(?:Soci[ée]t[ée]|Entreprise|Cabinet|[ÉE]tablissements|Ets\.?|Groupe|Mutuelle|Association|Agence|Garage|Laboratoire|Clinique|Banque|Compagnie|Fondation|Holding)${SP}(?:${NW}|&)(?:${SP}(?:${NW}|&|et|de|du|des))*)`, 'gu'),
    (m) => {
      let s = m[0].replace(/(?:[ \t ]+(?:et|de|du|des|&))+$/u, '');
      // retire le mot déclencheur générique
      const head = s.match(/^\S+\.?[ \t ]+/)[0];
      const st = m.index + head.length;
      const rest = s.slice(head.length);
      if (rest.split(/\s+/).some((w) => !STOP.has(norm(w)))) add(st, st + rest.length, 'ENTREPRISE');
    });
  scan(new RegExp(String.raw`(?:${NW}${SP}){0,3}${NW}${SP}${FORME}\b|\b${FORME}${SP}${NW}(?:${SP}(?:${NW}|&))*`, 'gu'),
    (m) => {
      const words = m[0].split(/[ \t ]+/);
      const meaningful = words.filter((w) => !new RegExp(`^${FORME}$`, 'u').test(w) && !STOP.has(norm(w)));
      if (!meaningful.length) return;
      // départ : saute les mots vides en tête
      let offset = 0;
      for (const w of words) {
        if (STOP.has(norm(w)) && !new RegExp(`^${FORME}$`, 'u').test(w)) offset += w.length + 1;
        else break;
      }
      add(m.index + offset, m.index + m[0].length, 'ENTREPRISE');
    });

  // Personnes
  const NAMESEQ = String.raw`${NAMEWORD}(?:${SP}(?:${PARTICLE}${SP}?)?${NAMEWORD}){0,3}`;
  // 1. civilité + nom
  scan(new RegExp(String.raw`\b${CIVILITE}${SP}(${NAMESEQ})`, 'gu'), (m) => {
    const st = m.index + m[0].length - m[1].length;
    let words = m[1].split(/([ \t ]+)/);
    // coupe au premier mot vide
    let end = 0, acc = '';
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (/^\s+$/.test(w)) { acc += w; continue; }
      if (STOP.has(norm(w)) && !new RegExp(`^${PARTICLE}$`, 'iu').test(w)) break;
      acc += w; end = acc.length;
    }
    if (end) add(st, st + end, 'PERSONNE', { strong: true });
  });
  // 2. libellés de formulaire
  scan(/\b(?:Nom(?: de naissance| d['’]usage| de famille)?|Pr[ée]noms?|Nom et pr[ée]nom|Assur[ée]e?|Souscripteur|Souscriptrice|B[ée]n[ée]ficiaire|Adh[ée]rente?|Signataire|Titulaire|Conducteur|Conductrice|Interlocut(?:eur|rice)|Destinataire|Exp[ée]diteur)[ \t ]*:[ \t ]*([^\n]{2,60})/gu,
    (m) => {
      const val = m[1].match(new RegExp(String.raw`^(?:${CIVILITE}${SP})?(${NAMESEQ})`, 'u'));
      if (!val) return;
      const st = m.index + m[0].length - m[1].length + (val[0].length - val[1].length);
      if (isNameWord(val[1].split(/\s+/)[0])) add(st, st + val[1].length, 'PERSONNE', { strong: true });
    });
  // 3. prénom connu (+ nom), ou NOM + prénom
  scan(new RegExp(String.raw`(?:\b(\p{Lu}{2,}(?:[ \-]\p{Lu}{2,})?)${SP})?(${NAMEWORD})((?:${SP}(?:${PARTICLE}${SP}?)?${NAMEWORD}){0,2})`, 'gu'), (m) => {
    const [all, upperBefore, first, rest] = m;
    if (!isPrenom(first)) return;
    const restWords = rest.trim() ? rest.trim().split(/[ \t ]+/) : [];
    let take = '';
    let consumed = '';
    for (const w of rest.split(/(?=[ \t ]+\S)/)) {
      const word = w.trim();
      if (!word) continue;
      if (new RegExp(`^${PARTICLE}$`, 'iu').test(word)) { consumed += w; continue; }
      if (!isNameWord(word)) break;
      consumed += w; take = consumed;
    }
    const hasUpper = upperBefore && isNameWord(upperBefore) && !STOP.has(norm(upperBefore));
    const ambiguous = AMBIGUS.has(norm(first)) || STOP.has(norm(first));
    if (ambiguous && !take && !hasUpper) return;
    const firstStart = m.index + all.length - first.length - rest.length;
    const st = hasUpper ? m.index : firstStart;
    add(st, firstStart + first.length + take.length, 'PERSONNE');
  });
  // 4. signature : prénom NOM en fin de courrier traité par (3) ; NOM seul en capitales après civilité traité par (1)

  // Termes à toujours masquer
  for (const term of opts.always || []) {
    const t = term.trim();
    if (t.length < 2) continue;
    scan(new RegExp(String.raw`(?<![\p{L}\d])${esc(t)}(?![\p{L}\d])`, 'giu'), (m) => add(m.index, m.index + m[0].length, 'PERSO'));
  }
  return out;
}

// ---------- Résolution, liaison et étiquetage ----------

export function analyze(text, opts = {}) {
  const enabled = opts.enabled || new Set(GROUPS.filter((g) => g.on).map((g) => g.id));
  const never = new Set((opts.never || []).map(norm).filter(Boolean));
  const kept = opts.kept || new Set(); // valeurs normalisées que l'utilisateur laisse visibles

  let cands = collect(text, opts).filter((c) => !never.has(norm(c.value)));

  // Propagation : un nom repéré (ex. « Jean Dupont ») masque aussi « Dupont » seul ailleurs.
  const persons = cands.filter((c) => c.type === 'PERSONNE');
  const surnameOwner = new Map();
  for (const p of persons) {
    for (const w of p.value.split(/[ \t ]+/)) {
      if (w.length < 3 || STOP.has(norm(w)) || new RegExp(`^${PARTICLE}$`, 'iu').test(w)) continue;
      if (isPrenom(w) && !p.strong && w === p.value.split(/\s+/)[0]) continue; // le prénom seul ne propage pas
      if (!surnameOwner.has(norm(w))) surnameOwner.set(norm(w), p);
    }
  }
  if (surnameOwner.size) {
    const wordRe = /[\p{L}'’\-]+/gu;
    let m;
    while ((m = wordRe.exec(text))) {
      const key = norm(m[0]);
      if (surnameOwner.has(key)) cands.push({ start: m.index, end: m.index + m[0].length, type: 'PERSONNE', value: m[0], linked: key });
    }
  }

  // Sélection sans chevauchement : priorité puis longueur.
  cands.sort((a, b) => (TYPES[b.type][2] - TYPES[a.type][2]) || ((b.end - b.start) - (a.end - a.start)) || (a.start - b.start));
  const taken = [];
  const overlaps = (c) => taken.some((t) => c.start < t.end && t.start < c.end);
  for (const c of cands) {
    if (!enabled.has(TYPES[c.type][1])) continue;
    if (!overlaps(c)) taken.push(c);
  }
  taken.sort((a, b) => a.start - b.start);

  // Étiquettes stables : même valeur -> même étiquette ; personnes liées par nom de famille.
  const labels = new Map(); // clé -> label
  const values = new Map(); // label -> valeur d'origine (forme la plus longue)
  const counters = {};
  const personKey = (c) => {
    if (c.linked) return 'P:' + norm(surnameOwner.get(c.linked).value);
    for (const w of c.value.split(/[ \t ]+/)) {
      const owner = surnameOwner.get(norm(w));
      if (owner && !(isPrenom(w) && w === c.value.split(/\s+/)[0] && c.value.split(/\s+/).length > 1)) return 'P:' + norm(owner.value);
    }
    return 'P:' + norm(c.value);
  };
  const spans = taken.map((c) => {
    const prefix = TYPES[c.type][0];
    const key = c.type === 'PERSONNE' ? personKey(c) : prefix + ':' + norm(c.value).replace(/[\s.\-]/g, '');
    let label = labels.get(key);
    if (!label) {
      counters[prefix] = (counters[prefix] || 0) + 1;
      label = `${prefix}_${counters[prefix]}`;
      labels.set(key, label);
    }
    const prev = values.get(label);
    if (!prev || c.value.length > prev.length) values.set(label, c.value);
    return { ...c, label, group: TYPES[c.type][1], kept: kept.has(norm(c.value)) };
  });

  let output = '';
  let pos = 0;
  for (const s of spans) {
    output += text.slice(pos, s.start) + (s.kept ? s.value : `[${s.label}]`);
    pos = s.end;
  }
  output += text.slice(pos);

  const mapping = new Map();
  for (const s of spans) if (!s.kept) mapping.set(s.label, values.get(s.label));
  return { spans, output, mapping };
}

// Remet les vraies valeurs dans la réponse de l'IA.
export function restore(text, mapping) {
  const found = [];
  if (!mapping || !mapping.size) return { output: text, parts: [{ text }], count: 0 };
  const labels = [...mapping.keys()].sort((a, b) => b.length - a.length);
  // Les IA réécrivent parfois l'étiquette : « NOM\_1 » (Markdown), « NOM 1 », minuscules.
  const alt = labels.map((l) => esc(l).replace(/_/g, String.raw`(?:\\?_| )`)).join('|');
  const re = new RegExp(String.raw`\[\s*(${alt})\s*\]|\b(${alt})\b`, 'gi');
  const parts = [];
  let pos = 0, m, count = 0;
  while ((m = re.exec(text))) {
    const label = (m[1] || m[2]).toUpperCase().replace(/\\?_| /g, '_');
    const value = mapping.get(label);
    if (value == null) continue;
    parts.push({ text: text.slice(pos, m.index) });
    parts.push({ text: value, label });
    pos = m.index + m[0].length;
    count++;
    found.push(label);
  }
  parts.push({ text: text.slice(pos) });
  return { output: parts.map((p) => p.text).join(''), parts, count, missing: [...mapping.keys()].filter((l) => !found.includes(l)) };
}
