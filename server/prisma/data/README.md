# FoundersIntel Reference Datasets (`server/prisma/data/`)

Place the downloaded CSV files in this folder so the seed/import script (`server/prisma/seed-datasets.ts`) can load them idempotently into PostgreSQL (`investor_directory` and `saas_benchmarks` global read-only reference tables).

## Required Files

| File Name | Source | Region / Focus |
| :--- | :--- | :--- |
| `global_vc_investors.csv` | [Jakob/startup-funding-rounds-and-vc-investors](https://huggingface.co/datasets/Jakob/startup-funding-rounds-and-vc-investors) | Global VC firms & funded startups |
| `indian_startup_funding.csv` | [fliarbi/indian-startup-funding](https://huggingface.co/datasets/fliarbi/indian-startup-funding) | Indian startup funding rounds & lead investors |
| `saas_benchmarks.csv` | [ChartMogul SaaS Benchmarks](https://chartmogul.com/benchmarks/) & [BVP Atlas](https://www.bvp.com/atlas) | Stage-wise SaaS benchmarks (`pre-seed`, `seed`, `series-a`) |

## Important Notes
- Keep curated/cleaned subsets (avoid committing huge raw 500 MB+ dumps).
- These tables are **global read-only reference data** — private organization data (`tasks`, `financial_records`, `budgets_and_expenses`, `pitches`, `investors`) remains strictly isolated per tenant (`organization_id`).
- If `*.csv` files are large, consider adding them to `.gitignore` once verified.
