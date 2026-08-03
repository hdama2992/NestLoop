# NestLoop

NestLoop is an installable responsive web app for finding rooms in occupied
homes and helping existing households fill genuine vacancies. The V1 pilot
focuses on Bengaluru’s Bellandur–Ecoworld corridor.

## Firebase V1 Pro architecture

- Next.js 16, React 19 and TypeScript
- Firebase App Hosting for the full-stack Next.js runtime
- Firebase Authentication is the remaining production identity boundary;
  local development currently uses isolated demo actors
- Cloud Firestore for profiles, listings, searches, interests, conversations,
  visits, reports, notifications, media metadata and audit events
- Firebase Storage for room and shared-home photos
- Firebase Cloud Messaging for device notifications
- Firebase Emulator Suite for local Firestore and Storage development
- OpenAI Responses API for structured seeker extraction and image evidence
- Mapbox Geocoding v6 and Directions v5 for optional live routing
- Installable PWA manifest and service worker

D1, R2, Workers, Vinext, Wrangler and Drizzle are no longer part of the
application runtime.

## Current capabilities

- Natural-language seeker requirements with editable must-haves/preferences
- Server-side Firestore ranking and match explanations
- Approximate locality geocoding; exact home/workplace coordinates are not
  returned to the browser
- Routed commute time with Mapbox and deterministic area-level fallback
- Vacancy drafts, two-photo publishing rule and editable evidence review
- Firebase Storage uploads with image normalization, EXIF/GPS stripping,
  ownership metadata, attachment tracking, deletion protection and orphan cleanup
- Saves, interests, chat, read receipts, visit coordination and move-in extras
- Incremental message/notification polling plus FCM delivery hooks
- Listing freshness, reports, blocks and founder moderation

OpenAI remains optional for local development. Without a key, NestLoop uses
deterministic extraction and manual evidence confirmation.

## Run locally

Firebase Emulator Suite requires Java 11 or newer.

```bash
npm install
npm run dev
```

This starts:

- NestLoop: `http://localhost:4173`
- Firestore emulator: `127.0.0.1:8080`
- Storage emulator: `127.0.0.1:9199`
- Firebase Emulator UI: `http://localhost:4000`

The emulator creates only the three demo identities required while production
authentication remains deferred. It does not seed fake listings, messages,
interests, visits or reports.

Provider secrets can remain in the ignored `.dev.vars` file:

```text
OPENAI_API_KEY=...
OPENAI_MODEL=gpt-5.6-terra
MAPBOX_ACCESS_TOKEN=...
```

Production Firebase configuration is described in `.dev.vars.example` and
`apphosting.yaml`. Add App Hosting secrets for OpenAI, Mapbox and the protected
maintenance endpoint when those providers are enabled; never commit a
service-account key.

Web Push obtains a Firebase Cloud Messaging token after the user grants browser
permission and registers it through the NestLoop API. A project Web Push VAPID
public key can be supplied as `NEXT_PUBLIC_FIREBASE_VAPID_KEY`; Firebase's
default key is used when it is omitted.

The isolated production Firebase project is `nestloop-v1-hdama`. Its Firestore
database is in `asia-south1` (Mumbai), with delete protection, rules and indexes
enabled. The registered web-app configuration is stored only in the ignored
`.env.local` file. The project is linked to the existing `Firebase Payment`
Blaze account. Its default Cloud Storage bucket is in `asia-south1`, and its App
Hosting backend is provisioned in `asia-southeast1` (Singapore). A production
rollout still requires the backend to be connected to the intended GitHub branch.

## Validate

```bash
npm run build
npm run lint
npm test
npm run test:rules
NESTLOOP_E2E_BASE_URL=http://localhost:4173 npm run test:e2e
npm run test:maestro
```

The rules suite starts isolated Firestore and Storage emulators and verifies
public listing reads, owner-only draft reads, server-only listing writes and
media ownership, content-type and size limits.

The Maestro suite runs seeker search, poster validation and returning-poster
restoration at 320×568, 375×667, 390×844, 430×932, 768×1024 and 1440×900.

The protected `/api/internal/maintenance` endpoint handles listing freshness
and orphaned-upload cleanup. Invoke it hourly with Cloud Scheduler using
`Authorization: Bearer $CRON_SECRET`.
