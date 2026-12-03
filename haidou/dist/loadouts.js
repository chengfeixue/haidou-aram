const exclusiveGroups = [
  ['3003', '3040'], // Archangel's Staff and Seraph's Embrace
  ['3004', '3042'], // Manamune and Muramana
  ['3119', '3121'], // Winter's Approach and Fimbulwinter
  ['3033', '3036', '6694'], // Last Whisper
  ['3053', '3156', '6673'], // Lifeline
  ['3068', '6664'], // Immolate
  ['3074', '3748', '6631', '6698', '226668'], // Hydra
  ['3078', '3100', '6662', '2510'], // Spellblade
  ['3135', '3137'], // Percent magic penetration
  ['2526', '2530'], // Earthen Circlet and its upgrade
];
const supportItems = new Set([
  '2065',
  '2526',
  '2530',
  '3050',
  '3107',
  '3109',
  '3190',
  '3222',
  '3504',
  '4005',
  '6616',
  '6617',
  '6620',
  '6621',
]);
const stackingTearItems = new Set(['3003', '3004', '3119', '2526']);

export const needsTearStack = (entries) =>
  entries.filter(({ id }) => stackingTearItems.has(id)).length > 1;

function style(id, metadata) {
  const types = metadata[id]?.types ?? [];
  if (supportItems.has(id)) return 'support';
  if (
    types.some((type) =>
      ['Damage', 'AttackSpeed', 'CriticalStrike', 'ArmorPenetration'].includes(
        type,
      ),
    )
  )
    return 'physical';
  if (types.includes('SpellDamage')) return 'magic';
  if (types.some((type) => ['Armor', 'SpellBlock', 'Health'].includes(type)))
    return 'tank';
  return '';
}

function preferredStyle(ids, metadata) {
  const counts = new Map();
  for (const id of ids) {
    const role = style(id, metadata);
    if (role) counts.set(role, (counts.get(role) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
}

export function completeLoadout(current, heroId, core = [], featured = null) {
  const metadata = current.item_metadata ?? {};
  const options = current.build_options?.[heroId];
  const boots = options?.boots[0];
  const maximum = boots ? 5 : 6;
  const entries = [];
  const canAdd = (id) =>
    metadata[id] &&
    entries.length < maximum &&
    !entries.some(
      (entry) =>
        entry.id === id ||
        exclusiveGroups.some(
          (group) => group.includes(id) && group.includes(entry.id),
        ),
    );
  const add = (id, label) => {
    if (canAdd(id)) entries.push({ id, label });
  };

  const priority = featured?.first
    ? style(featured.id, metadata)
    : preferredStyle(core, metadata);
  if (featured?.first) add(featured.id, '联动首件');
  for (const id of core) {
    if (
      featured &&
      exclusiveGroups.some(
        (group) =>
          id !== featured.id &&
          group.includes(id) &&
          group.includes(featured.id),
      )
    )
      continue;
    // An alternate first item can imply a different damage build from the core.
    const itemStyle = style(id, metadata);
    if (
      featured?.first &&
      ((priority === 'magic' && itemStyle === 'physical') ||
        (priority === 'physical' && itemStyle === 'magic'))
    )
      continue;
    add(id, id === featured?.id ? '联动核心' : '核心');
  }
  if (featured) add(featured.id, '联动装备');

  const candidates = options?.equipment ?? [];
  const fit = priority || preferredStyle(candidates.slice(0, 5), metadata);
  for (const id of candidates) {
    if (style(id, metadata) === fit) add(id, '补位');
  }
  for (const id of candidates) add(id, '补位');
  if (boots && entries.length)
    entries.splice(1, 0, { id: boots, label: '鞋子' });
  return entries;
}
