'use strict';

/**
 * Normalize OCR or catalog Chinese/English augment names for resilient fuzzy matching.
 */
function normalizeText(text = '') {
  return String(text ?? '')
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s\u3000·•.,，。：:！!？?、\-—_~`'"""''()（）【】[\]<>《》/\\|+*=]+/g, '');
}

/**
 * Compute Levenshtein edit distance between two normalized strings.
 */
function levenshtein(a, b) {
  if (a === b) return 0;
  if (!a.length) return b.length;
  if (!b.length) return a.length;

  const prev = new Array(b.length + 1);
  const curr = new Array(b.length + 1);
  for (let j = 0; j <= b.length; j++) prev[j] = j;

  for (let i = 1; i <= a.length; i++) {
    curr[0] = i;
    const ca = a.charCodeAt(i - 1);
    for (let j = 1; j <= b.length; j++) {
      const cost = ca === b.charCodeAt(j - 1) ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    for (let j = 0; j <= b.length; j++) prev[j] = curr[j];
  }
  return prev[b.length];
}

/**
 * Character multiset Dice similarity (great for Chinese 2-6 char names with 1 misread glyph).
 */
function charDice(a, b) {
  if (!a.length || !b.length) return 0;
  if (a === b) return 1;
  const counts = new Map();
  for (const ch of a) counts.set(ch, (counts.get(ch) || 0) + 1);
  let overlap = 0;
  for (const ch of b) {
    const n = counts.get(ch) || 0;
    if (n > 0) {
      overlap++;
      counts.set(ch, n - 1);
    }
  }
  return (2 * overlap) / (a.length + b.length);
}

/**
 * Build searchable index from catalog.json.
 */
function buildAugmentIndex(catalog) {
  if (!catalog?.augments) return [];
  const entries = [];
  for (const [id, record] of Object.entries(catalog.augments)) {
    const mode = record?.modes?.KIWI ?? record?.modes?.KIWI_JADE;
    if (!mode?.name) continue;
    const normName = normalizeText(mode.name);
    if (!normName) continue;
    entries.push({
      id: String(id),
      name: mode.name,
      normName,
      rarity: mode.rarity || '',
      icon: mode.icon || '',
      description: mode.description || '',
      key: mode.key || '',
      variant: !record.modes.KIWI,
    });
  }
  return entries;
}

/**
 * Score how well a single normalized OCR candidate line matches a catalog augment.
 */
function scorePair(normCandidate, aug) {
  const target = aug.normName;
  if (!normCandidate || !target) return 0;
  if (normCandidate === target) return 1.0;

  // Exact containment inside a longer OCR line (e.g., "黄金 珠光护手 你的技能...")
  if (normCandidate.includes(target)) {
    // Prevent very short 2-char names like "大力"/"邦" from dominating unless candidate is short
    if (target.length <= 2 && normCandidate.length > 6) {
      return 0.52;
    }
    // Prefer longer exact matches (e.g. "无限循环往复" > "循环往复")
    const ratio = target.length / Math.max(normCandidate.length, target.length);
    return Math.min(0.99, 0.86 + 0.1 * ratio + Math.min(target.length, 8) * 0.004);
  }

  // OCR truncated a tiny bit of a long augment name (e.g. "史上最大雪" for "史上最大雪球")
  if (target.includes(normCandidate) && normCandidate.length >= 3) {
    const ratio = normCandidate.length / target.length;
    if (ratio >= 0.65) return 0.72 + 0.22 * ratio;
  }

  // Length sanity check: avoid comparing 2-char word against 12-char sentence
  const lenRatio =
    Math.min(normCandidate.length, target.length) /
    Math.max(normCandidate.length, target.length);
  if (lenRatio < 0.5) return 0;

  const maxLen = Math.max(normCandidate.length, target.length);
  const dist = levenshtein(normCandidate, target);
  const levSim = 1 - dist / maxLen;
  const dice = charDice(normCandidate, target);

  // For short 2-character augment names, require at least exact match or very strict overlap
  if (target.length <= 2) {
    return dist === 0 ? 1 : 0;
  }

  return levSim * 0.62 + dice * 0.38;
}

/**
 * Match raw OCR text (which may have multiple lines) against the 282-augment catalog index.
 */
function matchOcrText(rawText, index, options = {}) {
  const minConfidence = options.minConfidence ?? 0.62;
  const excludeIds = options.excludeIds ?? new Set();
  if (!rawText || !index?.length) return null;

  const rawLines = String(rawText)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);

  // Exact raw line match (preserves punctuation distinctions like "罪恶快感" vs "罪恶快感！" and 1-char "邦！")
  for (const line of rawLines) {
    const compactRaw = line.replace(/\s+/g, '');
    for (const aug of index) {
      if (excludeIds.has(aug.id)) continue;
      if (compactRaw === aug.name.replace(/\s+/g, '')) {
        return {
          id: aug.id,
          name: aug.name,
          rarity: aug.rarity,
          icon: aug.icon,
          confidence: 1.0,
          rawText: String(rawText).trim(),
        };
      }
    }
  }

  // Build candidate chunks: individual lines, stripped rarity prefixes, and full compact text
  const candidates = new Set();
  for (const line of rawLines) {
    const norm = normalizeText(line);
    if (norm.length >= 1) candidates.add(norm);
    const withoutRarity = normalizeText(
      line.replace(/^(白银|黄金|棱彩|白银阶|黄金阶|棱彩阶)/, ''),
    );
    if (withoutRarity.length >= 1) candidates.add(withoutRarity);
  }
  // Join adjacent pairs (in case a long augment title wrapped onto 2 lines)
  for (let i = 0; i < rawLines.length - 1; i++) {
    const joined = normalizeText(rawLines[i] + rawLines[i + 1]);
    if (joined.length >= 2 && joined.length <= 16) candidates.add(joined);
  }

  let best = null;
  for (const cand of candidates) {
    for (const aug of index) {
      if (excludeIds.has(aug.id)) continue;
      const score = scorePair(cand, aug);
      if (
        score >= minConfidence &&
        (!best ||
          score > best.confidence ||
          (Math.abs(score - best.confidence) < 0.005 &&
            aug.normName.length > best.normName.length))
      ) {
        best = {
          id: aug.id,
          name: aug.name,
          normName: aug.normName,
          rarity: aug.rarity,
          icon: aug.icon,
          confidence: Number(score.toFixed(4)),
          rawText: String(rawText).trim(),
        };
      }
    }
  }

  if (!best) return null;
  const { normName: _drop, ...result } = best;
  return result;
}

/**
 * Match N (3 or 4) OCR slot texts cleanly (preventing duplicate augment IDs across slots).
 */
function matchSlots(slotTexts, index, options = {}) {
  const minConfidence = options.minConfidence ?? 0.62;
  const used = new Set();
  const initial = slotTexts.map((text, slotIndex) => ({
    slotIndex,
    text,
    match: matchOcrText(text, index, { minConfidence }),
  }));

  // Resolve highest-confidence slots first so duplicates don't steal an exact slot
  const ordered = [...initial].sort(
    (a, b) => (b.match?.confidence ?? 0) - (a.match?.confidence ?? 0),
  );
  const results = new Array(slotTexts.length).fill(null);

  for (const item of ordered) {
    if (!item.match) continue;
    if (!used.has(item.match.id)) {
      used.add(item.match.id);
      results[item.slotIndex] = item.match;
    } else {
      const alt = matchOcrText(item.text, index, {
        minConfidence,
        excludeIds: used,
      });
      if (alt) {
        used.add(alt.id);
        results[item.slotIndex] = alt;
      }
    }
  }

  return results;
}

const matchThreeSlots = matchSlots;

module.exports = {
  normalizeText,
  levenshtein,
  charDice,
  buildAugmentIndex,
  matchOcrText,
  matchSlots,
  matchThreeSlots,
};
