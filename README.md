# NestLoop

NestLoop is an installable responsive web app (PWA) for finding rooms inside
occupied homes and helping existing households fill vacancies. The pilot
focuses on Bengaluru’s Bellandur–Ecoworld corridor.

## Pilot capabilities

- Smart room discovery with household and true-cost context
- Structured vacancy creation from an existing social post
- Interest requests, household-fit screening, chat and visit coordination
- Optional WhatsApp handoff
- Weekly listing freshness and poster-controlled closure
- Founder-operated moderation dashboard
- D1-backed pilot events/messages and R2-backed media uploads
- Installable standalone experience for phones and desktops

The initial pilot is 18+ and intentionally excludes whole-flat inventory,
brokers, payments and native mobile apps.

## Run locally

```bash
npm install
npm run dev
```

The development app starts at `http://localhost:3000`.

## Validate

```bash
npm run build
npm run lint
```

Database schema changes are defined in `db/schema.ts` and generated with:

```bash
npm run db:generate
```
