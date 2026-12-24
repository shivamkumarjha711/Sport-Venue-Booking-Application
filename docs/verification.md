# Verification report

| Check | Result |
| --- | --- |
| Clean npm install from lockfile | Passed |
| ESLint and both TypeScript projects | Passed |
| Express and Vite production builds | Passed |
| Prisma generation, both migrations and demo seed | Passed against MySQL 8.0.46 |
| Vitest with Supertest and React Testing Library | 12 passed, including 8 tests against isolated MySQL |
| Playwright in Chromium | 3 passed |
| npm audit across runtime and development dependencies | 0 vulnerabilities reported |
| Docker Compose | Images built, both migrations applied, and MySQL, API and frontend healthy |
| Compose production-image smoke | Passed in Chromium against 12 seeded venues, Swagger, administrator sign-in and reload, and mobile layout |
| Public HTTPS deployment | Pending a hostname, host access and deployment credentials |

The MySQL suite verified session issuance and revocation, refresh rotation and reuse detection, expired and invalid tokens, registration validation, account authorization, booking ownership, server-calculated price, idempotency, one successful concurrent reservation, slot release after cancellation, rejected past and blocked slots, overlapping slot rejection, bulk rollback and venue deactivation.

The browser suite created a venue and slot as an administrator. A new customer found the venue, signed up during checkout, made a reservation, reloaded the confirmation and cancelled. That customer received an access-denied page on the admin route. Separate desktop and 390px mobile tests verified the home catalog, mobile navigation, sport filtering and horizontal bounds. The published screenshots use seeded demo data served by the local Compose stack.

## Screenshots

- [Desktop home](screenshots/home.png)
- [Mobile home](screenshots/mobile.png)
- [Administrator dashboard](screenshots/admin.png)

The built-in image generation tool created the fictional venue imagery saved in [frontend/public/images](../frontend/public/images). The generation prompts were:

> Photorealistic premium sports booking website HERO background photograph, extra wide landscape 3:2 composed for panoramic center crop. Breathtaking high diagonal drone view of a five-a-side emerald football turf under floodlights at blue hour, bright crisp white pitch lines and center circle, all seen like real editorial architecture photographer. Deep pine green and near black tones on the left 55% for white copy overlay, focal glow and most visible center circle to the RIGHT. Warm stadium perimeter lights, subtle film texture, fenced grounds. No people, lettering, branding or graphics.

> Create a photorealistic 3:2 landscape contact sheet of six distinct premium sports venue photos for an Indian sports venue booking platform, in an EXACT 2-column by 3-row edge-to-edge equal grid, with NO dividers or lettering. Each photo independent, realistic interior architecture editorial photography. Top left: night-time five-a-side football pitch aerial from corner above, vivid deep emerald turf, fence, floodlights, dark backdrop. Top right: warm modern indoor badminton hall with dusty blue flooring. Middle left: sunny outdoor green cricket practice nets with turf pitch. Middle right: cobalt outdoor tennis court with net and trees. Bottom left: warm maple indoor basketball court. Bottom right: vivid mint green outdoor pickleball court. No people, logos or text.

The security checks were scoped to application behavior, database integrity and the dependency advisory scan. Production HTTPS, backups and restores remain environment-specific operational checks.
