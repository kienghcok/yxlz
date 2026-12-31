#!/usr/bin/env python3
"""
《韻學驪珠》規範數據庫轉檔腳本（v3）
用法：
    python scripts/build_data.py 韻學驪珠_規範數據庫.xlsx [韻學驪珠完整版.xlsx] [韻學驪珠說明.md]

執行後會自動更新：
    - data/db.json  （GitHub Pages / HTTP 伺服器使用）
    - data/db.js    （本機直接雙擊 index.html 離線開啟時自動載入，避免 CORS 限制）
"""

import json
import os
import re
import sys
import pandas as pd


def s_clean(v):
    if pd.isna(v):
        return ''
    return str(v).strip()


def parse_md_docs(md_path: str):
    if not md_path or not os.path.exists(md_path):
        return {'fanli': [], 'yunNotes': [], 'ipaInitials': [], 'ipaInitialNotes': [], 'ipaRimes': [], 'ipaRimeNotes': []}

    with open(md_path, 'r', encoding='utf-8') as f:
        text = f.read().replace('\r\n', '\n')

    fanli = []
    yun_notes = []
    ipa_initials = []
    ipa_initial_notes = []
    ipa_rimes = []
    ipa_rime_notes = []

    # Split into major ## sections
    sec_fanli = ''
    sec_yun = ''
    sec_ipa = ''

    m_ipa = re.search(r'^##\s+國際音標說明\s*$', text, re.M)
    if m_ipa:
        before_ipa = text[:m_ipa.start()]
        sec_ipa = text[m_ipa.end():]
    else:
        before_ipa = text

    m_hr = re.search(r'^---\s*$', before_ipa, re.M)
    if m_hr:
        sec_fanli = before_ipa[:m_hr.start()]
        sec_yun = before_ipa[m_hr.end():]
    else:
        sec_fanli = before_ipa

    # Parse 凡例
    for line in sec_fanli.splitlines():
        line = line.strip()
        if line.startswith('一　') or line.startswith('一 '):
            fanli.append(line)

    # Parse 各韻按語 (### heading)
    yun_blocks = re.split(r'^###\s+', sec_yun, flags=re.M)
    for blk in yun_blocks[1:]:
        lines = [l.strip() for l in blk.strip().splitlines() if l.strip()]
        if not lines:
            continue
        title = lines[0]
        body = '\n\n'.join(lines[1:])
        yun_notes.append({'title': title, 'body': body})

    # Parse 國際音標說明 -> ### 聲母 and ### 韻部
    if sec_ipa:
        m_sm = re.search(r'^###\s+聲母\s*$', sec_ipa, re.M)
        m_yb = re.search(r'^###\s+韻部\s*$', sec_ipa, re.M)
        sm_text = sec_ipa[m_sm.end():m_yb.start()] if (m_sm and m_yb) else ''
        yb_text = sec_ipa[m_yb.end():] if m_yb else ''

        def parse_table_and_notes(blk):
            rows = []
            notes = []
            in_notes = False
            for raw in blk.splitlines():
                l = raw.strip()
                if not l:
                    continue
                if l.startswith('|') and l.endswith('|'):
                    cells = [c.strip().replace('**', '') for c in l.strip('|').split('|')]
                    if all(re.match(r'^-+$', c.replace(' ', '')) for c in cells):
                        continue
                    rows.append(cells)
                elif l in ('註：', '注：', '註:', '注:'):
                    in_notes = True
                elif in_notes or not l.startswith('|'):
                    notes.append(l)
            return rows, notes

        ipa_initials, ipa_initial_notes = parse_table_and_notes(sm_text)
        ipa_rimes, ipa_rime_notes = parse_table_and_notes(yb_text)

    return {
        'fanli': fanli,
        'yunNotes': yun_notes,
        'ipaInitials': ipa_initials,
        'ipaInitialNotes': ipa_initial_notes,
        'ipaRimes': ipa_rimes,
        'ipaRimeNotes': ipa_rime_notes
    }


