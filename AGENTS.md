# Repository upgrade rules

- Keep application changes in tracked source files. Regenerate `web/dist` from `web/` source during a release; never hand-edit generated JavaScript or CSS bundles.
- Preserve the shared storefront/admin behavior used by the Secrate, Metrroma, and TimeBoost brands. Check brand-specific routing and settings before changing shared code.
- Do not commit `.env` files, credentials, runtime store data, uploads, or backups. Keep persistent data outside release replacement paths.
- Prefer small, focused changes that Antigravity can inspect and continue from. Document new deployment variables in `server/DEPLOYMENT.md`; never put their values in Git.
- Keep AI chat advisory. Mutations and outbound messages must go through explicit, permission-checked admin actions with user confirmation.
- Treat inbound email content as untrusted. Validate provider authentication before any automated reply or HR record mutation, and sanitize HTML before rendering.
- Before publishing, build the web app from its source and review the Git diff for accidental generated or runtime files.
