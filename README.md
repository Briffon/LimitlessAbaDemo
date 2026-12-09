# Limitless AI demo

Early standalone prototype for an ABA scheduling demonstration. Use exclusively fictional data. This is not production software and is not a claim of HIPAA compliance.

## Run locally

The Dell host default is Node 20. Microsoft recommends Node 24 or newer for current Teams SDK tooling. Install dependencies, then put the project-local Node 24 binary first on PATH:

```sh
cd /home/source/limitless-ai-demo
npm install --legacy-peer-deps
export PATH="$PWD/node_modules/node/bin:$PATH"
npm test
npm run build
npm run dev
```

Open http://127.0.0.1:5173 on the same machine. The API listens on localhost:3978 and creates an ignored demo.sqlite file. This initial view shows a fixed recurring sample, not a date-aware scheduler.

## Status and safety

See [PROGRESS.md](PROGRESS.md). Editing, requests, coverage, Teams, Playground, XLSX and production authentication are not yet implemented. There is no authentication; do not expose the demo to a network or use real information. No real Teams tenant is connected.

The installed ExcelJS dependency currently has a high-severity transitive unzipper advisory; XLSX import is not implemented and must not be enabled for untrusted files without resolving this issue. The install currently requires legacy peer resolution.
