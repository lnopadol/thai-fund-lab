# Fund Lab — a practice pad for mixing Thai mutual funds

A public, beginner-friendly page: add up to 12 Thai mutual funds, set weights, and see how the mix
balances return against risk (volatility, worst drop, diversification, fees, past scenarios).
Export the finished plan as PDF, CSV or a share link.

- Site: `docs/` (static, GitHub Pages)
- Data: SEC Thailand Open API (api.sec.or.th), refreshed weekly by `.github/workflows/refresh.yml`
  (needs repository secret `SEC_API_KEY`).
- Pipeline: `pipeline/` — `fetch_raw.py` (factsheets), `fetch_nav.py` (weekly NAV snapshots, kept in
  `pipeline/nav/`), `build_index.py` (builds `docs/data/`).

Education only — not investment advice.
