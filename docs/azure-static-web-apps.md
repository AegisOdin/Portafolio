# Deploy to Azure Static Web Apps

The site is a static Astro build, so it is served by Azure Static Web Apps on the Free plan. There is no server to maintain.

## Resources

| Item | Value |
|---|---|
| Subscription | Azure for Students |
| Resource group | `portafolio-rg` (East US 2) |
| Static Web App | `odingarra-portafolio`, Free plan |
| Default URL | `https://ashy-moss-056e64b0f.5.azurestaticapps.net` |
| GitHub secret | `AZURE_STATIC_WEB_APPS_API_TOKEN` (the app's deployment token) |

## How a deploy works

[`.github/workflows/deploy.yml`](../.github/workflows/deploy.yml) runs on every push to `master`:

1. Installs pnpm and Node from the versions pinned in the workflow.
2. Runs `pnpm install --frozen-lockfile` and `pnpm build`.
3. Copies `dist/.well-known/api-catalog` to `api-catalog.linkset` (see below).
4. Checks that `dist/` has `index.html`, `404.html`, `staticwebapp.config.json` and that copy.
5. Uploads `dist/` with `Azure/static-web-apps-deploy` (`skip_app_build: true`, so Azure does not build again).

A pull request against `master` gets its own preview URL, posted as a comment on the PR, and the preview is removed when the PR closes.

## Server behavior

[`public/staticwebapp.config.json`](../public/staticwebapp.config.json) is copied into `dist/` and replaces the old Nginx config:

- Security headers: HSTS, `nosniff`, `Referrer-Policy`, `X-Frame-Options`.
- RFC 8288 `Link` header pointing agents to `/index.md`, `/llms.txt`, the API catalog and the sitemap.
- `/sitemap.xml` redirects to `/sitemap-index.xml`.
- `/index.md` is served as `text/markdown`. Static Web Apps sets `Content-Type` only by file extension, so `/.well-known/api-catalog` is rewritten to the `.linkset` copy the workflow makes, which is served as `application/linkset+json`. `/llms.txt` is served as `text/plain`; changing `.txt` would also change `robots.txt`.
- Long-lived cache for fingerprinted files in `/_astro/`.
- Unknown paths return the custom `404.html` with status 404.

Not carried over: Static Web Apps cannot pick a response by the `Accept` header, so a request for `/` with `Accept: text/markdown` gets HTML. Agents can still find `/index.md` through the `Link` header. Azure handles compression itself.

## Custom domain

The domain's DNS is managed at name.com.

1. In the Azure portal, open `odingarra-portafolio` > **Custom domains** and add `www.odingarra.dev`. Create the CNAME record it shows (`www` → the default URL host).
2. Add the apex `odingarra.dev` with **TXT validation**, create the TXT record, then point the apex with an ALIAS/ANAME record to the default URL host.
3. Azure issues and renews the HTTPS certificates.

Change DNS only after the site has been checked on the default URL.

## Manual deploy

Run the workflow from **Actions** > **Deploy to Azure Static Web Apps** > **Run workflow**.
