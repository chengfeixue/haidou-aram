#!/usr/bin/env python3
"""Update the ARAM Mayhem reference and sample statistics for the static site."""

import concurrent.futures
import datetime as dt
import fcntl
import hashlib
import html
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import tempfile
from urllib.parse import urlencode

ROOT = Path(__file__).resolve().parent
DATA = ROOT / 'dist' / 'data'
TENCENT = 'https://game.gtimg.cn/images/lol/act/img/js/heroList/hero_list.js'
CD = 'https://raw.communitydragon.org'
GH = 'https://raw.githubusercontent.com/czgreat/aramhex-data'
STATS_CDN = 'https://cdn.jsdelivr.net/gh/czgreat/aramhex-data'
DDRAGON = 'https://ddragon.leagueoflegends.com'
UPGRADED_BOOTS = {'3005', '3006', '3008', '3009', '3020', '3047', '3111', '3117', '3158'}
LCU = 'plugins/rcp-be-lol-game-data/global/zh_cn/v1'
MODE = 'game/maps/modespecificdata'
POOL_MODES = {'KIWI': 'kiwi', 'KIWI_JADE': 'kiwi_jade'}
MACRO = re.compile(r'\{\{\s*([^{}]+?)\s*\}\}')
VARIABLE = re.compile(r'@([^@\s]+)@')
FIXED = re.compile(r'([a-z_0-9]+)(?:\*([0-9.]+))?', re.I)
PATCH = re.compile(r'^\d+\.\d+$')
PERCENT = re.compile(r'(<[^>]+>)?%i:[^%]+%')


def fetch(url, expected=None, mirror=None):
    errors = []
    for address in (url, mirror):
        if not address:
            continue
        try:
            result = subprocess.run(
                ['curl', '-fsSL', '--compressed', '--retry', '1', '--connect-timeout', '12',
                 '--max-time', '90', '-H', 'Cache-Control: no-cache', address],
                capture_output=True, check=True,
            )
            if expected and hashlib.sha256(result.stdout).hexdigest() != expected:
                raise ValueError(f'校验和不匹配：{address}')
            return json.loads(result.stdout)
        except (ValueError, subprocess.CalledProcessError) as error:
            errors.append(f'{address}: {error}')
    raise ValueError('；'.join(errors))


def parallel(urls):
    with concurrent.futures.ThreadPoolExecutor(max_workers=4) as pool:
        pending = {key: pool.submit(fetch, *args) for key, args in urls.items()}
        return {key: future.result() for key, future in pending.items()}


def write_json(path, payload):
    path.parent.mkdir(parents=True, exist_ok=True)
    with tempfile.NamedTemporaryFile(mode='w', encoding='utf-8', dir=path.parent, delete=False) as stream:
        temp = Path(stream.name)
        try:
            json.dump(payload, stream, ensure_ascii=False, separators=(',', ':'))
            stream.write('\n')
        except Exception:
            temp.unlink()
            raise
    try:
        temp.chmod(0o644)
        os.replace(temp, path)
    finally:
        temp.unlink(missing_ok=True)


def read_json(path):
    return json.loads(path.read_text(encoding='utf-8')) if path.exists() else {}


def fixed_value(value):
    if isinstance(value, list) and value and all(x == value[0] for x in value):
        return value[0]
    return None


def display_value(spell, token, percent):
    match = FIXED.fullmatch(token)
    if not match:
        return None
    name, multiplier = match.groups()
    values = {entry['name'].lower(): fixed_value(entry.get('values'))
              for entry in spell.get('DataValues', []) if entry.get('name')}
    number = values.get(name.lower())
    if number is None:
        calculations = spell.get('mSpellCalculations', {})
        calc = next((value for key, value in calculations.items() if key.lower() == name.lower()), {})
        parts = calc.get('mFormulaParts', [])
        if not calc.get('mMultiplier') and len(parts) == 1:
            part = parts[0]
            if part.get('__type') == 'NamedDataValueCalculationPart':
                number = values.get(part.get('mDataValue', '').lower())
            elif part.get('__type') == 'NumberCalculationPart':
                number = part.get('mNumber')
        if multiplier is None and percent and calc.get('mDisplayAsPercent'):
            multiplier = '100'
    if number is None:
        return None
    return f'{number * float(multiplier or 1):.6g}'


