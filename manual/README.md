# PRTF-edit manual

The manual published at <https://christianlarsen.github.io/prtf-edit/>, made with
[Starlight](https://starlight.astro.build). Merging a change in `manual/` into `main` publishes it
(`.github/workflows/deploy-docs.yaml`).

- Pages: `src/content/docs/`. The sidebar is in `astro.config.mjs`.
- Screenshots: `public/screenshots/`, made by [`scripts/manual-screenshots`](../scripts/manual-screenshots/README.md).
- Links and images start with `/prtf-edit/`, the site's base path.

To see it while writing (needs Node.js 22 or later):

```sh
cd manual
npm install
npm run dev        # http://localhost:4321/prtf-edit/
npm run build      # the site, in dist/
```
