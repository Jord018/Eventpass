# ADR 0002: SonarCloud Quality Gate

Date: 2026-12-18
Status: Accepted

## Context

The approved quality gate (design doc section 9.1) must block merges. SonarCloud project
`Jord018_Eventpass` in organization `scannerapp` was created and `SONAR_TOKEN` added to the
repository secrets. The CI job `quality` scans with `sonar.qualitygate.wait=true`.

## Decision

Use SonarCloud's built-in **Sonar way** gate. Its conditions (read from the SonarCloud API on
2026-12-18) cover every approved threshold:

| Approved threshold | Sonar way condition on new code |
| --- | --- |
| New Bugs = 0 | Reliability rating worse than A fails; any new bug lowers the rating below A |
| New Vulnerabilities = 0 | Security rating worse than A fails; any new vulnerability lowers the rating below A |
| Reliability / Security / Maintainability rating = A | `new_reliability_rating`, `new_security_rating`, `new_maintainability_rating` > A fails |
| Coverage >= 80% | `new_coverage` < 80 fails |
| Duplication <= 3% | `new_duplicated_lines_density` > 3 fails |
| Security Hotspots Reviewed = 100% | `new_security_hotspots_reviewed` < 100 fails |

A custom gate with explicit `new_bugs = 0` and `new_vulnerabilities = 0` conditions would only
restate the rating rule. It is not created, because it would need organization admin access in
SonarCloud and may need a paid plan.

## Consequences

- The very first analysis of a project has no new-code baseline, so the gate reports `NONE` and the
  `quality` job fails once. Later analyses compare against the baseline.
- If SonarCloud changes the Sonar way definition, this mapping must be re-checked.

## Addendum (2026-12-18): coverage gaps closed in Vitest

Two gaps against design doc sections 9.1 and 9.2 were found by reading the gate status from the
SonarCloud API:

- Sonar way skips the coverage and duplication conditions when new code has fewer than 20 lines
  (the last analysis evaluated 4 of 6 conditions). A small untested change could pass the gate.
- Section 9.2 targets (unit coverage >= 80%, critical business logic >= 90%) were not enforced.

Decision: `pnpm test:unit` fails below 80% lines, statements, functions or branches
(`--coverage.thresholds.*`), on every commit regardless of size. Duplication under 20 new lines
stays unchecked (accepted; a custom gate needs organization admin access).
The 90% critical-logic thresholds are added per folder (reservation, ticket, payment, checkin,
worker; named worker-kit before K-16) in the phase that creates each module, because empty folders have no coverage to
measure.
