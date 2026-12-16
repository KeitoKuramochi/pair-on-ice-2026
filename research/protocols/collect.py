#!/usr/bin/env python3
"""event index pages (idx/*.htm) -> sources.csv (pairs SP/FS Judges Details PDF URLs)"""
import re,glob,os,csv
rows=[]
for f in sorted(glob.glob(os.path.join(os.path.dirname(__file__),'idx','*.htm'))):
    se,ev=os.path.basename(f)[:-4].split('_'); t=open(f,encoding='utf-8',errors='ignore').read()
    if 'WebContentNotFound' in t: continue
    base=f'https://www.isuresults.com/results/season{se}/{ev}/'
    season=f'20{se[:2]}-{se[2:]}'
    # new format
    new=re.findall(r'href=(FSK[XP]PAIRS-{13}(QUAL|FNL-)[^ >]*?_JudgesDetailsperSkater\.pdf)',t)
    if new:
        for h,k in new: rows.append((ev,season,'SP' if k=='QUAL' else 'FS',base+h))
        continue
    # old format: after "Pairs" row, the first two Judges Score pdf links
    i=t.find('>Pairs')
    if i<0: continue
    seg=t[i:]
    links=re.findall(r'HREF="([^"]+\.pdf)"[^>]*>Judges Score',seg,re.I)[:2]
    for s,h in zip(('SP','FS'),links): rows.append((ev,season,s,base+h))
w=csv.writer(open(os.path.join(os.path.dirname(__file__),'sources_all.csv'),'w'))
w.writerow(['event','season','segment','url'])
w.writerows(rows)
print(len(rows),len({r[0] for r in rows}))
