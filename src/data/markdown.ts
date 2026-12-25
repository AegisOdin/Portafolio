// English Markdown sections shared by /index.md and /llms.txt.
import { experience, projects, skills } from "./cv";

export const experienceMd = experience
  .map((job) => {
    const head = `### ${job.title.en} - ${job.org} (${job.period.en})\n\n${job.mode.en}.${job.intro ? ` ${job.intro.en}` : ""}`;
    const groups = job.groups.map((g) => {
      const list = g.bullets.map((b) => `- ${b.en}`).join("\n");
      return g.title ? `#### ${g.title.en}\n\n${list}` : list;
    });
    return [head, ...groups, `Stack: ${job.tech.join(", ")}`].join("\n\n");
  })
  .join("\n\n");

export const projectsMd = projects
  .map((p) =>
    [
      `### ${p.name.en}`,
      "",
      `- Organization: ${p.org.en}`,
      `- Role: ${p.role.en}`,
      `- Period: ${p.period.en}`,
      ...(p.url ? [`- URL: ${p.url}`] : []),
      `- Summary: ${p.summary.en}`,
      `- Stack: ${p.stack.join(", ")}`,
    ].join("\n"),
  )
  .join("\n\n");

export const skillsMd = skills
  .map((s) => `- ${s.label.en}: ${s.items.join(", ")}`)
  .join("\n");