def render(value, strings, spell):
    def expand(text, depth):
        if depth <= 0:
            return text
        return MACRO.sub(lambda m: expand(strings.get(m[1].lower(), '〔见客户端〕'), depth - 1), text)

    value = expand(value, 3)
    value = PERCENT.sub(lambda match: match[1] or '', value)
    value = re.sub(r'<(?:br\s*/?|/p|/li)>', '\n', value, flags=re.I)
    value = html.unescape(re.sub(r'<[^>]+>', '', value))
    lines = [line.strip() for line in value.splitlines() if line.strip()]
    # Ignore in-match counters, which have no value outside the game client.
    lines = [line for line in lines if not re.fullmatch(r'[^。；]*[：:]\s*@f\d+@', line, re.I)]
    value = '\n'.join(lines)
    return VARIABLE.sub(lambda m: display_value(spell, m[1], value[m.end():].startswith('%')) or '〔见客户端〕', value)


def extra_augment_icons(patch, localized, catalog):
    prefix = '/lol-game-data/assets/'
    icons = {}
    for row in localized:
        aid = str(row['id'])
        path = row.get('augmentSmallIconPath', '').lower()
        if aid not in catalog and path.startswith(prefix) and path.endswith('.png'):
            icons[aid] = f'{CD}/{patch}/game/{path.removeprefix(prefix)}'
    return icons


def build_catalog(patch, content, files):
    strings = files['strings']['entries']
    localized = {row['augmentNameId']: row for row in files['localized']}
    configs = {mode: files[name] for mode, name in POOL_MODES.items()}
    supplemental = read_json(ROOT / 'patch-notes.json').get(patch, {})
    result = {}
    pool_sizes = {}
    missing = {}
    for row in files['pools']:
        mode = row['modeName']
        if mode not in configs:
            continue
        config = configs[mode]
        pool_sizes[mode] = len(row['augmentList'])
        missing[mode] = []
        for path in row['augmentList']:
            augment = config.get(path, {})
            if 'AugmentPlatformId' not in augment:
                missing[mode].append(path)
                continue
            aid = str(augment['AugmentPlatformId'])
            record = result.setdefault(aid, {'id': aid, 'modes': {}})
            client = localized.get(augment['AugmentNameId'], {})
            spell = config.get(augment.get('RootSpell'), {}).get('mSpell', {})
            lookup = lambda key: strings.get(augment.get(key, '').lower(), '')
            description = lookup('DescriptionTra')
            tooltip = lookup('AugmentTooltipTra') or description
            note = supplemental.get(aid)
            short = render(description, strings, spell)
            full = render(tooltip, strings, spell)
            if short and '〔见客户端〕' in full and '〔见客户端〕' not in short:
                full = short
            source = '客户端文件'
            if not full and note:
                full = note['description']
                source = '版本公告摘要'
            if not full:
                source = '等待说明'
            name = client.get('nameTRA') or lookup('NameTra') or (note or {}).get('name') or augment['AugmentNameId']
            icon = augment.get('AugmentSmallIconPath', '').lower().removesuffix('.tex')
            record['modes'][mode] = {
                'name': name, 'key': augment['AugmentNameId'],
                'rarity': ('白银', '黄金', '棱彩')[augment.get('rarity', 0)],
                'description': full, 'source': source,
                'noteUrl': (note or {}).get('url') if source == '版本公告摘要' else None,
                'icon': f'{CD}/{patch}/game/{icon}.png' if icon else '',
            }
    if set(pool_sizes) != set(configs) or len(result) < 100 or not strings:
        raise ValueError('海斗模式数据缺失或不完整')
    return {'patch': patch, 'build': content, 'poolSizes': pool_sizes,
            'unresolvedPoolPaths': missing, 'augments': result,
            'extraIcons': extra_augment_icons(patch, files['localized'], result)}


