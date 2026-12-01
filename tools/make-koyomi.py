#!/usr/bin/env python3
"""旧暦の月の表と二十四節気の表を天文計算で作り、src/koyomi-data.mjs に書き出す。

  pip install ephem   （PyEphem。暦の計算に使う。ネットから天体暦を取りに行かない）
  python3 tools/make-koyomi.py

決まり（天保暦にならう。国立天文台などが旧暦を出すときと同じ考え方）
  - 日本時間（UTC+9）で、新月（朔）の瞬間を含む日を1日（ついたち）とする
  - 中気（太陽の黄経が30度の倍数）を含む月に、その中気の月の番号を付ける
      冬至(270°)=11月、大寒(300°)=12月、雨水(330°)=1月、春分(0°)=2月 …
  - 冬至の月から次の冬至の月までが13か月になる年は、その間で最初に中気を含まない月を閏月にする
    （2033年問題は、この決め方で「閏11月」になる。日本カレンダー暦文化振興協会の推奨と同じ）
作り直すのは、範囲を広げたいときだけ。
"""
import json
import math
from datetime import datetime, timedelta, timezone
from pathlib import Path

import ephem

JST = timezone(timedelta(hours=9))
START_YEAR, END_YEAR = 1990, 2070  # この範囲の暦を作る（前後に余裕を持って計算する）

SEKKI = ['春分', '清明', '穀雨', '立夏', '小満', '芒種', '夏至', '小暑', '大暑', '立秋', '処暑', '白露',
         '秋分', '寒露', '霜降', '立冬', '小雪', '大雪', '冬至', '小寒', '大寒', '立春', '雨水', '啓蟄']


def to_dt(d):
    return ephem.Date(d).datetime().replace(tzinfo=timezone.utc)


def sun_lon(d):
    s = ephem.Sun(d)
    return math.degrees(ephem.Ecliptic(s, epoch=d).lon) % 360


def find_term(start, target):
    """start 以降で太陽黄経が target 度になる瞬間（ephem.Date）"""
    d = ephem.Date(start)
    step = 1.0
    prev = (sun_lon(d) - target + 180) % 360 - 180
    while True:
        n = ephem.Date(d + step)
        cur = (sun_lon(n) - target + 180) % 360 - 180
        if prev < 0 <= cur:
            lo, hi = d, n
            for _ in range(50):
                mid = ephem.Date((lo + hi) / 2)
                if (sun_lon(mid) - target + 180) % 360 - 180 < 0:
                    lo = mid
                else:
                    hi = mid
            return ephem.Date(hi)
        d, prev = n, cur


def jst_date(d):
    return to_dt(d).astimezone(JST).date()


