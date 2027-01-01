# LIVE-FACTORY Ground Zero 0.4.0

Browser-based early terrain-planning prototype for LIVE-FACTORY.

## Run locally
`npm install` then `npm run dev`.

## Scope and limitations
- Terrain is synthetic demonstration data, not a real survey or GIS import.
- Elevation, zone statistics and target levels are exploratory only.
- No validated slope, cut/fill, drainage, soil, groundwater, retaining-wall, utility or structural engineering calculations.
- The engineering roster is descriptive UI only, not an autonomous expert service.
- Proposal approval records the user's decision and does not apply engineering changes to the terrain.
- Do not use for construction, safety decisions or real engineering design.
- Export JSON backups regularly; browser storage may be cleared.

This is a fresh reconstruction of the 0.4.0 prototype specification for browser deployment, not recovery of an earlier archive.

## Release verification
A documentation-only commit is used to trigger the next production build and verify in-app update detection. No application code, service-worker logic, or local user data is changed by this test.
