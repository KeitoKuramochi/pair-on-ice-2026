#!/usr/bin/env python3
"""elements.csv / pcs.csv の要約統計を表示（README の数値の出どころ）"""
import csv,collections,statistics as st,re,os
H=os.path.dirname(os.path.abspath(__file__))
E=list(csv.DictReader(open(f'{H}/elements.csv')));P=list(csv.DictReader(open(f'{H}/pcs.csv')))
def kind(c):
    c=re.sub(r'[<>!*]','',c)
    if 'ChSq' in c: return 'ChSq 振付シークエンス'
    if 'StSq' in c: return 'StSq ステップ'
    if 'Tw' in c: return 'Tw ツイスト'
    if 'Th' in c: return 'Th スロージャンプ'
    if 'Li' in c: return 'Li リフト'
    if 'Ds' in c: return 'Ds デススパイラル'
    if 'Sp' in c: return 'Sp スピン'
    if '+' in c or 'SEQ' in c: return 'ジャンプ連続/シークエンス'
    if re.match(r'^\d[A-Za-z]+$',c): return '単独ジャンプ'
    return 'その他'
print('events',len({r['event'] for r in E}),'performances',len({(r['event'],r['segment'],r['rank']) for r in E}),'elements',len(E),'pcs rows',len(P))
nj=lambda r,p:[float(r[f'j{i}']) for i in range(1,10) if r[f'j{i}']!='']
marks=[int(r[f'j{i}']) for r in E for i in range(1,10) if r[f'j{i}']!='']
print('GOE marks',len(marks),'PCS marks',sum(len(nj(r,0)) for r in P))
k=collections.defaultdict(list)
for r in E:k[kind(r['element_code'])].append(r)
print('| 種類 | 件数 | パネルGOE平均 | 標準偏差 | 審判間sd(平均) |')
for n,l in sorted(k.items(),key=lambda x:-len(x[1])):
    g=[float(r['goe_panel']) for r in l if r['j1']!='']
    s=[st.pstdev(nj(r,0)) for r in l if len(nj(r,0))>=7]
    print(f'| {n} | {len(l)} | {st.mean(g):.2f} | {st.pstdev(g):.2f} | {st.mean(s):.2f} |')
print('GOE分布',sorted(collections.Counter(marks).items()))
print('mean/sd all marks',round(st.mean(marks),3),round(st.pstdev(marks),3))
print('judge mean',[round(st.mean([int(r[f'j{i}']) for r in E if r[f'j{i}']!='']),2) for i in range(1,10)])
print('by season perf',{s:len({(r['event'],r['segment'],r['rank']) for r in E if r['season']==s}) for s in sorted({r['season'] for r in E})})
print('info',collections.Counter(r['info'] for r in E).most_common(8))
print('no-value elements (all judges "-")',sum(1 for r in E if r['j1']==''))
pm=[x for r in P for x in nj(r,0)];print('PCS marks mean/sd',round(st.mean(pm),2),round(st.pstdev(pm),2),'within-panel sd',round(st.mean([st.pstdev(nj(r,0)) for r in P]),3))
for c in ['Composition','Presentation','Skating Skills']:
    v=[float(r['panel_score']) for r in P if r['component']==c];print(c,len(v),round(st.mean(v),2),round(st.pstdev(v),2))
print('top codes',collections.Counter(re.sub(r'[<>!*]','',r['element_code']) for r in E).most_common(12))
