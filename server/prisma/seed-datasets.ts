import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DATA_DIR = path.join(__dirname, "data");

/** Minimal RFC-4180 CSV parser supporting quoted fields and escaped quotes. */
function parseCsv(content: string): Array<Record<string, string>> {
  const rows: string[][] = [];
  let current: string[] = [];
  let field = "";
  let inQuotes = false;

  for (let i = 0; i < content.length; i++) {
    const ch = content[i];
    const next = content[i + 1];

    if (inQuotes) {
      if (ch === '"' && next === '"') {
        field += '"';
        i++;
      } else if (ch === '"') {
        inQuotes = false;
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      current.push(field.trim());
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && next === "\n") i++;
      current.push(field.trim());
      if (current.some((c) => c.length > 0)) {
        rows.push(current);
      }
      current = [];
      field = "";
    } else {
      field += ch;
    }
  }
  if (field.length > 0 || current.length > 0) {
    current.push(field.trim());
    if (current.some((c) => c.length > 0)) rows.push(current);
  }

  if (rows.length < 2) return [];
  const headers = rows[0].map((h) => h.replace(/^\uFEFF/, ""));
  return rows.slice(1).map((vals) => {
    const obj: Record<string, string> = {};
    headers.forEach((h, idx) => {
      obj[h] = vals[idx] ?? "";
    });
    return obj;
  });
}

function readCsvIfExists(fileName: string): Array<Record<string, string>> {
  const fullPath = path.join(DATA_DIR, fileName);
  if (!fs.existsSync(fullPath)) {
    console.warn(`[seed-datasets] File missing, skipping: ${fileName}`);
    return [];
  }
  return parseCsv(fs.readFileSync(fullPath, "utf8"));
}

function titleCase(str: string): string {
  return str
    .replace(/[_-]+/g, " ")
    .split(" ")
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

async function seedSaasBenchmarks() {
  const rows = readCsvIfExists("saas_benchmarks.csv");
  let count = 0;
  for (const r of rows) {
    if (!r.stage || !r.metric_name) continue;
    await prisma.saasBenchmark.upsert({
      where: { stage_metricName: { stage: r.stage, metricName: r.metric_name } },
      update: {
        p25: Number(r.p25),
        median: Number(r.median),
        p75: Number(r.p75),
        unit: r.unit,
        sourceName: r.source_name,
      },
      create: {
        stage: r.stage,
        metricName: r.metric_name,
        p25: Number(r.p25),
        median: Number(r.median),
        p75: Number(r.p75),
        unit: r.unit,
        sourceName: r.source_name,
      },
    });
    count++;
  }
  console.log(`[seed-datasets] Upserted ${count} SaaS benchmarks`);
}

async function seedGlobalVcInvestors() {
  const rows = readCsvIfExists("global_vc_investors.csv");
  let count = 0;
  for (const r of rows) {
    if (!r.name) continue;
    const stages = r.stages ? r.stages.split("|").map((s) => s.trim()).filter(Boolean) : [];
    const primaryType = (r.types?.split("|")[0] ?? "vc").replace(/_/g, " ");
    await prisma.investorDirectory.upsert({
      where: { name_region: { name: r.name, region: "global" } },
      update: {
        investorType: primaryType,
        country: r.country ? titleCase(r.country) : null,
        city: r.city ? titleCase(r.city) : null,
        stages,
        website: r.website || null,
        investments: Number(r.investments) || 0,
        exits: Number(r.exits) || 0,
      },
      create: {
        name: r.name,
        region: "global",
        investorType: primaryType,
        country: r.country ? titleCase(r.country) : null,
        city: r.city ? titleCase(r.city) : null,
        stages,
        sectors: ["Software", "SaaS", "AI"],
        website: r.website || null,
        investments: Number(r.investments) || 0,
        exits: Number(r.exits) || 0,
        sourceDataset: "Jakob/startup-funding-rounds-and-vc-investors",
      },
    });
    count++;
  }
  console.log(`[seed-datasets] Upserted ${count} global VC investors`);
}

async function seedIndianStartupFunding() {
  const rows = readCsvIfExists("indian_startup_funding.csv");
  const investorAgg = new Map<
    string,
    {
      name: string;
      cities: Set<string>;
      stages: Set<string>;
      sectors: Set<string>;
      amounts: number[];
      count: number;
    }
  >();

  let roundCount = 0;
  const maxRounds = 500;

  for (const r of rows) {
    const amount = Number(r.amount_usd);
    const hasValidAmount = Number.isFinite(amount) && amount > 0;
    const lead = r.lead_investor?.trim();

    if (lead && lead.toLowerCase() !== "undisclosed" && lead.length >= 2) {
      const existing = investorAgg.get(lead) ?? {
        name: lead,
        cities: new Set<string>(),
        stages: new Set<string>(),
        sectors: new Set<string>(),
        amounts: [],
        count: 0,
      };
      if (r.city) existing.cities.add(r.city);
      if (r.stage && r.stage.toLowerCase() !== "undisclosed") existing.stages.add(r.stage);
      if (r.sector) existing.sectors.add(r.sector);
      if (hasValidAmount) existing.amounts.push(amount);
      existing.count += 1;
      investorAgg.set(lead, existing);
    }

    if (roundCount < maxRounds && r.round_id && r.company_name && hasValidAmount) {
      await prisma.fundingBenchmarkRound.upsert({
        where: { externalId: `india-${r.round_id}` },
        update: {
          amountUsd: amount,
          stage: r.stage || null,
          sector: r.sector || null,
          leadInvestor: lead || null,
        },
        create: {
          externalId: `india-${r.round_id}`,
          companyName: r.company_name,
          region: "india",
          country: r.country || "India",
          city: r.city || null,
          sector: r.sector || null,
          stage: r.stage || null,
          year: Number(r.year) || null,
          amountUsd: amount,
          leadInvestor: lead || null,
          sourceDataset: "fliarbi/indian-startup-funding",
        },
      });
      roundCount++;
    }
  }

  // Upsert top 250 most active Indian lead investors
  const topInvestors = Array.from(investorAgg.values())
    .sort((a, b) => b.count - a.count)
    .slice(0, 250);

  for (const inv of topInvestors) {
    const minCheck = inv.amounts.length ? Math.min(...inv.amounts) : null;
    const maxCheck = inv.amounts.length ? Math.max(...inv.amounts) : null;
    await prisma.investorDirectory.upsert({
      where: { name_region: { name: inv.name, region: "india" } },
      update: {
        city: Array.from(inv.cities)[0] ?? null,
        stages: Array.from(inv.stages).slice(0, 6),
        sectors: Array.from(inv.sectors).slice(0, 6),
        investments: inv.count,
        checkSizeMin: minCheck,
        checkSizeMax: maxCheck,
      },
      create: {
        name: inv.name,
        region: "india",
        investorType: "vc",
        country: "India",
        city: Array.from(inv.cities)[0] ?? null,
        stages: Array.from(inv.stages).slice(0, 6),
        sectors: Array.from(inv.sectors).slice(0, 6),
        investments: inv.count,
        exits: 0,
        checkSizeMin: minCheck,
        checkSizeMax: maxCheck,
        sourceDataset: "fliarbi/indian-startup-funding",
      },
    });
  }

  console.log(
    `[seed-datasets] Upserted ${topInvestors.length} Indian investors and ${roundCount} verified funding rounds`,
  );
}

async function main() {
  await seedSaasBenchmarks();
  await seedGlobalVcInvestors();
  await seedIndianStartupFunding();
  console.log("[seed-datasets] Completed successfully!");
}

main()
  .catch((err) => {
    console.error("[seed-datasets] Error:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
