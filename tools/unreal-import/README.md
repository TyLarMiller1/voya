# Unreal import kit

Brings the whole prototype into an Unreal Engine 5 project in one run. The steps are in
[`UNREAL_START_HERE.md`](../../UNREAL_START_HERE.md).

| File | Runs where | What |
| --- | --- | --- |
| `import_all.py` | inside the Unreal Editor (`py import_all.py --repo <repo>`) | imports textures, builds the master materials and MIs, imports every SM_/SK_ FBX with its takes, the sounds and the 38 DataTables, and builds one level per set |
| `dl_plan.py` | anywhere (plain Python 3) | the import plan from the repo alone; `npm run unreal:plan` (and `npm test`) fails on anything it cannot resolve |
| `gen_structs.mjs` | Node, run by `npm run export:unreal` | writes the row structs of every DataTable into the plugin; `npm test` fails on a stale header |
| `DistortedLightData/` | copy into `<Project>/Plugins` | the C++ row structs `FDL<Table>Row` (`/Script/DistortedLightData.DL<Table>Row`) |
