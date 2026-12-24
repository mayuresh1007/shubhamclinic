import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = process.cwd();

function listSourceFiles(relDir: string): string[] {
  const fullDir = path.join(ROOT, relDir);
  const out: string[] = [];
  for (const entry of readdirSync(fullDir)) {
    const entryPath = path.join(fullDir, entry);
    const stat = statSync(entryPath);
    if (stat.isDirectory()) {
      out.push(...listSourceFiles(path.relative(ROOT, entryPath)));
    } else if (/\.(ts|tsx)$/.test(entry)) {
      out.push(path.relative(ROOT, entryPath).replace(/\\/g, "/"));
    }
  }
  return out;
}

describe("Modular monolith boundary enforcement (Clinic vs Pharmacy)", () => {
  it("prevents Clinic UI/routes from importing Pharmacy modules or calling /api/pharmacy", () => {
    const clinicFiles = [
      ...listSourceFiles("src/app/clinic"),
      ...listSourceFiles("src/components/clinic"),
      ...listSourceFiles("src/app/api/clinic"),
      ...listSourceFiles("src/app/api/patients"),
    ];

    const violations: string[] = [];
    for (const file of clinicFiles) {
      const content = readFileSync(path.join(ROOT, file), "utf8");
      if (/@\/components\/pharmacy\//.test(content)) {
        violations.push(`${file}: imports @/components/pharmacy/*`);
      }
      if (/@\/lib\/pharmacy\//.test(content)) {
        violations.push(`${file}: imports @/lib/pharmacy/*`);
      }
      if (/\/api\/pharmacy/.test(content)) {
        violations.push(`${file}: references /api/pharmacy`);
      }
      if (/href=["'`]\/pharmacy/.test(content)) {
        violations.push(`${file}: links directly to /pharmacy`);
      }
    }

    expect(violations).toEqual([]);
  });

  it("prevents Pharmacy UI/routes from importing Clinic UI or calling /api/clinic or /api/patients", () => {
    const pharmacyFiles = [
      ...listSourceFiles("src/app/pharmacy"),
      ...listSourceFiles("src/components/pharmacy"),
      ...listSourceFiles("src/app/api/pharmacy"),
    ];

    const violations: string[] = [];
    for (const file of pharmacyFiles) {
      const content = readFileSync(path.join(ROOT, file), "utf8");
      if (/@\/components\/clinic\//.test(content)) {
        violations.push(`${file}: imports @/components/clinic/*`);
      }
      if (/\/api\/clinic/.test(content)) {
        violations.push(`${file}: references /api/clinic`);
      }
      if (/\/api\/patients/.test(content)) {
        violations.push(`${file}: references /api/patients`);
      }
      if (/href=["'`]\/clinic/.test(content)) {
        violations.push(`${file}: links directly to /clinic`);
      }
    }

    expect(violations).toEqual([]);
  });
});
