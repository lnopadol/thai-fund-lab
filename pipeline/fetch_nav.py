# NAV snapshots for ALL funds on chosen dates: month-ends (older history) + weekly Fridays (recent 3y).
# Each date = one bulk query; falls back up to 3 days earlier for holidays. Resumable (skips existing files).
import json, os, sys, datetime as dt
from secapi import get_all, OutOfTime
OUT=sys.argv[1]; os.makedirs(OUT,exist_ok=True)
start=dt.date.fromisoformat(sys.argv[2]); weekly_from=dt.date.fromisoformat(sys.argv[3])
end=dt.date.fromisoformat(sys.argv[4]) if len(sys.argv)>4 else dt.date.today()-dt.timedelta(days=2)
def last_bday_of_month(y,m):
    d=(dt.date(y+(m==12),m%12+1,1)-dt.timedelta(days=1))
    while d.weekday()>4: d-=dt.timedelta(days=1)
    return d
targets=[]; y,m=start.year,start.month
while dt.date(y,m,1)<weekly_from:
    targets.append(last_bday_of_month(y,m)); y,m=(y+(m==12),m%12+1)
d=weekly_from+dt.timedelta(days=(4-weekly_from.weekday())%7)
while d<=end: targets.append(d); d+=dt.timedelta(days=7)
from concurrent.futures import ThreadPoolExecutor
REFRESH=set(targets[-2:])  # recent snapshots may be partial (NAV is published with a lag): always re-fetch
def one(t):
    f=f"{OUT}/{t.isoformat()}.json"
    old=json.load(open(f)) if os.path.exists(f) else None
    if old and t not in REFRESH: return
    got=None
    for back in range(4):
        day=t-dt.timedelta(days=back)
        items=get_all("daily-info/nav",start_nav_date=day.isoformat(),end_nav_date=day.isoformat())
        if len(items)>200: got=(day,items); break
    rows=[[i["proj_id"],i["fund_class_name"],i["last_val"],i.get("net_asset")] for i in (got[1] if got else []) if i.get("last_val")]
    if old and len(old["rows"])>=len(rows): return
    json.dump({"date":got[0].isoformat() if got else None,"rows":rows},open(f,"w"))
    print(t,got[0] if got else None,len(rows),flush=True)
paused=False
with ThreadPoolExecutor(int(os.environ.get("NAV_WORKERS","6"))) as ex:
    for fut in [ex.submit(one,t) for t in targets]:
        try: fut.result()
        except OutOfTime: paused=True
if paused: print("paused",flush=True); sys.exit(3)
print("ALL DONE")
