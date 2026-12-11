# Development dependency remediation

This change starts from deployed frontend commit `6471927e64ac3726d28e1f8005c5010a13c9143d`. The current npm audit reported 19 moderate development findings, with no production findings. Three advisory roots accounted for the propagated Jest findings:

| Development package | Previous versions | Pinned replacement |
| --- | --- | --- |
| `@babel/runtime-corejs3` | 7.15.4 | 7.29.17 |
| `glob` | 10.5.0, 13.0.7 | 14.0.9 |
| `minimatch` | 9.0.9, 10.2.6 | 11.0.12 |

The Babel helper remains on major 7. Registry metadata contains no patched glob 10/13 or minimatch 9/10 release for these advisories. Glob 14 is the nearest patched major and already uses minimatch 11. Exact overrides limit these replacements to the affected major ranges. Jest, babel-jest and jest-environment-jsdom remain at 30.5.2; this is also the current Jest release. All replacements support the pinned Node 24 verification environment.

The application dependency declarations are unchanged. All 81 production package records, including versions, resolved URLs, integrity values and dependency metadata, are identical to the deployed source. Every added, removed or changed dependency record is development-only. No application, proxy, backend, database schema, storage, runtime or deployment setting is changed.

The canonical manifest and lock are copied byte-for-byte into `vite-candidate-package.json` and `vite-candidate-package-lock.json`; `vite-candidate.sha256` records their hashes. The lock verifier checks that the three patched packages remain development-only and rejects vulnerable or unexpected versions. Current full and production-only npm audits both report zero findings at every severity.

The candidate CI requires a complete clean audit, component tests with actual Istanbul coverage collection, and dedicated tests for the synchronous glob APIs used by Jest discovery/runtime/coverage and the synchronous/asynchronous glob and include/exclude behavior used by Istanbul. The final security job also requires the candidate build and browser verification job to have succeeded. All PR workflows, including isolated PostgreSQL integration, must pass before merge; an audit result alone is insufficient release evidence.

These are development tool changes. Updating repository locks does not require a production deployment. Keep any later deployment behind the existing backup and coordinated release gates.
