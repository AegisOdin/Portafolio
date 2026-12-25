import type { APIRoute } from "astro";
import { certification, contact, education, languages, summary } from "../data/cv";
import { experienceMd, projectsMd, skillsMd } from "../data/markdown";

const body = `---
title: Neftali Odin Garcia Ramirez - Full Stack Developer
description: Full stack and Odoo developer and final-year Computer Systems Engineering student based in Morelia, Mexico. Python, SQL, TypeScript, FastAPI, NestJS, React, Vue and Odoo ERP.
image: ${contact.site}/og.png
canonical: ${contact.site}/
language: es-MX
---

# ${contact.name}

${summary.en} Based in ${contact.location}. Open to internships, professional internships, junior software engineering roles and freelance projects.

## Primary Actions

- HTML portfolio: ${contact.site}/
- Markdown homepage: ${contact.site}/index.md
- LLM-friendly summary: ${contact.site}/llms.txt
- CV PDF: ${contact.site}${contact.cv}
- Email: mailto:${contact.email}
- Phone: ${contact.phoneHref}
- GitHub: ${contact.github}
- LinkedIn: ${contact.linkedin}

## Identity

- Full name: ${contact.name}
- Role: Full Stack Developer / Desarrollador Full Stack
- Location: ${contact.location} (GMT-6)
- Languages: ${languages.en}
- Education: ${education.degree.en}, ${education.school}, ${education.period.en}
- Status: Available

## Experience

${experienceMd}

## Projects

${projectsMd}

## Technical Skills

${skillsMd}

## Certification

- ${certification}

## Contact

For hiring inquiries, professional collaboration, or technical questions, reach out by email at ${contact.email} or through LinkedIn.

## Machine-Readable Resources

- Discovery catalog: ${contact.site}/.well-known/api-catalog
- Sitemap index: ${contact.site}/sitemap-index.xml
- Robots policy: ${contact.site}/robots.txt
- HTML responses advertise these resources with RFC 8288 Link headers.
`;

export const GET: APIRoute = () =>
  new Response(body, { headers: { "Content-Type": "text/markdown; charset=utf-8" } });