def compare(old, new):
    changes = {'added': [], 'removed': [], 'changed': []}
    for aid in sorted(old.keys() | new.keys(), key=int):
        if aid not in old:
            changes['added'].append(aid)
        elif aid not in new:
            changes['removed'].append(aid)
        else:
            def relevant(record):
                return {mode: (row['name'], row['rarity'], row['description'])
                        for mode, row in record['modes'].items()}
            if relevant(old[aid]) != relevant(new[aid]):
                changes['changed'].append(aid)
    return changes


def sync_catalog(patch, now):
    path = DATA / 'catalog.json'
    old = read_json(path)
    # A versioned game-content build can advance within the same game patch.
    base = f'{CD}/{patch}'
    marker = f'{base}/content-metadata.json'
    build = fetch(marker)['version']
    if not build.startswith(f'{patch}.'):
        raise ValueError(f'客户端资源尚未跟上国服版本 {patch}')
    note_hash = hashlib.sha256((ROOT / 'patch-notes.json').read_bytes()).hexdigest()
    if old.get('build') == build and old.get('noteHash') == note_hash:
        if 'extraIcons' in old:
            return build, False
        localized = fetch(f'{base}/{LCU}/cherry-augments.json?' + urlencode({'build': build}))
        if fetch(marker)['version'] != build or fetch(TENCENT)['version'] != patch:
            raise ValueError('下载过程中上游版本变化，下次检查时重试')
        old.update(extraIcons=extra_augment_icons(patch, localized, old['augments']), updatedAt=now)
        write_json(path, old)
        return build, True
    suffix = '?' + urlencode({'build': build})
    resources = {'pools': f'{LCU}/augment-lists.json', 'localized': f'{LCU}/cherry-augments.json',
                 'strings': 'game/zh_cn/data/menu/en_us/lol.stringtable.json'}
    resources.update({name: f'{MODE}/{name}.bin.json' for name in POOL_MODES.values()})
    files = parallel({key: (f'{base}/{filename}{suffix}',) for key, filename in resources.items()})
    if fetch(marker)['version'] != build or fetch(TENCENT)['version'] != patch:
        raise ValueError('下载过程中上游版本变化，下次检查时重试')
    catalog = build_catalog(patch, build, files)
    if old:
        catalog['previousPatch'] = old['patch']
        catalog['previousBuild'] = old['build']
        catalog['changes'] = compare(old['augments'], catalog['augments'])
    catalog.update(updatedAt=now, noteHash=note_hash)
    write_json(path, catalog)
    return build, True


def decorate_heroes(stats, tencent, matches):
    aliases = {row['heroId']: row['alias'] for row in tencent.get('hero', [])}
    for hero_id, row in stats['heroes'].items():
        row['appearance'] = row['games'] / matches
        alias = aliases.get(hero_id, '')
        if re.fullmatch(r'[A-Za-z0-9]+', alias):
            row['alias'] = alias
            row['icon'] = f'https://game.gtimg.cn/images/lol/act/img/champion/{alias}.png'
        for augment in stats['hero_augments'].get(hero_id, {}).values():
            augment['pick'] = augment['games'] / row['games']


def decorate_hero_roles(heroes, tencent):
    roles = {row['heroId']: row.get('roles', []) for row in tencent.get('hero', [])}
    for hero_id, hero in heroes.items():
        hero['roles'] = roles.get(hero_id, [])


def aggregate_augments(stats):
    appearances = sum(row['games'] for row in stats['heroes'].values())
    totals = {}
    for augments in stats['hero_augments'].values():
        for augment_id, row in augments.items():
            total = totals.setdefault(augment_id, {'games': 0, 'wins': 0})
            total['games'] += row['games']
            total['wins'] += row['wins']
    return {
        augment_id: {**row, 'win_rate': row['wins'] / row['games'],
                     'appearance': row['games'] / appearances}
        for augment_id, row in totals.items() if row['games'] > 0
    }


def stats_manifest(ref):
    return fetch(f'{STATS_CDN}@{ref}/latest.json', mirror=f'{GH}/{ref}/latest.json')


