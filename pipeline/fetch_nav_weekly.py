# Weekly NAV snapshot for ALL funds: one date per week (Friday, falling back to Thu/Wed if empty)
import json, os, sys, datetime as dt
from secapi import get_all
OUT=sys.argv[1]; os.makedirs(OUT,exist_ok=True)
start=dt.date.fromisoformat(sys.argv[2]); end=dt.date.fromisoformat(sys.argv[3]) if len(sys.argv)>3 else dt.date.today()
d=start+dt.timedelta(days=(4-start.weekday())%7)  # first Friday
while d<=end:
    wk=d.isoformat()
    if not os.path.exists(f"{OUT}/{wk}.json"):
        got=None
        for back in range(0,4):
            day=d-dt.timedelta(days=back)
            items,_=get_all("daily-info/nav",start_nav_date=day.isoformat(),end_nav_date=day.isoformat())
            if len(items)>200: got=(day,items); break
        if got:
            day,items=got
            rows=[[i["proj_id"],i["fund_class_name"],i["last_val"],i.get("net_asset")] for i in items if i.get("last_val")]
            json.dump({"date":day.isoformat(),"rows":rows},open(f"{OUT}/{wk}.json","w"))
            print(wk,day,len(rows),flush=True)
        else: print(wk,"none",flush=True)
    d+=dt.timedelta(days=7)
