// GET /api/socia/version — the latest Socia Android build, for the app's
// in-app update check. Public (runs before sign-in). Bump LATEST and the app's
// pubspec version together when publishing a new APK to /socia.apk.
// Public download URL — hardcoded because behind nginx req.url's origin is the
// internal upstream (localhost:PORT), not the public domain.
const LATEST = {
  version: "1.0.3",
  build: 4,
  url: "https://factory.amingltd.com/socia.apk",
  notes: "This is the last update you download by hand — from here, updates install themselves silently.",
};

export const GET = () =>
  Response.json({
    version: LATEST.version,
    build: LATEST.build,
    url: LATEST.url,
    notes: LATEST.notes,
  });