def parse_xy_table(full_excel_path: str):
    if not full_excel_path or not os.path.exists(full_excel_path):
        return []
    df_t = pd.read_excel(full_excel_path, sheet_name='小韻國際音標總表')
    rows = []
    last = None
    for _, r in df_t.iterrows():
        seq_raw = r['小韻序號']
        is_sub = pd.isna(seq_raw)
        if not is_sub:
            p = r['頁碼']
            page_str = str(int(p)) if isinstance(p, (int, float)) and not pd.isna(p) else s_clean(p)
            item = [
                str(int(seq_raw)),          # 0: seq
                page_str,                   # 1: page
                s_clean(r['韻部']),         # 2: yun
                s_clean(r['聲調']),         # 3: tone
                s_clean(r['七音']),         # 4: sheng
                s_clean(r['清濁']),         # 5: qz
                s_clean(r['聲母IPA']),      # 6: onsetIpa
                s_clean(r['韻母IPA']),      # 7: rimeIpa
                s_clean(r['國際音標']),     # 8: ipa
                s_clean(r['小韻頭字']),     # 9: head
                s_clean(r['反切'])          # 10: fq
            ]
            last = item
            rows.append(item)
        else:
            # 奉/微補分行
            ipa_full = s_clean(r['國際音標'])
            head = s_clean(r['小韻頭字'])
            onset_sub = 'ʋ' if ipa_full.startswith('ʋ') else ('fʱ' if ipa_full.startswith('fʱ') else '')
            rime_sub = ipa_full[len(onset_sub):] if onset_sub else ''
            rows.append([
                (last[0] + 'b') if last else '—',
                last[1] if last else '',
                last[2] if last else '',
                last[3] if last else '',
                last[4] if last else '',
                (last[5] + '（奉微補分）') if last else '奉微補分',
                onset_sub,
                rime_sub,
                ipa_full,
                head,
                last[10] if last else ''
            ])
    return rows


