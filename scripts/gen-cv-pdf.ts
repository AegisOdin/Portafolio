// Builds the one-page Spanish CV PDF (highlights and featured projects only) served by the site from src/data/cv.ts.
// Usage: node scripts/gen-cv-pdf.ts   (set CHROME to use another browser binary)
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { certification, contact, education, experience, languages, projects, skillName, skills, summary } from "../src/data/cv.ts";

const chrome = process.env.CHROME ?? "C:/Program Files/Google/Chrome/Application/chrome.exe";
const out = resolve(import.meta.dirname, "../public/CV_Neftali_Odin_Garcia.pdf");
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;");
const bare = (url: string) => url.replace(/^https:\/\/(www\.)?/, "").replace(/\/$/, "");
const link = (url: string) => `<a href="${url}">${bare(url)}</a>`;

const jobs = experience
  .map(
    (j) => `<div class="row"><h3>${esc(j.title.es)}, ${esc(j.org)}</h3><span>${j.period.es}</span></div>
<p class="meta">${esc(j.mode.es)} | ${esc(j.tech.join(", "))}</p>
<ul>${(j.highlights ?? j.groups.flatMap((g) => g.bullets).slice(0, 4)).map((b) => `<li>${esc(b.es)}</li>`).join("")}</ul>`,
  )
  .join("");

// Spa Be Perfect is already described under Experience.
const items = projects
  .filter((p) => p.featured && p.slug !== "spa-be-perfect")
  .map(
    (p) => `<div class="keep"><div class="row"><h3>${esc(p.name.es)} <small>${esc(p.org.es)}</small></h3><span>${p.period.es}</span></div>
<p>${esc(p.summary.es)} <em>${esc(p.stack.join(", "))}.</em></p></div>`,
  )
  .join("");

const html = `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>CV - ${contact.name}</title><style>
@page { size: Letter; margin: 0.42in 0.55in; }
* { margin: 0; padding: 0; box-sizing: border-box; }
body { font: 9pt/1.18 Calibri, Carlito, Arial, sans-serif; color: #111; }
h1 { font-size: 19pt; line-height: 1.1; }
h2 { font-size: 10.5pt; margin: 6pt 0 2pt; border-bottom: 0.75pt solid #555; text-transform: uppercase; break-after: avoid; }
h3 { font-size: 9.8pt; } h3 small { font-weight: 400; font-size: 9pt; color: #444; }
.more { margin-top: 5pt; }
.row { display: flex; justify-content: space-between; gap: 12pt; margin-top: 4pt; break-after: avoid; }
.row span { white-space: nowrap; }
.meta, em { color: #444; font-style: normal; } .meta { break-after: avoid; }
ul { padding-left: 12pt; } li { break-inside: avoid; } .keep { break-inside: avoid; }
a { color: inherit; text-decoration: none; }
</style></head><body>
<h1>${contact.name}</h1>
<p>Desarrollador Full Stack | Desarrollador Odoo</p>
<p>${contact.location} | ${contact.phone} | <a href="mailto:${contact.email}">${contact.email}</a></p>
<p>${link(contact.site)} | ${link(contact.github)} | ${link(contact.linkedin)}</p>
<h2>Perfil profesional</h2><p>${esc(summary.es)}</p>
<h2>Experiencia</h2>${jobs}
<h2>Proyectos</h2>${items}
<p class="more"><b>Más en ${link(contact.site)}:</b> ${esc(projects.filter((p) => !p.featured && p.slug !== "portafolio").map((p) => p.name.es).join(", "))}. El sitio se despliega en Azure Static Web Apps con GitHub Actions.</p>
<h2>Habilidades</h2>${skills.filter((s) => s.key !== "Coursework").map((s) => `<p><b>${esc(s.label.es)}:</b> ${esc(s.items.map((i) => skillName(i, "es")).join(", "))}</p>`).join("")}
<h2>Educación e idiomas</h2>
<div class="row"><h3>${education.degree.es}, ${education.school}</h3><span>${education.period.es}</span></div>
<p>${languages.es} · ${certification}</p>
</body></html>`;

const dir = mkdtempSync(join(tmpdir(), "cv-"));
try {
  const page = join(dir, "cv.html");
  writeFileSync(page, html);
  execFileSync(chrome, ["--headless=new", "--disable-gpu", `--user-data-dir=${join(dir, "profile")}`, "--no-pdf-header-footer", `--print-to-pdf=${out}`, pathToFileURL(page).href], { stdio: "ignore" });
  console.log(`${out} (${Math.round(statSync(out).size / 1024)} KB)`);
} finally {
  rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
