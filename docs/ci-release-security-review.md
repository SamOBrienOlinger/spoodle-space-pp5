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
backend pinned to 930fa41b00aa5b0008bf82aab484b1754123553d. It records the actual checkout SHAs and lock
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

## Dependency remediation candidate (10 December 2026)

The exact 81-finding audit from artifact 16308534050 is the baseline. The
modernized install action now verifies the original candidate snapshot and
applies a version-controlled set of security pins. The obsolete MSW setup is
removed from Jest (component tests already mock API clients explicitly).
The unused serve dev dependency and its handler chain are removed from the
modernized manifest only. Unexpected component-test XHR calls fail closed.
Upgrade jest-dom to its maintained 6.x API. Pin loader-utils 2.0.4 and
websocket-driver 0.8.3, the patched floors from the archived advisory ranges.
Other scoped patches address brace-expansion, compression, js-yaml, lodash,
path-to-regexp, minimatch and external-editor's tmp dependency. The two
0.x compatibility overrides require explicit testing; the production server
uses built-in Node HTTP/HTTPS, not the development WebSocket server.
The candidate lock verifier rejects remaining removed chains and unexpected
patched versions. The audit gate is separate from build/functional results
and fails if any critical/high findings remain. No audit suppression or
forced major upgrade; inspect the resolved artifact before promotion.
CRA's webpack-dev-server, SVGO, old PostCSS and terser chains may require a
maintained build-tool migration, not untested major overrides. No dev server
or build tool should be exposed in production. Legacy Node and Python locks
are audited separately; Python candidate versions are pinned from the
successful prior integration and audited independently in this workflow.
Both root legacy dependency files remain unchanged. Candidate resolution
outputs checksums; pin the final verified snapshot before any merge.

The first remediation install failed with npm ETARGET: lodash 4.17.24 is
not published. Do not claim that version fixes anything. Query registry
versions for the minimum stable 4.x version strictly above 4.17.23. If
none exists, retain the finding and keep the release gate red. The
workflow now refuses to report an unresolved baseline lock as a
remediated audit. Legacy Node audit reported 229 findings (21 critical,
65 high, 132 moderate, 11 low). The Python audit reported 201 legacy
entries and 45 candidate entries (DRF and Pillow). The updated backend
pins DRF 3.18.2 and Pillow 13.0.0 from the scanner's fixed-version list.

Registry resolution selected published lodash 4.18.0, installed the patched
versions into the generated lock, and removed tmp entirely along with the
MSW/serve chains. The first verifier incorrectly demanded a tmp installation;
absence is preferable and now accepted. The resolved snapshot (artifact
16429536147, run 48595420000) is checksum-pinned for both component and
integrated jobs, not resolved anew. It is not a validated release lock until
npm ci, the SockJS loopback transport compatibility test, builds, audit and
functional matrix pass. The patched Python candidate scan (same workflow,
artifact 16428082893) reported zero known findings; legacy Python still has
201 raw entries. Do not equate scanner zero with a guarantee of security.

