# Seasonal brand art

The seasonal mark is data-driven. To add a new decoration:

1. Put the isolated art (transparent background, no text) in this folder.
2. Add an entry to `shared/seasons.js` with:
   - `id`: stable id used by the UI (`data-season`);
   - `decoration`: stable art name;
   - `file`: path under `client/public` (for example `seasonal/easter-eggs.svg`);
   - `from` / `to`: inclusive local month/day, including windows that cross New Year;
   - `overlay`: position/size/rotation over the app mark, in percentages;
   - `composition`: the same art in the 1200×1300 canvas used for native icons.
3. Add the file to `desktop/` too if the pre-app setup screen should show it.
4. For a build made during the season, run `npm run icons`; it generates the
   launcher/package/Android assets with the active decoration. Runtime app
   icons, favicon, tray and taskbar switch automatically by date.

`shared/seasons.js` is the source of truth for the app and native icons. The
static splash (`client/index.html`) and setup screen use a small month fallback;
update those two inline scripts when a new date window is added.
