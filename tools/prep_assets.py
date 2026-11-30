#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""
把 APK 里的原始关卡数据（50 个 mapXXXXX.xml + 5x5 地块切片）预处理成
H5 运行时可直接消费的 JSON + 合成后的地表图。

原版 Cocos2d-x 在运行时自己拼接 5x5 地块并按 XML 摆放装饰物；
这里把"拼接"这一步提前到构建期，运行时只需加载一张地表图，
既减少请求数，也让寻路可以直接读取地表像素。
"""
import os, re, json, glob
import xml.etree.ElementTree as ET
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LV = os.path.join(ROOT, 'assets', 'level')
OUT = os.path.join(ROOT, 'data')
GROUNI_OUT = os.path.join(OUT, 'ground')

TILE_COLS, TILE_ROWS = 5, 5


def num(v, d=0):
    try:
        return int(float(v))
    except (TypeError, ValueError):
        return d


def parse_map(path):
    root = ET.parse(path).getroot()
    lv = root.find('LevelEditor')
    m = {
        'w': num(lv.get('width'), 1500),
        'h': num(lv.get('height'), 1400),
        'food': num(lv.get('food')),
        'limit': num(lv.get('limit')),
        'time': num(lv.get('time'), 360),
        'best': num(lv.get('best_time'), 180),
        'bgm': lv.get('bgm') or '',
        'bg': [num(lv.get('r')), num(lv.get('g')), num(lv.get('b'))],
        'entries': [],
        'terrain': [],
        'blocks': [],
        'masters': [],
        'ground': lv.get('path') or '',
    }
    for e in lv.findall('entry'):
        g = e.get
        m['entries'].append({
            'id': num(g('id')),
            'x': num(g('x')), 'y': num(g('y')),
            'type': num(g('type')),
            'master': num(g('master')),
            'level': num(g('level'), 1),
            'hp': num(g('maxhp'), 1000),
            'hp0': num(g('curhp'), 1000),
            'energy': num(g('energy'), 80),
            'strength': num(g('strength'), 80),
            'vigour': num(g('vigour'), 80),
            'occupy': num(g('occupy'), 10),
            'smax': num(g('soldier_max'), 200),
            'sn': [num(g('soldier_num_1')), num(g('soldier_num_2')), num(g('soldier_num_3'))],
            'army': num(g('army_size'), -1),
            'var': num(g('variable')),
            'heroes': [[num(g('hero_type_%d' % i)), num(g('hero_level_%d' % i), 1), num(g('hero_ai_%d' % i))]
                       for i in (1, 2, 3)],
            'paths': [{'id': num(p.get('id')), 'len': num(p.get('len'))} for p in e.findall('path')],
        })
    terr = root.find('TerrainEditor')
    if terr is not None:
        for e in terr.findall('entry'):
            m['terrain'].append({
                'n': e.get('name'),
                'p': num(e.get('plist'), 1),
                's': float(e.get('scale') or 1),
                'r': float(e.get('rotate') or 0),
                'x': num(e.get('x')), 'y': num(e.get('y')),
                'z': num(e.get('z')),
            })
    # 稳定排序：近处（y 大）后绘制；同 y 用 z 兜底，保证和原版遮挡一致
    m['terrain'].sort(key=lambda t: (t['y'], -t['z']))
    blk = root.find('BlockEditor')
    if blk is not None:
        m['bw'] = num(blk.get('block_width'), 32)
        m['bh'] = num(blk.get('block_height'), 32)
        for e in blk.findall('entry'):
            m['blocks'].append([num(e.get('x')), num(e.get('y'))])
    mas = root.find('MasterEditor')
    if mas is not None:
        for e in mas.findall('entry'):
            m['masters'].append({'id': num(e.get('id')), 'size': num(e.get('size')),
                                 'rand': num(e.get('size_rand')), 'color': num(e.get('color')),
                                 'group': num(e.get('group'))})
    return m


def tile_id(level_id):
    """002xx 是 001xx 的困难模式，两者共用同一套地表切图"""
    return '001' + level_id[-2:] if level_id.startswith('002') else level_id


def compose_ground(level_id, w, h):
    """把 5x5 块拼成完整地表；缺失的块直接跳过"""
    canvas = Image.new('RGBA', (w, h), (0, 0, 0, 0))
    tw, th = w // TILE_COLS, h // TILE_ROWS
    got = 0
    tid = tile_id(level_id)
    for i in range(TILE_COLS * TILE_ROWS):
        p = os.path.join(LV, 'road%s-%d.png' % (tid, i))
        if not os.path.exists(p):
            continue
        t = Image.open(p).convert('RGBA')
        if t.size != (tw, th):
            t = t.resize((tw, th), Image.LANCZOS)
        canvas.alpha_composite(t, ((i % TILE_COLS) * tw, (i // TILE_COLS) * th))
        got += 1
    return canvas, got


def main():
    os.makedirs(GROUNI_OUT, exist_ok=True)
    maps = {}
    files = sorted(glob.glob(os.path.join(LV, 'map*.xml')))
    for f in files:
        level = re.search(r'map(\d+)\.xml', os.path.basename(f)).group(1)
        m = parse_map(f)
        tid = tile_id(level)
        # 困难模式复用普通模式的地表，避免 49MB 重复贴图
        cache_key = os.path.join(GROUNI_OUT, tid + '.png')
        if os.path.exists(cache_key):
            m['ground'] = 'data/ground/%s.png' % tid
            m['tiles'] = 25
            maps[level] = m
            print('%-10s %4dx%-4d entries=%2d terrain=%3d blocks=%3d  (reuse %s)'
                  % (level, m['w'], m['h'], len(m['entries']), len(m['terrain']), len(m['blocks']), tid))
            continue
        g, got = compose_ground(level, m['w'], m['h'])
        gp = cache_key
        g.save(gp, optimize=True)
        m['ground'] = 'data/ground/%s.png' % tid
        m['tiles'] = got
        maps[level] = m
        print('%-10s %4dx%-4d entries=%2d terrain=%3d blocks=%3d tiles=%2d %6.1fKB'
              % (level, m['w'], m['h'], len(m['entries']), len(m['terrain']),
                 len(m['blocks']), got, os.path.getsize(gp) / 1024))

    with open(os.path.join(OUT, 'maps.json'), 'w', encoding='utf-8') as fp:
        json.dump(maps, fp, ensure_ascii=False, separators=(',', ':'))

    # 关卡列表：001xx = 普通，002xx = 困难，按同名关卡配对
    normal = sorted(k for k in maps if k.startswith('001'))
    hard = sorted(k for k in maps if k.startswith('002'))
    with open(os.path.join(OUT, 'levels.json'), 'w', encoding='utf-8') as fp:
        json.dump({'normal': normal, 'hard': hard}, fp)
    # 文案与关卡描述（原版是 XML，这里转成 JSON，省掉运行时的 XML 解析）
    i18n = {}
    for lang in ('cn', 'en'):
        d = {}
        r = ET.parse(os.path.join(ROOT, 'assets', 'i18n', lang + '.xml')).getroot()
        for e in r.findall('entry'):
            d[e.get('id')] = e.get('text')
        i18n[lang] = d
    with open(os.path.join(OUT, 'i18n.json'), 'w', encoding='utf-8') as fp:
        json.dump(i18n, fp, ensure_ascii=False, separators=(',', ':'))

    desc = {}
    for lang in ('cn', 'en'):
        r = ET.parse(os.path.join(ROOT, 'assets', 'level', 'leveldescription_' + lang + '.xml')).getroot()
        for e in r:
            k = e.get('level')
            if k:
                desc.setdefault(k, {})[lang] = dict(e.attrib)
    with open(os.path.join(OUT, 'leveldesc.json'), 'w', encoding='utf-8') as fp:
        json.dump(desc, fp, ensure_ascii=False, separators=(',', ':'))

    print('total maps:', len(maps), 'json %.1fKB' % (os.path.getsize(os.path.join(OUT, 'maps.json')) / 1024))


if __name__ == '__main__':
    main()
