# Transform raw SEC datasets into site/data/index.json + site/data/hist/*.json
import json, os, re, glob, sys, datetime as dt
RAW=sys.argv[1]; SITE=sys.argv[2]; NAVDIR=sys.argv[3] if len(sys.argv)>3 else f"{RAW}/nav"
os.makedirs(f"{SITE}/data/hist",exist_ok=True)
L=lambda k: json.load(open(f"{RAW}/{k}.json")) if os.path.exists(f"{RAW}/{k}.json") else []
def num(x):
    try: return None if x in (None,"") else round(float(x),4)
    except: return None
def latest(rows, key):
    out={}
    for r in rows:
        k=key(r); 
        if k not in out or (r.get("start_date") or "")>(out[k].get("start_date") or ""): out[k]=r
    return out
def grouped_latest(rows, key):
    """rows belonging to the newest start_date per key"""
    best={}
    for r in rows:
        k=key(r); s=r.get("start_date") or ""
        if k not in best or s>best[k][0]: best[k]=(s,[r])
        elif s==best[k][0]: best[k][1].append(r)
    return {k:v[1] for k,v in best.items()}
def amc_short(n):
    n=(n or "").upper()
    for w in ["ASSET MANAGEMENT","COMPANY","LIMITED","PUBLIC","(THAILAND)","CO.,","LTD.","LTD","FUND MANAGEMENT","SECURITIES","INVESTMENT MANAGEMENT"]: n=n.replace(w," ")
    n=re.sub(r"\s+"," ",n).strip()
    return " ".join(w if len(w)<=4 and w.isalpha() and w in ("SCB","UOB","MFC","BBL","KTAM","TMB","LH","KKP","BCAP","TISCO","ASSETFUND","KSAM","XSPRING","AIA") else w.title() for w in n.split()) or None
prof=[p for p in L("profiles") if p.get("proj_retail_type")=="R" and p.get("proj_term_flag")!="Y"]
amcs={a["unique_id"]:amc_short(a["comp_name_en"]) for a in L("amcs")}
CK=lambda r:(r["proj_id"],r.get("fund_class_name") or "main")
risk=latest(L("risk"),lambda r:r["proj_id"])
stats=latest(L("statistics"),CK)
divs=latest(L("dividend"),CK)
urls=latest(L("urls"),CK); urls_p=latest(L("urls"),lambda r:r["proj_id"])
fees=grouped_latest(L("fees"),CK)
alloc=grouped_latest(L("allocation"),lambda r:r["proj_id"])
top5=grouped_latest(L("top5"),lambda r:r["proj_id"])
perf=grouped_latest(L("performance"),CK)
TYPE={"ตราสารทุน":"Equity","ผสม":"Mixed","ตราสารหนี้":"Fixed income","ทรัพย์สินทางเลือก":"Alternative"}
REG={"1":"Foreign","3":"Thailand","4":"Thailand + Foreign"}
PER={"3 months":"3m","6 months":"6m","year to date":"ytd","1 year":"1y","3 years":"3y","5 years":"5y","10 years":"10y","inception date":"si"}
PT={"ผลตอบแทนกองทุนรวม":"ret","ผลตอบแทนตัวชี้วัด":"bret","ค่าเฉลี่ยในกลุ่มเดียวกัน":"peer","ความผันผวนของกองทุนรวม":"sd","ความผันผวนของตัวชี้วัด":"bsd"}
FEE={"Total Fee and Expense":"ter","Management Fee":"mgmt","Front-end Fee":"front","Back-end Fee":"back"}
AN={"ตราสารทุน":"Equities","หุ้นสามัญ":"Common stocks","หุ้น":"Stocks","ตราสารหนี้":"Bonds","พันธบัตร":"Government bonds","หุ้นกู้":"Corporate bonds",
    "เงินฝากธนาคาร":"Bank deposits","เงินฝาก":"Deposits","หน่วยลงทุน":"Fund units","อื่นๆ":"Other","อื่น ๆ":"Other","หนี้สินอื่น":"Other liabilities",
    "ทรัพย์สินอื่น":"Other assets","ทรัพย์สินอื่นและหนี้สินอื่น":"Other assets & liabilities","สินทรัพย์และหนี้สินอื่น":"Other assets & liabilities",
    "เงินฝากธนาคาร และอื่นๆ":"Deposits & other","เงินฝาก และอื่นๆ":"Deposits & other","เงินฝากและอื่นๆ":"Deposits & other","ตราสารอนุพันธ์":"Derivatives",
    "สัญญาซื้อขายล่วงหน้า":"Forward contracts","หน่วยของกองทุนรวม":"Fund units","หน่วยลงทุนของกองทุนรวมตราสารทุน":"Equity fund units",
    "เงินฝากธนาคารประเภทออมทรัพย์":"Savings deposits","บัญชีเงินฝากออมทรัพย์":"Savings deposits","เงินฝาก/ตั๋วแลกเงิน":"Deposits / bills",
    "เงินฝาก หรือตราสารหนี้ที่สถาบันการเงินเป็นผู้ออก":"Bank deposits / bank-issued debt","ตั๋วเงินคลัง":"Treasury bills","ทองคำ":"Gold"}
