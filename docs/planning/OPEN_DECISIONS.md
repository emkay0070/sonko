# Sonko — Open Decisions Register

> **Purpose:** Captures every unresolved product, creative, cultural, and technical decision uncovered during the repository audit so the founder can lock direction before future engineering begins.

---

## 1. Identity, Story & Cultural Scope
1. **Personal Origin Details (`SONKO_ORIGIN_AND_IDENTITY.md`):**
   - What personal founder story, founding date/place, and early development milestones should be recorded as Sonko's canonical origin?
2. **True Story Mode Creative Direction (`STORY_AND_NARRATIVE.md`):**
   - What is the narrative plot, protagonist focus, tone, and chapter structure for the planned **Story Mode**?
   - Should the existing 4-stop venue circuit (`TourModal.tsx`) be renamed **"Uganda Tour"** so *"Story Mode"* is reserved for a genuine narrative campaign?
3. **Character Roster Consistency:**
   - Should AI bot/2v2 opponents (`Amina`, `Mugisha` in `sonko3DGameEngine.ts`) be unified with the 4 rigged/voiced character identities (`Kato`, `Namukasa`, `Ssemakula`, `Auma`), or should `Amina` and `Mugisha` get distinct character models and `.txt` dialogue banks?

---

## 2. Traditional Games & Worlds
4. **Kisenda Canonical Ruleset (`SONKO_LONG_TERM_VISION.md`):**
   - Which regional Ugandan version of **Kisenda** should be canonical, what are its exact win/foul rules, and how should it sit alongside **Ejjinja** inside `/play` (mode switcher vs. multi-game hub)?
5. **World Naming & Copy Alignment (`Trading Centre` vs. `Jinja Rain Garden`):**
   - Confirm whether **`Trading Centre`** (`trading_centre`) permanently replaces *"Jinja Rain Garden"* across `HomePage`, `AboutPage`, `index.html`, `adsenseCompliance.ts`, and `CourtVenueId` (`jinja_rain`), OR whether a separate 6th Jinja Rain Garden scene will be built later.
6. **Online Lobby World Selection:**
   - Should `OnlineLobbyModal` allow selecting `Primary Schoolyard` (currently only accessible via `QuickMatchModal` offline) alongside the other 4 worlds?

---

## 3. Technical, Infrastructure & Cleanup
7. **Canonical Hosting Architecture (`server.ts` vs. `vercel.json`):**
   - Will production run on a persistent Node.js host (`server.ts` supporting `/ws` + APIs), OR split a static frontend (`vercel.json`) from a dedicated WebSocket/API backend?
8. **Database & Accounts Timing:**
   - When should flat-file `/data/*.json` and anonymous `localStorage` IDs migrate to a real database + user authentication (required before persistent Friends, Tournaments, and District Leagues)?
9. **AdSense Configuration Conflict:**
   - Should `ca-pub-8832384771899504` remain baked into `index.html` / `ads.txt` / `adsenseCompliance.ts` or be strictly env-driven (`VITE_ADSENSE_CLIENT_ID`) so local/staging builds cleanly default to the Dev Ad Simulator?
10. **Unused `@google/genai` / `GEMINI_API_KEY` Stub:**
    - **PF-00 / PF-00R:** `@google/genai` was removed from `package.json` and `bun.lock`. `MAJOR_CAPABILITY_SERVER_SIDE_GEMINI_API` (`metadata.json`) and `GEMINI_API_KEY` (`.env.example`) remain for AI Studio platform compatibility; confirm if any future AI feature is planned.
11. **Legacy Code & Asset Cleanup:**
    - **PF-00 / PF-00R completed:** Removed `SonkoCanvas.tsx`, `courtyardRenderer.ts`, `SonkoGameHeader.tsx`, inert `arrivalActive`/`arrivalPlaying` stubs, temp Playwright scripts/PNGs, and superseded `GameplayHud.tsx`/`TouchActionPad.tsx`/`VirtualJoystick.tsx`. Previously listed orphaned `/public/assets/` files are already absent from disk. **Retained:** `pineForestEnvironment.ts` (active procedural far-world code) and active controllers (`VirtualGameController.tsx`, `TraditionalArcadeController.tsx`).

---

## 4. Long-Term Vision & Business
12. **Priority Order Between Major Milestones:**
    - After stabilizing Ejjinja, what is the exact priority order among: (a) Accounts & Database, (b) True Story Mode, (c) Kisenda, (d) Online Tournaments / School Leagues?
13. **Physical-World & Commercial Strategy:**
    - Which partnership path is preferred first (school heritage programs, telecom/brand tournament cups, or purely organic online community growth), and should Sonko remain 100% ad-funded or later explore optional cosmetic/supporter monetization?

---

## 5. World Environment Foundation (`WEF-00` Creative Director Sign-Off)
14. **Living Village `Zone 1` Scope (`SONKO_WORLD_ENVIRONMENT_ARCHITECTURE.md` §5):**
    - Approve proposed `Zone 1` focal landmarks expanding outward from the immutable BAF-03 compound (2–3 neighboring family compounds, dense *lusuku* banana plantation + shamba crop plots, murram lane leading to a shaded village kiosk/borehole, livestock pen) vs keeping `Zone 1` sparser for lower Android asset weight.
15. **Public `HomePage.tsx` Integration Strategy (`WEF-00` §7):**
    - Confirm replacing the 5 static `9.71 MB` `src/assets/images/*.jpg` assets on `/` with lightweight curated WebP renders captured directly from the live WEF Village (`<= 120 kB` gzip initial JS budget per `PF-02C`), OR embedding an opt-in live 3D WebGL preview on `/` at higher initial JS weight.
16. **Capacitor Android & Workbox Offline Asset Ceiling (`WEF-00` §8–9):**
    - Confirm offline packaging split: bundle the Living Village Compound (`~1.4–2.2 MB` estimated) inside the initial offline shell/APK while caching the remaining 4 locations on demand (`CacheFirst`), OR pre-bundle all 5 locations offline up to an explicit APK ceiling.
17. **Independent Remake Priority Order (`WEF-05`):**
    - Confirm remake order for the other 4 independent `LocationSceneDefinition` worlds once the Living Village passes `WEF-04` (`Primary Schoolyard` → `Entebbe Lakeside` → `Trading Centre` → `Ndere Festival`, or an alternative sequence), alongside unifying `Primary Schoolyard` into Online 1v1 and resolving `jinja_rain` vs `trading_centre`.