def main():
    # 二十四節気（15度ごと）
    terms = []
    d = ephem.Date(f'{START_YEAR - 1}/12/1')
    end = ephem.Date(f'{END_YEAR + 1}/2/1')
    # 最初の目標：今の黄経の次の15度
    lon = sun_lon(d)
    target = (math.floor(lon / 15) + 1) * 15 % 360
    while d < end:
        t = find_term(d, target)
        terms.append((to_dt(t).astimezone(JST), int(target)))
        d = ephem.Date(t + 10)
        target = (target + 15) % 360

    # 朔（新月）
    moons = []
    d = ephem.Date(f'{START_YEAR - 1}/10/1')
    while d < ephem.Date(f'{END_YEAR + 1}/3/1'):
        n = ephem.next_new_moon(d)
        moons.append(n)
        d = ephem.Date(n + 1)
    month_starts = [jst_date(m) for m in moons]

    # 中気（30度の倍数）の日付
    chuki = [(t.date(), lon) for t, lon in terms if lon % 30 == 0]

    def chuki_in(i):
        s, e = month_starts[i], month_starts[i + 1]
        return [lon for (dd, lon) in chuki if s <= dd < e]

    # 中気 → 月の番号
    def month_no(lon):
        return ((lon // 30 + 2) % 12) or 12  # 0°(春分)=2月, 330°(雨水)=1月, 270°(冬至)=11月

    n = len(month_starts) - 1
    info = [chuki_in(i) for i in range(n)]
    winter = [i for i in range(n) if 270 in info[i]]  # 冬至を含む月

    months = {}  # i -> (月の番号, 閏か)
    for a, b in zip(winter, winter[1:]):
        leap_i = None
        if b - a == 13:
            leap_i = next(i for i in range(a + 1, b) if not info[i])
        no = 11
        months[a] = (11, False)
        for i in range(a + 1, b):
            if i == leap_i:
                months[i] = (no, True)
            else:
                no = no % 12 + 1
                months[i] = (no, False)

    # 旧暦の年：1月（閏でない）が始まるたびに年が進む。年の数字は、その1月1日の新暦の年とする
    rows = []
    year = None
    for i in sorted(months):
        no, leap = months[i]
        if no == 1 and not leap:
            year = month_starts[i].year
        if year is None:
            continue
        if not (START_YEAR <= month_starts[i].year <= END_YEAR):
            continue
        saku = to_dt(moons[i]).astimezone(JST).strftime('%H%M')
        rows.append(f"{month_starts[i].strftime('%Y%m%d')}{saku}{year:04d}{no:02d}{1 if leap else 0}")
    # 最後の月の終わり（次の月の1日）
    last_i = max(i for i in months if START_YEAR <= month_starts[i].year <= END_YEAR)
    rows_end = month_starts[last_i + 1].strftime('%Y%m%d')

    term_rows = [f"{t.strftime('%Y%m%d%H%M')}{SEKKI.index(SEKKI[lon // 15]):02d}"
                 for t, lon in terms if START_YEAR <= t.year <= END_YEAR]

    # 月の満ち欠け（新月・上弦・満月・下弦）の時刻
    phases = []
    for kind, fn in ((0, ephem.next_new_moon), (1, ephem.next_first_quarter_moon), (2, ephem.next_full_moon), (3, ephem.next_last_quarter_moon)):
        d = ephem.Date(f'{START_YEAR}/1/1')
        while d < ephem.Date(f'{END_YEAR + 1}/1/1'):
            n = fn(d)
            t = to_dt(n).astimezone(JST)
            if START_YEAR <= t.year <= END_YEAR:
                phases.append((t, kind))
            d = ephem.Date(n + 1)
    phases.sort()
    phase_rows = [f"{t.strftime('%Y%m%d%H%M')}{k}" for t, k in phases]

    out = Path(__file__).resolve().parent.parent / 'src' / 'koyomi-data.mjs'
    out.write_text(
        '// tools/make-koyomi.py が作るファイル（手で直さない）\n'
        f'// 旧暦の月：「新暦の1日(8桁) 新月の時刻・日本時間(4桁) 旧暦の年(4桁) 月(2桁) 閏なら1」 {START_YEAR}〜{END_YEAR}年\n'
        f'export const MONTHS = {json.dumps(" ".join(rows))};\n'
        f'export const MONTHS_END = {json.dumps(rows_end)};\n'
        '// 二十四節気：「日本時間の日時(12桁) 節気の番号(2桁、SEKKI の並び)」\n'
        f'export const SEKKI = {json.dumps(SEKKI, ensure_ascii=False)};\n'
        f'export const TERMS = {json.dumps(" ".join(term_rows))};\n'
        '// 月の満ち欠け：「日本時間の日時(12桁) 0=新月 1=上弦 2=満月 3=下弦」\n'
        f'export const PHASES = {json.dumps(" ".join(phase_rows))};\n',
        encoding='utf-8')
    leaps = [r for r in rows if r.endswith('1')]
    print(f'{out} に {len(rows)}か月・{len(term_rows)}節気を書き出しました')
    print('閏月：', ' '.join(f'{r[12:16]}年閏{int(r[16:18])}月({r[:8]})' for r in leaps if 2020 <= int(r[12:16]) <= 2040))


if __name__ == '__main__':
    main()
