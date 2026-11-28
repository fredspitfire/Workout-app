# Training Coach

A personal, self-hosted strength and conditioning coach. It runs the periodized
mesocycle that JEFIT Adaptive uses (On-Ramp → Accumulation → Intensification →
Deload), plans the week around a real hockey schedule, extends a phase instead of
skipping it when workouts are missed, and programs cardio alongside lifting.

- **A deterministic engine owns every number** (weights, reps, sets, rest,
  progression, cardio minutes and heart-rate zones). It's pure TypeScript with tests.
- **Claude only does fuzzy work**: choosing exercises, interpreting free-text
  adjustments. It never computes a load.
- **Stack:** SvelteKit + SQLite (libsql/Drizzle) + the Anthropic SDK, shipped as a
  Home Assistant add-on (`ha-addon/`), used on a phone as a PWA.

## Docs

- [PLAN.md](PLAN.md): the plan of record. Principles, roadmap, research basis,
  and the decision log.
- [HANDOFF.md](HANDOFF.md): how to run it, deploy notes, gotchas.
- [CHANGELOG.md](CHANGELOG.md): what changed in each version.
- [ha-addon/DOCS.md](ha-addon/DOCS.md): installing and configuring the add-on.

## Develop

```bash
npm install
cp .env.example .env    # then set DATABASE_URL / ANTHROPIC_API_KEY
npm run dev -- --host
npm test                # engine + migration tests
npm run check           # types
```

The database schema is applied automatically at startup
(`src/lib/server/db/migrate.ts`).
