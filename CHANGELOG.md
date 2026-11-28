# Changelog

All notable changes to Training Coach. Versions match `ha-addon/config.yaml` and
`GET /health`. Semantic versioning: patch = fixes, minor = features.

## 1.1.0 — 2026-11-28

- AI features now run on **Claude Sonnet 5.5** through one shared helper (low
  effort, room for thinking tokens, refusal fallback to Sonnet 5, and failures fall
  back to the deterministic picks as before). Token usage is logged per call.
- New `GET /health` endpoint: status, app version, database check.
- Startup schema migrations: the database upgrades itself on boot, with a backup
  taken first whenever there is something to change.
- Version is now tracked in `src/lib/version.ts`, kept in sync with the add-on
  config by a test.

## 1.0.0 — 2026-07

- First deployed release: mesocycle engine, scheduling around hockey, logging,
  history, exercise catalog, AI exercise selection and tweaks, nightly backups.