def stats_request(manifest, name):
    tag = f'data-v{int(manifest["seq"])}'
    filename = f'{name}.json'
    url = f'{manifest["path"]}/{filename}'
    return (f'{STATS_CDN}@{tag}/{url}', manifest['files'][filename]['sha256'], f'{GH}/{tag}/{url}')


def previous_comparison(latest, heroes, local):
    latest_time = dt.datetime.fromisoformat(latest['snapshot_at'])
    ref = int(latest['seq']) - 1
    while ref > 0:
        earlier = stats_manifest(f'data-v{ref}')
        if earlier['seq'] > ref or earlier['mode'] != 'normal':
            raise ValueError('上一期常规样本的发布序号不匹配')
        if dt.datetime.fromisoformat(earlier['snapshot_at']) < latest_time:
            break
        ref = earlier['seq'] - 1
    else:
        return None

    if earlier['matches'] <= 0 or earlier['path'] != f'patches/{earlier["patch"]}/normal':
        raise ValueError('上一期常规样本的口径不完整')
    previous = local['heroes'] if local.get('seq') == earlier['seq'] else fetch(*stats_request(earlier, 'heroes'))
    deltas = {}
    for hero_id in heroes.keys() & previous.keys():
        current_row, previous_row = heroes[hero_id], previous[hero_id]
        if not current_row['games'] or not previous_row['games']:
            continue
        deltas[hero_id] = {
            'win_rate': round(current_row['wins'] / current_row['games'] - previous_row['wins'] / previous_row['games'], 8),
            'appearance': round(current_row['games'] / latest['matches'] - previous_row['games'] / earlier['matches'], 8),
        }
    return {**{key: earlier[key] for key in ('patch', 'seq', 'snapshot_at', 'window', 'matches')}, 'deltas': deltas}


def item_recommendations(stats):
    items = stats.get('hero_items', {})
    denominators = stats.get('equipment_recommendation_heroes', {})
    recommendations = {}
    for hero_id, equipment in items.items():
        eligible = denominators.get(hero_id, {}).get('games', 0)
        if not eligible:
            continue
        rows = []
        for item_id, row in equipment.items():
            if item_id not in stats.get('item_metadata', {}) or row['games'] < max(1000, eligible * 0.01):
                continue
            rows.append({'item': item_id, 'games': row['games'], 'wins': row['wins']})
        recommendations[hero_id] = sorted(rows, key=lambda row: (-row['wins'] / row['games'], -row['games'], row['item']))[:3]
    return recommendations


def build_options(stats, filtered_items, holdings, shop):
    options = {}
    metadata = stats.get('item_metadata', {})
    available = {
        item_id for item_id, record in shop.items()
        if record.get('maps', {}).get('12') and record.get('gold', {}).get('purchasable')
        and not record.get('requiredAlly')
    }
    for hero_id, hero in stats['heroes'].items():
        def popular(rows, candidates):
            qualified = [item_id for item_id in candidates if rows.get(item_id, {}).get('games', 0) >= 100]
            return sorted(qualified, key=lambda item_id: (-rows[item_id]['games'], item_id))

        equipment = filtered_items.get(hero_id, {})
        candidates = {
            item_id for item_id in available & equipment.keys() & metadata.keys()
            if metadata[item_id]['category'] == 'complete_equipment'
            and shop[item_id].get('requiredChampion', hero.get('alias')) == hero.get('alias')
        }
        boot_rows = holdings.get(hero_id, {})
        boots = popular(boot_rows, available & UPGRADED_BOOTS & metadata.keys())
        options[hero_id] = {'boots': boots, 'equipment': popular(equipment, candidates)}
    return options


def sync_build_options(stats, latest, filtered_items):
    versions = fetch(f'{DDRAGON}/api/versions.json')
    version = next((value for value in versions if value.startswith(f'{latest["patch"]}.')), None)
    if not version:
        raise ValueError('Data Dragon 的装备资料尚未跟上国服版本')
    source = parallel({
        'holdings': stats_request(latest, 'hero_item_holdings'),
        'shop': (f'{DDRAGON}/cdn/{version}/data/zh_CN/item.json',),
    })
    return build_options(stats, filtered_items, source['holdings'], source['shop']['data'])