def tax_of(p):
    t=p.get("fund_class_tax_incentive_type") or ""; a=(p.get("fund_class_name") or "")+" "+(p.get("proj_abbr_name") or "")
    if "SSF" in t or re.search(r"SSF",a): return "SSF"
    if "ESG" in t and "Thai" in t or re.search(r"THAIESG|TESG",a.upper()): return "Thai ESG"
    if "RMF" in a.upper() or "เลี้ยงชีพ" in (p.get("proj_name_th") or ""): return "RMF"
    return None
def safe(i): return re.sub(r"[^A-Za-z0-9_-]","_",i.replace("|","__"))
# NAV history
navfiles=sorted(glob.glob(f"{NAVDIR}/*.json")); series={}
for f in navfiles:
    d=json.load(open(f))
    if not d["date"]: continue
    for pid,cls,v,aum in d["rows"]:
        series.setdefault((pid,cls or "main"),[]).append((d["date"],v,aum))
nav_as_of=max((json.load(open(f))["date"] or "") for f in navfiles) if navfiles else None
funds=[]; seen=set()
for p in prof:
    k=CK(p)
    if k in seen: continue
    seen.add(k); pid,cls=k
    code=cls if cls!="main" else p["proj_abbr_name"]
    nm=(p.get("proj_name_en") or "")+" "+(p.get("proj_name_th") or "")
    ty=TYPE.get(p.get("policy_desc"),"Other")
    if re.search(r"money market|ตลาดเงิน",nm,re.I): ty="Money market"
    rs=risk.get(pid,{}).get("risk_spectrum") or ""; m=re.match(r"RS(\d)",rs); rk=int(m.group(1)) if m else None
    e={"id":f"{pid}|{cls}","code":code,"abbr":p["proj_abbr_name"],"name_en":(p.get("proj_name_en") or "").strip() or None,
       "name_th":(p.get("proj_name_th") or "").strip() or None,"amc":amcs.get(p.get("unique_id")) or amc_short(p.get("comp_name_en")),
       "type":ty,"region":REG.get(p.get("invest_country_flag")),"risk":rk,"risk_plus":rs in("RS81","RS8+"),"tax":tax_of(p),
       "hedge":p.get("exchange_rate_protection_policy"),"feeder":p.get("feederfund_master_fund"),"class_desc":(p.get("fund_class_detail") or None)}
    pr=perf.get(k) or []
    for key in ("ret","bret","peer","sd"): e[key]={}
    e["cal"]={}
    for r in pr:
        t=PT.get(r["performance_type_desc"]); per=r["reference_period"]; v=num(r["performance_value"])
        if not t or v is None: continue
        if per in PER:
            if t in e: e[t][PER[per]]=v
        elif re.fullmatch(r"\d{4}",per) and t=="ret": e["cal"][per]=v
    st=stats.get(k,{})
    e.update({"mdd":num(st.get("maximum_drawdown")),"sharpe":num(st.get("sharpe_ratio")),"beta":num(st.get("beta")),"recovery":st.get("recovering_period"),"ytm":num(st.get("yield_to_maturity")),"duration":st.get("portfolio_duration_period")})
    fz={}
    for r in fees.get(k,[]):
        for en,short in FEE.items():
            if en in r["fee_type_desc"]: fz[short]=num(r.get("actual_value") if r.get("actual_value") is not None else r.get("rate"))
    e["fees"]=fz
    dv=divs.get(k,{}).get("dividend_policy"); e["dividend"]= True if dv=="Y" else False if dv=="N" else None
    e["alloc"]=[[AN.get((r["asset_name"] or "").strip(),(r["asset_name"] or "").strip()),num(r["asset_ratio"])] for r in sorted(alloc.get(pid,[]),key=lambda r:r["asset_seq"] or 0) if r.get("asset_name")]
    e["top5"]=[[(r["asset_name"] or "").strip(),num(r["asset_ratio"])] for r in sorted(top5.get(pid,[]),key=lambda r:r["asset_seq"] or 0) if r.get("asset_name")][:5]
    u=urls.get(k) or urls_p.get(pid) or {}
    e["factsheet_url"]=u.get("pdf_factsheet") or u.get("amc_url_factsheet")
    s=sorted(series.get(k,[]))
    if s:
        e["nav"],e["nav_date"],e["aum"]=s[-1][1],s[-1][0],s[-1][2]
    e["has_hist"]=len(s)>=8
    if e["has_hist"]:
        e["hist"]=safe(e["id"])+".json"
        json.dump({"id":e["id"],"d":[x[0] for x in s],"v":[x[1] for x in s]},open(f"{SITE}/data/hist/{e['hist']}","w"),separators=(",",":"))
    # drop empty dicts/None to keep file small
    e={a:b for a,b in e.items() if b not in (None,{},[],"")}
    funds.append(e)
fs_dates=[r.get("start_date") for r in L("statistics") if r.get("start_date")]
out={"generated":dt.datetime.now(dt.timezone.utc).strftime("%Y-%m-%dT%H:%MZ"),"nav_as_of":nav_as_of,
     "factsheet_as_of":max(fs_dates) if fs_dates else None,"source":"SEC Thailand Open API (api.sec.or.th)","funds":funds}
json.dump(out,open(f"{SITE}/data/index.json","w"),ensure_ascii=False,separators=(",",":"))
print(len(funds),"funds;",sum(1 for f in funds if f.get("has_hist")),"with history; nav_as_of",nav_as_of)
