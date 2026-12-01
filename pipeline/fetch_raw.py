# Pull latest factsheet datasets for ALL funds (bulk, cursor-paginated, resumable).
import json, os, sys, time
from secapi import get_all, OutOfTime
OUT=sys.argv[1]; os.makedirs(OUT+"/_state",exist_ok=True)
jobs={
 "profiles":("general-info/profiles",{"fund_status":"Registered"}),
 "amcs":("general-info/amcs",{}),
 "urls":("factsheet/urls",{}),
 "risk":("factsheet/risk-spectrum",{"latest":"true"}),
 "statistics":("factsheet/statistics",{"latest":"true"}),
 "fees":("factsheet/fees",{"latest":"true"}),
 "allocation":("factsheet/asset-allocation",{"latest":"true"}),
 "top5":("factsheet/top5-holdings",{"latest":"true"}),
 "dividend":("factsheet/dividend-policy",{"latest":"true"}),
 "minimums":("factsheet/subscription-redemption-minimums",{"latest":"true"}),
 "performance":("factsheet/performance",{"latest":"true"}),
}
only=sys.argv[2:] or list(jobs)
for k in only:
    if os.path.exists(f"{OUT}/{k}.json"): continue
    p,q=jobs[k]; t=time.time()
    try:
        items=get_all(p,state=f"{OUT}/_state/{k}.json",**q)
    except OutOfTime:
        print(k,"paused (resumable)",flush=True); sys.exit(3)
    json.dump(items,open(f"{OUT}/{k}.json","w"),ensure_ascii=False)
    print(k,len(items),"rows",round(time.time()-t),"s",flush=True)
print("ALL DONE")