def sync_stats(patch, tencent):
    path = DATA / 'stats.json'
    latest = stats_manifest('main')
    if latest['patch'] != patch or latest['mode'] != 'normal':
        return f'等待 {patch} 国服常规对局样本'
    expected_path = f'patches/{patch}/normal'
    if latest['path'] != expected_path:
        raise ValueError('统计来源快照路径不匹配')
    local = read_json(path)
    if local.get('seq', 0) > latest['seq']:
        return f'保留较新的样本快照 {local["seq"]}'
    same_snapshot = local.get('seq') == latest['seq']
    changed = not same_snapshot
    stats = local
    if not same_snapshot:
        required = ('heroes', 'hero_augments', 'augments', 'meta')
        optional = ('hero_augment_items', 'item_metadata', 'core_builds')
        stats = parallel({name: stats_request(latest, name) for name in required + optional
                          if name in required or f'{name}.json' in latest['files']})
        if len(stats['heroes']) < 100 or not stats['hero_augments']:
            raise ValueError('对局样本快照不完整')
        decorate_heroes(stats, tencent, latest['matches'])
        stats.update({key: latest[key] for key in ('patch', 'seq', 'snapshot_at', 'window', 'matches')})

    if any('roles' not in row for row in stats['heroes'].values()):
        decorate_hero_roles(stats['heroes'], tencent)
        changed = True
    if 'augment_totals' not in stats:
        stats['augment_totals'] = aggregate_augments(stats)
        changed = True

    if 'comparison' not in stats:
        try:
            stats['comparison'] = previous_comparison(latest, stats['heroes'], local)
            changed = True
        except (KeyError, TypeError, ValueError) as error:
            print(f'上一期样本暂不可用：{error}', file=sys.stderr)

    items_missing = 'item_recommendations' not in stats
    builds_missing = 'build_options' not in stats and 'hero_item_holdings.json' in latest['files']
    if items_missing or builds_missing:
        try:
            names = ('hero_items', 'equipment_recommendation_heroes')
            item_data = {}
            if all(f'{name}.json' in latest['files'] for name in names):
                item_data = parallel({name: stats_request(latest, name) for name in names})
            if items_missing:
                item_data['item_metadata'] = stats.get('item_metadata', {})
                stats['item_recommendations'] = item_recommendations(item_data)
                changed = True
            if builds_missing and item_data.get('hero_items'):
                stats['build_options'] = sync_build_options(stats, latest, item_data['hero_items'])
                changed = True
        except (KeyError, TypeError, ValueError) as error:
            print(f'成装推荐暂不可用：{error}', file=sys.stderr)

    if changed:
        write_json(path, stats)
    return f'{"已更新" if changed else "已是"}样本快照 {latest["seq"]}'


def update():
    now = dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')
    status_path = DATA / 'status.json'
    status = read_json(status_path)
    status['checkedAt'] = now
    failures = []
    try:
        tencent = fetch(TENCENT)
        patch = tencent['version']
        if not PATCH.fullmatch(patch):
            raise ValueError(f'无法识别的国服版本：{patch!r}')
        status['patch'] = patch
        build, changed = sync_catalog(patch, now)
        status.update(build=build, catalog='已更新' if changed else '已是上游最新可用资料')
    except Exception as error:
        failures.append(f'资料：{error}')
        status['catalog'] = '更新失败，保留已验证资料'
    else:
        try:
            status['stats'] = sync_stats(patch, tencent)
        except Exception as error:
            failures.append(f'样本：{error}')
            status['stats'] = '更新失败，保留已有历史样本'
    write_json(status_path, status)
    print(json.dumps(status, ensure_ascii=False))
    if failures:
        raise SystemExit('\n'.join(failures))


if __name__ == '__main__':
    with (ROOT / '.sync.lock').open('a') as lock:
        try:
            fcntl.flock(lock, fcntl.LOCK_EX | fcntl.LOCK_NB)
        except BlockingIOError:
            raise SystemExit('已有更新任务在运行') from None
        update()
