# SpoodleSpace full-stack restoration — release gate

The Pages workflow deliberately enables REACT_APP_PAGES_PREVIEW=true. Do not remove the disclosure or enable API writes on a static host. The public domain currently serves that preview (PR #47).

Target architecture: https://spoodlespace.socialfabricsoftware.com -> Heroku React/Node frontend -> same-origin /api proxy -> Django/DRF Heroku backend -> existing PostgreSQL and Cloudinary. Keep the GitHub Pages project URL https://samobrienolinger.github.io/spoodle-space-pp5/ as the separate preview once its current custom domain is removed. Do not alter unrelated DNS, mail or verification records.

## Prerequisites
- Inspect both actual Heroku app names, stack, releases, dynos, buildpacks, add-ons and config variable **names** using the authenticated Heroku dashboard. Do not print config values. Confirm the exact API origin, and set API_TARGET on the frontend if it differs from the legacy hostname. Set REACT_APP_API_ORIGIN at frontend build time to the same origin for pagination.
- Preserve the existing PostgreSQL add-on and Cloudinary account. Make and verify a database backup before migrations. Run backend production-readiness command, migration checks and deploy checks in staging. Never fall back to SQLite in production.
- Modernize in stages. The isolated candidate workflow generates a Node 24, Axios 1 and CRA 5 candidate lockfile; review audit, test and build outputs before committing it and updating all Node-version CI pins. CRA 5 is only an interim compatibility bridge; migrate to maintained build tooling separately. Do not merge a generated lockfile without review.
- Use supported Heroku-24 (or compatible supported newer stack after staging validation). Node 24 and Python 3.12 are proposed compatibility targets. Actual platform settings must be inspected; code changes alone do not change the Heroku stack.
- Test live-mode build with an isolated PostgreSQL database and test account, including sign-up, sign-in, user endpoint, access/refresh cookie expiry, logout, text and image posts, pagination, likes, comments, follows, dog records, owner-only modifications, invalid images, 401/403/5xx, desktop/mobile Chromium, Firefox and WebKit. Confirm uploads against an explicitly designated Cloudinary test environment, not production personal data. Do not count mocked browser responses as end-to-end live authentication.
- Verify old Heroku address, API JSON (not an HTML fallback), HTTPS and certificate, no preview banner in live mode, no request to the direct API from browser, and no caching of account/API responses. Confirm backend auth and CSRF review before DNS switch.

## Cutover
1. Add the custom domain to the **frontend** Heroku app. Enable ACM if available; copy the exact DNS target Heroku assigns. Do not guess it from the app name.
2. Use a staging hostname first if needed. Validate existing account data and live API. Keep the current Pages public hostname until the release is verified.
3. Remove the custom domain from GitHub Pages (Settings -> Pages) and redeploy its preview with the project base path. Check preview banner, deep links, assets and zero API transmissions on the project URL.
4. Replace only the existing Cloudflare CNAME for spoodlespace with the Heroku-assigned DNS target, initially DNS only. Wait for ACM to show valid and test HTTPS before announcing the cutover. If subsequently proxying, use Full (strict), never Flexible; do not cache /api.
5. Confirm the canonical frontend works on spoodlespace.socialfabricsoftware.com, and update preview account links only after that live address is verified. Record old DNS target and release IDs so that the previous configuration can be restored. Do not roll back a database migration blindly.

No production config values or stored data belong in the repository.
