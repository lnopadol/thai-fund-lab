import requests, time, json, os
B="https://api.sec.or.th/v2/fund"
S=requests.Session()
KEY=os.environ.get("SEC_API_KEY")  # GitHub Actions; locally a proxy injects the key
if KEY: S.headers["Ocp-Apim-Subscription-Key"]=KEY
DEADLINE=float(os.environ.get("FETCH_DEADLINE","0")) or None  # epoch secs; stop early (resumable)
class OutOfTime(Exception): pass
def _get(path, p):
    for attempt in range(6):
        r=S.get(f"{B}/{path}", params=p, timeout=90)
        if r.status_code in (421,429) or r.status_code>=500:
            time.sleep(int(r.headers.get("Retry-After",0) or 0) or 3*(attempt+1)); continue
        break
    if r.status_code==204: return {"items":[],"next_cursor":""}
    r.raise_for_status(); return r.json()
def get_all(path, state=None, **params):
    """Cursor-paginate. If state (file path) is given, progress is checkpointed and resumable."""
    st={"items":[],"cursor":None,"done":False}
    if state and os.path.exists(state): st=json.load(open(state))
    while not st["done"]:
        if DEADLINE and time.time()>DEADLINE:
            if state: json.dump(st,open(state,"w"),ensure_ascii=False)
            raise OutOfTime(path)
        p=dict(params); p["page_size"]=100
        if st["cursor"]: p["next_cursor"]=st["cursor"]
        d=_get(path,p); items=d.get("items") or []
        st["items"]+=items; st["cursor"]=d.get("next_cursor")
        if not st["cursor"] or not items: st["done"]=True
        if state and len(st["items"])%2000<100: json.dump(st,open(state,"w"),ensure_ascii=False)
    if state: json.dump(st,open(state,"w"),ensure_ascii=False)
    return st["items"]