The first installed security candidate (run 48595819188, artifact
16429731469) returned 0 critical, 12 high, 48 moderate, 4 low (64 total).
The loopback SockJS test and all 40 component tests passed. The build failed
with lodash/template.js ReferenceError assignWith is not defined. The
maintainer's 4.18.1 release fixes the modular template defect and is the
fixed version in GHSA-r5fr-rjxr-66jc; do not revert to 4.17.21.
See https://github.com/lodash/lodash/releases/tag/4.18.1 and
https://github.com/lodash/lodash/issues/6167.
The next candidate also tests resolve-url-loader 5.0.0 (supports webpack 4+
and PostCSS 8, https://github.com/bholloway/resolve-url-loader/releases/tag/5.0.0)
and serialize-javascript 7.1.5, with PostCSS pinned to the already installed
8.5.34. These are explicit, candidate-only build-tool major overrides,
not a blanket npm audit force upgrade. Smoke-test their actual APIs, both
builds and browser matrix. Do not force SVGO/css-select or webpack-dev-server
major replacements into CRA's old configuration; remaining high findings
must be tracked as a build-tool migration release blocker.

## Audited, integrated security candidate snapshot

Run 48596547441 completed the patched candidate install, four build-tool
smoke tests, 40 component tests, both builds and the isolated static preview.
Its audit returned 0 critical, 8 high, 48 moderate and 4 low (60 total).
The separate high/critical release gate failed as intended. The modernized
and locked integration jobs in run 48596547516 both passed, including
the direct-backend CSRF/security gate. The candidate artifact's exact
package-lock SHA256 matches the modernized integration artifact, with the
patched Python lock and backend 930fa41. This commit pins that verified
snapshot and removes resolution from subsequent CI runs.
See dependency-security/verified-candidate.json for exact evidence.
Artifact 16429366872 is scheduled to expire 10 March 2027 at 16:44 UTC;
retain a copy and replace artifact retrieval with a repository-stored
reviewed lock before release. Never silently resolve new versions if missing.

The remaining eight high findings are @svgr/plugin-svgo, @svgr/webpack,
css-select, nth-check, svgo, webpack-dev-middleware, webpack-dev-server,
and react-scripts (a meta-vulnerability). They cluster in the legacy CRA
toolchain; the static production server does not use webpack's dev server.
The appropriate next step is a separate maintained build-tool migration
with parity tests, not forcing incompatible major versions into CRA.
The release gate remains red until remaining high/critical findings
are remediated. No risk acceptance, merging, deployment, DNS or production
database/credential changes are authorized by these results.

## Maintained-build migration to eliminate remaining high findings

The eight CRA toolchain findings are addressed by replacing react-scripts
with Vite 8.4.2 in the isolated candidate. React 17, React Router 5, Axios
1.22.0, Node server and API security contract are retained. Babel explicitly
transforms the existing JSX-in-.js files; standalone Jest 30 runs all existing
component tests. No Vite development server is used or exposed. The candidate
build only embeds the three public build flags and preserves root and Pages
project-prefix asset paths. The original root package.json/lock remain
unchanged for the legacy control until coordinated release approval.

The dependency verifier rejects the former SVG/CSS/webpack vulnerable chains
and the actual npm audit release gate still requires zero high/critical.
This first Vite candidate resolves standalone Jest packages once per job;
the resulting manifest/lock must be frozen and compared to integrated
evidence before promotion. There is no assumed vulnerability reduction
until a complete audit is returned.

The final CRA snapshot rerun 48597575237 had intermittent WebKit page errors
at navigation/session refresh despite successful security gates. The E2E
test now waits for page network idle before navigation or cookie changes;
it does not discard or waive page errors. The visual verification browser
system install timeout is extended from 4 to 10 minutes based on the
previous runner timeout. No application or authentication control is relaxed.

## Final audited Vite lock and remaining moderate findings (10 December 2026)

This section supersedes earlier CRA audit totals and artifact-expiry
limitations. The successful Vite candidate audit 48602327757, artifact
16430464458, and modernized integration 48602327752, artifact 16433150869,
used identical frontend lock SHA-256:

`622184facd6e70c8092759ed2da67f4ad53cf836a5f4898ce7c44e7d09772689`

The actual 501,126-byte lock is archived in Git at
`dependency-security/vite-candidate-package-lock.json`. Git blob SHA-1
476e2e6bbe1ad14e4e9973ff3fb8f6b31c38ee97 matches the audited archive.
The installer validates the committed SHA-256 manifest and runs npm ci,
with no download-artifact or npm install resolution. A one-time CI archive
job copied only the exact lock and checksum file to the existing draft
branch; its contents:write permission and job were removed immediately.
The legacy root manifest/lock remain unchanged as the regression control,
not the intended release dependencies. Promote the reviewed candidate into
the actual release manifests and update deploy/build workflows only with
separate coordinated release approval. A lock stored in a candidate folder
does not by itself modernize Heroku.

### Moderate severity assessment

The full candidate audit has 19 moderate package-level entries, zero
critical/high/low. Every affected resolved lock node (26 path occurrences)
has dev:true. The original audit includes three directly affected families
and 16 propagated testing/instrumentation package entries:

| Direct advisory family | Resolved dependency | Dependency path / review |
|---|---|---|
| Babel runtime-corejs3, GHSA-968p-4wvh-cqc8 | 7.15.4, fix floor 7.26.10 | Testing Library DOM 7.31.2 -> aria-query 4.2.2 -> Babel runtime; inefficient RegExp in transpiled named-group replace. Test a compatible 7.x patch, not a global override without tests. |
| glob, GHSA-3g3m-2fjr-6pw4, GHSA-qxr8-q827-836c, GHSA-c6wh-w8c3-cv3g | 13.0.7 in Jest; 10.5.0 in test-exclude | Cancellation/traversal and ignore pattern limits. Newer 13.x still has other advisories in the report; evaluate supported patched versions or test framework migration. No untrusted file patterns in this CI configuration. |
| minimatch, GHSA-g3hv-75wg-m249, GHSA-c859-jr93-m5j4 | 10.2.6 and 9.0.9 | Jest glob and Babel coverage test-exclude. Advisory range extends to 11.0.7, so patching across majors may break tooling; review supported parent updates and filesystem-pattern regressions. |

The propagated findings cover @jest/core, @jest/expect, @jest/globals,
@jest/reporters, @jest/transform, babel-jest, babel-plugin-istanbul,
jest, jest-circus, jest-cli, jest-config, jest-resolve-dependencies,
jest-runner, jest-runtime, jest-snapshot and test-exclude. npm's proposed
Jest/babel-jest downgrades must not be accepted blindly. No vulnerability
was suppressed or removed from the audit. Restrict CI to trusted inputs,
run tests in disposable runners, never expose dev servers, keep test
dependencies out of runtime, and continue auditing the entire lock.
A separate npm audit --omit=dev report verifies the runtime-only graph;
that is supplemental, not a substitute for the full audit. This review
does not authorize accepting the remaining risk or deploying.

### Infrastructure verification boundary

CI passed actual isolated PostgreSQL and temporary media tests, not hosted
database or Cloudinary credentials. There is no confirmed separate staging
Heroku app pair, database, or Cloudinary test account in the release evidence.
The legacy public hosts are NOT staging. The read-only public TLS diagnostic
job checks HTTPS/HTTP status, JSON shape, static HTML and a known public
Cloudinary image without recording response bodies or using credentials.
A public CDN response is not an authenticated Cloudinary Admin API ping.

Before release, use authenticated access to the actual dedicated staging
frontend and backend apps. Inspect Heroku app names, stack, releases, dynos
and add-ons (no config values). Confirm the database and Cloudinary test
account are separate from production before running commands. In an
authorized staging backend one-off dyno on the candidate release:
`python manage.py production_readiness --check-cloudinary --settings=spoodle_space.modernization_settings`.
This command performs SELECT 1, reads migration state, checks secure
cookie/storage configuration, and makes a read-only authenticated
Cloudinary API ping. Do not run migration or uploads against production.
Check staging HTTPS TLS certificate, same-origin /api JSON, no shared
caching of account responses, and real test-account authentication on
Chromium, Firefox and WebKit. Establish the exact staging URLs and access
first; no staging deployment, production configuration or DNS changes are
authorized here.

## Deployment manifest promotion (draft release preparation)

The root package.json and package-lock.json are now byte-identical to the
audited Vite manifest and lock under dependency-security. CI verifies the
root files against the review checksum before npm ci. Node 24 and npm 11
are declared in the deployment manifest (the CI runtime remains 24.22.3
and 11.19.1); the Heroku build log must confirm supported patch versions.
Archived legacy package files are only used by the legacy test control
and offline audit. Current Pages/visual/mobile workflows use Node 24.
The backend companion is pinned to a747561dbcc823ba8fb91ee7e4caeebd0bcf3cf6 with the audited
Python root requirements. The modernized matrix first migrates a populated
synthetic legacy schema, verifies retained record IDs/password hashes/media
references, checks deployment settings, collects static files, and runs the
browser/security matrix. Feed pagination now explicitly follows the first-party
proxy; tests exercise the real Load More button. The release phase rejects a
preview build or an incompatible backend contract before activating the
frontend. No live release, migration, config or DNS action is performed by CI.

## Release preparation repairs and local verification

The promotion commit f58bb137 removed the Vite HTML entry, standalone Jest
configuration/mocks, candidate manifest/lock/checksum, and Vite verifiers while
continuing to reference them. Restore these exact files from its parent;
the root manifest SHA-256 remains 7f8fb923cdb093dd877d02bfcefbd0ade93d3d97ad200df764521016d26791cb
and lock SHA-256 remains 622184facd6e70c8092759ed2da67f4ad53cf836a5f4898ce7c44e7d09772689.
Targeted Git attributes preserve these reviewed bytes on Windows and Linux.
The JSX transform now normalizes Windows paths; the responsive check selects
a stable application container ID rather than CRA-specific generated classes.

All list pagination, including dog records, profile posts and post comments,
follows backend next URLs through the same-origin API proxy. Both follow
callers address the profile's explicit owner_id (a user primary key), retaining
the profile ID for routes and state updates. Missing ownership fails closed.
Regression fixtures deliberately use different profile and user IDs.
Under Heroku, the frontend rejects unknown routing hosts/forwarded schemes and
redirects plain HTTP to HTTPS before serving the app or forwarding credentials.
The exact allowed public hosts are the existing Heroku frontend and canonical
SpoodleSpace domain; local HTTP integration is unaffected.

Local verification uses the reviewed Node 24.22.3/npm 11.19.1 runtime and exact
npm ci lock. Component tests, both live and Pages builds, asset/deep-link
checks, static preview isolation and browser layout checks are separate from
real PostgreSQL integration and authenticated hosted-service verification.
The final companion workflow pin includes the collectstatic compatibility,
user-owner serialization and Heroku HTTPS fixes. Exact-head CI must pass after
publication; local fixtures never establish live account or media readiness.