def build(excel_path: str, full_excel_path: str = '韻學驪珠完整版.xlsx', md_path: str = '韻學驪珠說明.md', out_dir: str = 'data'):
    if not os.path.exists(excel_path):
        raise FileNotFoundError(f'找不到檔案：{excel_path}')

    df = pd.read_excel(excel_path, sheet_name='韻學驪珠數據庫')
    df_xy = pd.read_excel(excel_path, sheet_name='小韻索引表')
    df_ck = pd.read_excel(excel_path, sheet_name='校勘記彙編')

    vols = ['上卷', '下卷']
    yuns = df['韻部'].dropna().astype(str).str.strip().drop_duplicates().tolist()
    tones = ['陰平', '陽平', '陰上', '中上', '陽上', '陰去', '陽去', '陰入', '陽入']
    shengs = ['宮', '商', '角', '徵', '羽', '變宮', '變徵']
    mods = ['穿牙', '捲舌']
    mouths = ['滿口', '撮口']
    qzs = ['清音', '濁音', '次濁音']
    htypes = ['首字', '普通', '北分○', '併見', '北分○・併見', '首字・併見']

    xy_id_to_idx = {}
    xiaoyuns = []
    for idx, r in df_xy.iterrows():
        xy_code = s_clean(r['小韻ID'])
        xy_id_to_idx[xy_code] = idx
        p = r['頁碼']
        page_str = str(int(p)) if isinstance(p, (int, float)) and not pd.isna(p) else s_clean(p)
        xiaoyuns.append([
            idx,
            xy_code,
            vols.index(s_clean(r['卷別'])),
            yuns.index(s_clean(r['韻部'])),
            tones.index(s_clean(r['聲調'])),
            shengs.index(s_clean(r['七音'])) if s_clean(r['七音']) in shengs else -1,
            mods.index(s_clean(r['發音修飾'])) if s_clean(r['發音修飾']) in mods else -1,
            mouths.index(s_clean(r['口形（呼）'])) if s_clean(r['口形（呼）']) in mouths else -1,
            qzs.index(s_clean(r['清濁'])) if s_clean(r['清濁']) in qzs else -1,
            s_clean(r['首字']),
            s_clean(r['南音切語']),
            s_clean(r['首字北音註記']),
            s_clean(r['南音IPA']),
            page_str,
            []
        ])

    entries = []
    code_to_eid = {}
    for idx, r in df.iterrows():
        xy_code = s_clean(r['小韻ID'])
        xy_idx = xy_id_to_idx[xy_code]
        xiaoyuns[xy_idx][14].append(idx)

        p = r['頁碼']
        page_str = str(int(p)) if isinstance(p, (int, float)) and not pd.isna(p) else s_clean(p)
        sheng_s = s_clean(r['七音'])
        mod_s = s_clean(r['發音修飾'])
        mouth_s = s_clean(r['口形（呼）'])
        qz_s = s_clean(r['清濁'])
        ht_s = s_clean(r['字頭類型'])
        entry_code = s_clean(r['條目ID'])
        code_to_eid[entry_code] = idx

        entries.append([
            idx, entry_code, vols.index(s_clean(r['卷別'])), page_str, xy_idx,
            yuns.index(s_clean(r['韻部'])), tones.index(s_clean(r['聲調'])),
            shengs.index(sheng_s) if sheng_s in shengs else -1,
            mods.index(mod_s) if mod_s in mods else -1,
            mouths.index(mouth_s) if mouth_s in mouths else -1,
            qzs.index(qz_s) if qz_s in qzs else -1,
            s_clean(r['字頭']), htypes.index(ht_s) if ht_s in htypes else 1,
            s_clean(r['南音切語']), s_clean(r['北音註記']), s_clean(r['釋義正文']),
            s_clean(r['校勘記']), s_clean(r['異體字']), s_clean(r['又音／兼收']),
            s_clean(r['南音IPA']), s_clean(r['原書底本字串'])
        ])

    errata = []
    for idx, r in df_ck.iterrows():
        entry_code = s_clean(r['條目ID'])
        p = r['頁碼']
        page_str = str(int(p)) if isinstance(p, (int, float)) and not pd.isna(p) else s_clean(p)
        note = s_clean(r['校勘記'])
        if note.startswith('按：') or note.startswith('注：'):
            cat = '按語／考釋'
        elif '七音' in note or '聲母' in note:
            cat = '七音／聲母'
        elif '清濁' in note or '口形' in note or '撮口' in note or '滿口' in note:
            cat = '清濁／口形'
        elif '反切' in note or '切語' in note or '叶' in note:
            cat = '反切／切語'
        elif '字頭' in note:
            cat = '字頭校改'
        elif '釋義' in note:
            cat = '釋義校改'
        else:
            cat = '其他校勘'

        errata.append({
            'id': idx + 1, 'code': entry_code, 'eid': code_to_eid.get(entry_code, -1),
            'vol': s_clean(r['卷別']), 'page': page_str, 'xyCode': s_clean(r['小韻ID']),
            'yun': s_clean(r['韻部']), 'tone': s_clean(r['聲調']), 'sheng': s_clean(r['七音']),
            'qz': s_clean(r['清濁']), 'char': s_clean(r['字頭']), 'defText': s_clean(r['釋義正文']),
            'note': note, 'cat': cat
        })

    yun_meta = []
    for yi, yname in enumerate(yuns):
        ye = [e for e in entries if e[5] == yi]
        yun_meta.append({
            'idx': yi, 'name': yname, 'vol': ye[0][2],
            'isRu': any(e[6] in (7, 8) for e in ye),
            'count': len(ye), 'xyCount': len(set(e[4] for e in ye))
        })

    xy_table = parse_xy_table(full_excel_path)
    docs = parse_md_docs(md_path)

    db = {
        'vols': vols, 'yuns': yuns, 'yunMeta': yun_meta, 'tones': tones,
        'shengs': shengs, 'mods': mods, 'mouths': mouths, 'qzs': qzs, 'htypes': htypes,
        'entries': entries, 'xiaoyuns': xiaoyuns, 'errata': errata,
        'xyTable': xy_table, 'docs': docs
    }

    os.makedirs(out_dir, exist_ok=True)
    json_str = json.dumps(db, ensure_ascii=False, separators=(',', ':'))

    json_path = os.path.join(out_dir, 'db.json')
    with open(json_path, 'w', encoding='utf-8') as f:
        f.write(json_str)

    js_path = os.path.join(out_dir, 'db.js')
    with open(js_path, 'w', encoding='utf-8') as f:
        f.write('window.YLZ_DB = ' + json_str.replace('</', '<\\/') + ';\n')

    print(f'完成！字條 {len(entries)}、小韻索引 {len(xiaoyuns)}、小韻總表 {len(xy_table)}、校勘記 {len(errata)}、凡例 {len(docs["fanli"])}、韻按 {len(docs["yunNotes"])}')
    print(f'  - {json_path} ({os.path.getsize(json_path)/1024:.1f} KB)')
    print(f'  - {js_path} ({os.path.getsize(js_path)/1024:.1f} KB)')


if __name__ == '__main__':
    excel = sys.argv[1] if len(sys.argv) > 1 else '韻學驪珠_規範數據庫.xlsx'
    full_excel = sys.argv[2] if len(sys.argv) > 2 else '韻學驪珠完整版.xlsx'
    md = sys.argv[3] if len(sys.argv) > 3 else '韻學驪珠說明.md'
    out = sys.argv[4] if len(sys.argv) > 4 else 'data'
    build(excel, full_excel, md, out)
