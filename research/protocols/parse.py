#!/usr/bin/env python3
"""pdf/*.pdf (ISU Judges Details per Skater, pairs) -> elements.csv, pcs.csv, data_private/protocols_teams.csv
Re-run: python3 parse.py   (needs pdftotext). Names go ONLY to data_private; research CSVs use T001..."""
import re,csv,subprocess,glob,os,sys
H=os.path.dirname(os.path.abspath(__file__))
PRIV=os.path.abspath(os.path.join(H,'..','..','data_private','protocols_teams.csv'))
src={}
for r in csv.DictReader(open(os.path.join(H,'sources.csv'))): src[f"{r['event']}_{r['segment']}"]=r
HDR=re.compile(r'^\s*(\d+)\s+(.+?)\s+([A-Z]{3})\s+(\d+)\s+(\d+\.\d\d)\s+(\d+\.\d\d)\s+(\d+\.\d\d)\s+(-?\d+\.\d\d)\s*$')
NUM=r'(?:-?\d+|-)'
# 審判 7〜9 人（2026 の一部大会は 8 人）。足りない列は空欄にする。無効要素は判定が「-」
EL=re.compile(r'^\s*(\d+)\s+(\S+)((?:\s+[^\s\d-][^\s]*)*)\s+(\d+\.\d\d)\s*(x?)\s+(-?\d+\.\d\d)\s+((?:'+NUM+r'\s+){6,8}'+NUM+r')(?:\s+(-?\d+\.\d\d))?\s*$')
PC=re.compile(r'^\s*(Composition|Presentation|Skating Skills)\s+(\d\.\d\d)\s+((?:\d+\.\d\d\s+){6,8}\d+\.\d\d)\s+(\d+\.\d\d)\s*$')
teams={};elements=[];pcs=[];bad=[];perf=0
def tid(name):
    if name not in teams: teams[name]=f"T{len(teams)+1:03d}"
    return teams[name]
for pdf in sorted(glob.glob(os.path.join(H,'pdf','*.pdf'))):
    key=os.path.basename(pdf)[:-4]
    if key not in src: continue
    ev,season,seg=src[key]['event'],src[key]['season'],src[key]['segment']
    txt=subprocess.run(['pdftotext','-layout',pdf,'-'],capture_output=True,text=True).stdout
    cur=None; nel=0
    for ln in txt.splitlines():
        if not ln.strip(): continue
        m=HDR.match(ln)
        if m:
            cur=dict(rank=int(m[1]),team=tid(m[2].strip()+'|'+ev+'|'+season) if False else None,name=m[2].strip(),nation=m[3]); 
            cur['code']=tid(cur['name']); perf+=1; continue
        if cur is None: continue
        m=EL.match(ln)
        if m:
            info=m[3].split()
            if m[5]: info.append('x')
            mk=[('' if v=='-' else v) for v in m[7].split()]; mk+=['']*(9-len(mk))
            elements.append([ev,season,seg,cur['rank'],cur['code'],int(m[1]),m[2],' '.join(info),m[4],m[6]]+mk+[m[8] or '']); continue
        m=PC.match(ln)
        if m:
            v=m[3].split(); v+=['']*(9-len(v)); pcs.append([ev,season,seg,cur['rank'],cur['code'],m[1]]+v+[m[4],m[2]]); continue
        if re.match(r'^\s*\d+\s+\S+.*\d+\.\d\d\s+-?\d+\.\d\d\s',ln) and not ln.strip().startswith(('Rank','Judges')):
            bad.append((key,ln.strip()[:120]))
elements.sort(key=lambda r:(r[0],r[2],r[3],r[5]))
J=[f'j{i}' for i in range(1,10)]
with open(os.path.join(H,'elements.csv'),'w',newline='') as f:
    w=csv.writer(f); w.writerow(['event','season','segment','rank','team_code','element_no','element_code','info','base_value','goe_panel']+J+['score']); w.writerows(elements)
with open(os.path.join(H,'pcs.csv'),'w',newline='') as f:
    w=csv.writer(f); w.writerow(['event','season','segment','rank','team_code','component']+J+['panel_score','factor']); w.writerows(pcs)
os.makedirs(os.path.dirname(PRIV),exist_ok=True)
with open(PRIV,'w',newline='') as f:
    w=csv.writer(f); w.writerow(['team_code','name']); [w.writerow([c,n]) for n,c in teams.items()]
print(f"performances={perf} elements={len(elements)} pcs_rows={len(pcs)} teams={len(teams)} bad_lines={len(bad)}")
for b in bad[:20]: print('BAD',b)
