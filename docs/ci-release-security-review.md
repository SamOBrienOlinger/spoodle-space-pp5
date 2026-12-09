# CI release diagnostics and dependency security review

No production dependency files, settings, credentials, data or DNS are changed.
Both PRs must remain drafts until their exact-head release gates are reviewed.

## Reproducible frontend candidate

The install action reuses run 48310071560 artifact candidate-dependency-resolution
(ID 16287163297) after verifying the manifest and lock SHA256 hashes. The lock
resolved Axios 1.22.0, CRA 5.0.1, Babel 7.29.17 and Node 24.22.3/npm 11.19.1.
It runs npm ci, not npm install; the old root lock remains unchanged in Git.
The snapshot is currently scheduled to expire on 9 March 2027 at 13:14 UTC. Artifact retention is finite: if the snapshot expires, the job intentionally
fails rather than silently re-resolve. Archive the exact verified package.json
and package-lock.json in a dedicated candidate directory in a subsequent
reviewed commit; keep the checksums. The Python candidate is resolved separately
and its actual lock is uploaded; it is not yet a reproducible release lock.

## Baseline candidate audit (9 December 2026)

The archived report records 81 findings: 3 critical, 27 high, 43 moderate, 8 low.
Counts include transitive tooling and do not establish production reachability.
No force-upgrade is authorized. Prioritize:

- loader-utils 2.0.0 (build loaders): test 2.0.4 or newer compatible 2.x; see
  GHSA-76p3-8jx3-jpfq, GHSA-3rfm-jhwj-7488, GHSA-hhq3-ff78-jv3g.
- @xmldom/xmldom 0.7.5 (MSW/interceptors test stack): audit lists multiple XML
  issues through 0.8.14. Migrate MSW and verify fixtures, or test a scoped
  compatible fixed override after dependency review; do not assume compatibility.
- websocket-driver 0.7.5 (sockjs / webpack-dev-server): audit includes issues
  below 0.8.3. Replace/upgrade the dev server chain; verify version constraints.
  Production serves built assets with server.js, not webpack-dev-server.
- path-to-regexp 1.8.0 (React Router): evaluate compatible 1.9+ within major 1,
  verify route matching and deep links; lodash 4.17.21: evaluate fixed >=4.17.24.
- Review node-fetch 2.6.6 and compression 1.7.4 for compatible patched releases
  and their actual use; prioritize any path bundled in the client or loaded
  by the production Node process.
- CRA 5 is interim only. Plan a maintained build-system migration rather than
  indiscriminate major overrides. Assess legacy Python and modern candidate
  locks independently with pip-audit before selecting a release.

## Release verification

The isolated workflow runs both existing locked and modernized stacks, with
backend pinned to c804a726574f9c3914dc65599d9ad10a4d50d418. It records the actual checkout SHAs and lock
hashes, separates Django/proxy readiness and browser stages, captures synthetic
failure diagnostics, tests invalid password/refresh and checks direct-backend
hostile-origin writes separately. A security gate failure must be investigated,
not disabled. Local HTTP does not establish real HTTPS/CSRF production readiness.
The static preview stays separate; its deploy job only runs on main outside PRs.

Production verification remains a separate approval: backups, PostgreSQL and
Cloudinary connectivity, TLS, authentication/CSRF, Heroku stack and release
review. No production service is touched in CI.

## CSRF authentication correction

Both stacks previously accepted a hostile-origin direct request carrying a
valid JWT cookie (201). The companion API now enforces Django CSRF validation
on unsafe REST requests and rejects non-same-origin browser evidence.
The proxy validates incoming Origin/Referer and Fetch Metadata before
translating validated evidence to the API's own origin. Axios obtains a
CSRF token from the same-origin /api/csrf/ endpoint before unsafe methods;
no token is persisted or attached to an external URL. The preview interceptor
still rejects all API requests, including bootstrap. Test-only fixture routes
supply synthetic tokens; the actual integrated suite uses Django cookies and
tokens, with real browser login, creation, refresh, and both privacy choices.
The frontend and backend changes must be released together after separate
HTTPS staging verification, not independently. No production data changes.
