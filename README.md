# Round Timeline

A watchface for the Pebble Round 2 (`gabbro`, 260 × 260, 64 colours) that puts your next 12 hours around
the edge of the dial. The hour hand points at now; the ring runs from there round to the same place
12 hours on.

![Today](screenshots/gabbro_1_today.png) ![Digital](screenshots/gabbro_2_digital.png)
![More Info](screenshots/gabbro_3_more_info.png) ![Look-ahead](screenshots/gabbro_4_look_ahead.png)
![Four tracks](screenshots/gabbro_5_four_tracks.png)

## Design

- **The ring is 1 to 4 tracks** on the 12-hour dial (`src/c/ring.c`), each showing one kind of data
  (`src/pkjs/tracks.js`). By default, two:
  - **sky and rain**, outside: daylight from sunrise to sunset, civil twilight either side of it (purple), and rain (blue) or snow (white) cut into
    it, by day or night;
  - **your calendar**, inside it: each event a block for its length, with a black cut where one meets the
    next. What's under way and the next event (the one the face names) are lit, later ones dim, and the
    next turns the accent colour in its last 15 minutes.

  The other kinds: daylight and twilight alone; rain and snow by how heavy; temperature, below 10° in blues and above
  25° in yellow to red; wind by the Beaufort scale (from a moderate breeze); cloud cover by oktas (from
  scattered); the UV index in the WHO's colours (from moderate); and air quality, the US AQI in the EPA's
  colours (from moderate); and an airport's METAR + TAF as flight categories in aviationweather.gov's
  colours (MVFR blue, IFR red, LIFR magenta): what the METAR saw, for the hour it stands, then the TAF; and the crosswind there,
  yellow from two thirds of your limit and red from it. Like the calendar between events, a track is blank when there's
  nothing to see: night, dry, mild, calm, clear, good air, VFR. A dark hairline down each track ("Track
  guides") keeps an empty one in sight; with the guides off, a track with nothing in the ring's hours gives its room
  to the rest, which move outward. More tracks move the dial in: the text and hands scale with it.
- **Icons at the spot** (`src/c/pins.c`): just inside the ring where the hour hand will point when it
  happens: sunrise and sunset, when landings start to count for night currency (a moon an hour after sunset, 14 CFR
  61.57(b)(1); off by default), rain or snow starting, events starting, the high and low of the hours
  the ring shows, and the airport's flight category changing ("IFR" in red where it turns IFR, "VFR" in
  green where it clears). A crosswind at your limit or over has how strong it gets ("18X") in the middle of its
  stretch. Each can be turned off. Icons are spaced by their reach along the ring, and one that would touch the text
  moves out over the ring's inside edge, and none sits by the now marker
  or in the ring's last hour, where the 12 hours come round to now again and an icon just behind the hand
  would read as now.
- **Now** is where the hour hand points, marked by a bar in the accent colour with black either side, from the screen's
  edge through every track to a little inside the ring (less with hands, clear of the minute hand), where the 12 hours start and end. It takes the place of an
  hour mark it would touch, so it reads by its shape when the backlight washes the colours out.
- **Trips** (`src/pkjs/trips.js`, `src/c/trip.c`): an event whose title names airports ("Fly KPAE-KBOI",
  "SEA to BOI") has each code in the colour of its forecast flight category for then: where it leaves from,
  around the start; where it ends up, around the end. It's the worst from an hour before to an hour after
  (the window of 14 CFR 91.169(b)(2)). A line under a code is a worse category that's possible (TEMPO, PROB).
  More Info says it in words: "KPAE MVFR, maybe IFR". A code the forecast doesn't reach stays plain. It can
  buzz when a trip's forecast gets worse. A code counts in a route, or on its own when it starts with the
  same letter as your airport's, since many are words too (SAVE, HEAT). Titles are read on the phone; only
  the codes are looked up. It's a glance at the weather, not a briefing.
- **The middle** has the top row above the hub and the next event below it: "14:12 in 5h 20m" over its title
  (today), or "SUN 09:30" (later), within 12 hours, or as few as 1 (a setting). While both hands point down, over the event, it changes places with the top row. While there's none, the bottom row has its place. Both give way
  when the system's timeline peek covers them, and so do the ring's icons there.
- **The top and bottom rows** (`src/c/rows.c`) each show one of the same things: the date, UTC ("18:10Z", always
  24-hour), the two together ("SAT 19 · 18:10Z"), the temperature, the next sunrise or sunset, the airport's flight
  category now ("KPAE MVFR"), the battery, or nothing. When it's another day in UTC the row says so: "SAT 19 · SUN 02:10Z",
  or "02:10Z+1" where there's less room.
- **A row can show your own complications**, from any plugin, in the order you picked them in the Pebble app (Settings,
  Plugins, Complications), or choose for itself: flashcards if any are due, or else what you say, less what the other row has.
  `src/pkjs/picks.js`, `src/c/picks.c` and `clock.c`, and their test, are the same files as in
  [Pilot Briefing GMT](https://github.com/joshspicer/pebble-round-pilot-gmt): change one, copy it to the other.
- **White hands with black keylines** (`src/c/dial.c`): on the reflective screen, white reads brightest
  with the backlight off, and the ring's colours stay the ring's. They pass behind the text and the ring's labels, which
  have a black outline, so a hand never hides a letter (MVFR can't look like VFR). A red second hand.
- **Or big digits** (`src/c/digits.c`) between the date and the next event, in the hands' colour and the largest
  number font that fits any time inside the ring. The text round them is white, as they stand out by their size; round
  the hands it's a quieter grey, unless "Bright at rest" is on. The marker still shows now, and the face redraws once a minute.
  With no event, the digits and the rows sit together in the middle.
- **Status icons** (`src/c/icons.c`) sit above the top row, each only when it asks for attention, most
  important first: phone disconnected, low watch battery, Quiet Time, an alarm within a day, and the watch charging. Unless the
  settings say all or none, only the first two show: the ones that mean something's wrong.
  When more show than fit, the last ones give way. `icons.c` and `icons.h`, which also draw the sun on the ring, are
  the same files as in [Pilot Briefing GMT](https://github.com/joshspicer/pebble-round-pilot-gmt): change one, copy it to the other.
- **More Info:** two wrist flicks (the first lights the screen, as the OS does). The ring and text come up
  to full brightness, the top row shows the temperature and the next sunrise or sunset (less what the bottom row has), the face names the
  event after next (or for a trip, its airports' forecasts), and the phone is asked for fresh data. It lasts a minute, or until the gesture again.
  Watchfaces get no buttons (pebble.h) and no touch (PebbleOS `applib/touch_service.c`), so flicks are the
  gesture (`accel_tap_service_subscribe`).

## Settings

The settings page (`src/pkjs/settings_page.js`) is drawn from one table, `SECTIONS` in `src/pkjs/config.js`. Its
look and its Save are `settings_shell.js`, the same file as in
[Pilot Briefing GMT](https://github.com/joshspicer/pebble-round-pilot-gmt); a setting both faces have reads the same.

- **Time:** hands or digits, their colour, bolder hands, and the second hand (always, in More Info, off).
- **Ring:** the next 12 hours or the look-ahead (the next 6, tapering thinner), how many tracks and what
  each shows (the page says what its colours mean), track guides, hour marks (every hour, quarters, none) and daylight colour. A track that repeats another
  (Daylight with Sky and rain, say) or one without the airport it needs is flagged on the page.
- **Icons on the ring:** sunrise and sunset, night landings counting, rain or snow starting, events starting, the high and low,
  flight category changes and a crosswind over your limit (with an airport set).
- **Text:** the top and bottom rows (and what an Automatic one shows otherwise), the next event's line (time and countdown,
  either alone, or hidden) and how near it has to be, whether airports in its title show their forecast, and bright at rest.
- **Status icons:** only problems (a low watch battery, a disconnected phone), all, or off.
- **More Info:** two flicks, three or off, and how long it lasts.
- **Buzz:** before an event, when a trip's forecast gets worse, on the hour, when the phone disconnects. None of them in Quiet Time.
- **Weather:** the airport for the METAR + TAF and crosswind tracks, your crosswind limit, Fahrenheit or Celsius, how much rain
  shows, and how often the watch asks for updates. Once the phone has fetched the airport's reports, the page names
  it under the field and says whether it has a TAF (some airports issue only METARs) and runway headings, or that
  nothing came for that code.
- **Other:** sample data. The SDK emulator shows it until settings are saved.

The watch's settings travel as `OPTIONS`, a character for each in the table's order;
`src/c/options.h` lists the same fields and choices, and `npm test` checks the two match. Adding a setting
is an entry in the table, a field and its default in `options.h`, and its use on the watch.

## Phone → watch

The watch keeps time and draws the dial. The ring's day comes from the phone (`src/pkjs/index.js`) as
**schedules**: `unix\ttext\n` lines in time order, each at most 255 bytes (one persist string), kept in
persistent storage (`src/c/data.c`). The ring's lanes are **spans**: a line starts one, the next line ends
it, and a line with no text is a gap (`src/pkjs/schedule.js`). So the ring moves on time with the phone away.

| Key | Content |
|---|---|
| `EVENTS` | events still to start, `start\ttitle`, soonest first: the middle's next event |
| `TRIPS` | the forecasts for events that name airports, at the event's start: `KPAE:MVFR/IFR KBOI:VFR` (MVFR, maybe IFR), nothing after the colon for none |
| `WORSE` | a trip's forecast has got worse: buzz, and show More Info |
| `SUN` | sunrises and sunsets, `unix\tSunrise` / `unix\tSunset`: the rows |
| `TRACK0`…`TRACK3` | the tracks, outside in: spans whose text is the colour at rest and lit, two GColor8 bytes in hex (`E4F8`), maybe then a second pair for a stripe of what's only possible (`C7CBE0F0`; `00` is clear), or `e` for a calendar block, which the watch colours itself |
| `PINS` | the icons: `unix\tR` sunrise, `S` sunset, `D` rain starts, `F` snow starts, `E` an event starts, `H43` / `L28` the high and low, `CIFR` the flight category changing, `N` night landings counting, `X18` the crosswind over the limit |
| `TEMP` | the temperature, `0\t43°`, then `fetched+3h\t` so an old one disappears |
| `AIRPORT` | the airport and its flight category from each change on, `unix\tKPAE MVFR`, while a row shows it |
| `OPTIONS` | the watch's settings (above) |
| `PICKS` | only while a spot shows them, tabs between: until when the wearer's complications stand; until when the flashcards due do, and how many; the format of the date and UTC if a plugin has one (`src/c/clock.h`); how spots that choose for themselves do, a character for each row: '0' plus the `Row` they show otherwise; then each spot's complication. One that's a time comes as `\1` and unix seconds, one of a clock's as `\2` and its format, and the watch writes them |
| `REFRESH` | watch → phone: send everything again (as often as the settings say, with More Info, on reconnect). An answer that doesn't come the phone asks for again by itself, a minute later (`again.js`) |

Sources:

- **Calendar:** the Pebble app's `calendar/event` plugin source (Pebble app 2.0, `Pebble.subscribeToSource`,
  `src/pkjs/sources.js`), which pushes changes. It needs the `Calendar` permission, which is optional;
  without it, a calendar track stays empty. Pebble apps older than 2.0 don't have the call.
- **Runways:** the same API's `/api/data/airport`, once a week (`src/pkjs/runways.js`). The crosswind is on the runway
  the wind favours, the one most into it (of parallels, the longest), in the gusts if there are any; a variable
  wind counts as all across. The tower may have another in use. Winds are from true north, and the API gives some
  runways' true headings and others' magnetic ones, so each is matched to the runway's number (its magnetic
  heading) with the airport's variation. An airport whose variation it doesn't give shows no crosswind.
- **Twilight:** worked out for where the weather is (`src/pkjs/sun.js`), to about a minute of the US Naval
  Observatory's times: civil, the sun less than 6° below the horizon.
- **Weather:** [Open-Meteo](https://open-meteo.com/en/docs) (no key) for the phone's position (or the last
  one it gave), for the next day, so the ring keeps going a while with the phone away:
  `daily=sunrise,sunset`, `minutely_15=precipitation,snowfall`, `hourly=temperature_2m,wind_speed_10m,
  cloud_cover,uv_index` and `current=temperature_2m`, always in °C and km/h (the bands are in those).
  Rain is any 15 minutes with 0.1 mm or more (0.5 for "steady"); snow when snowfall is at least a third of it.
- **Air quality:** Open-Meteo's [air quality API](https://open-meteo.com/en/docs/air-quality-api),
  `hourly=us_aqi`, only while a track shows it.
- **METAR and TAF:** the [aviationweather.gov Data API](https://aviationweather.gov/data/api/) (no key),
  `/api/data/metar` and `/api/data/taf` with `ids=<ICAO>&format=json`, only while something shows them
  (`src/pkjs/taf.js`). The track is the METAR's category for an hour from its observation (routine
  METARs are hourly), then the TAF's main line (the base forecast, FM and BECMG) until it ends. TEMPO and
  PROB groups are only possible: where one is worse than the main line, its colour runs as a thin stripe
  along the track's inner edge (MVFR blue with a red edge: IFR at times). A BECMG change comes some time in
  its window (to `timeBec`), so the worse of before and after stands until the window ends. A METAR over an hour old has
  dropped off, so the TAF shows. Trips' airports are asked for the same way, by code; the codes known are
  the airports with a TAF (`src/pkjs/airports.js`, written by `tools/airports.py`).

All of them are asked for at once. When one doesn't answer (no signal, a server down), the last answer
from the same address stands in for up to a day (kept in the phone's localStorage), so the ring keeps
what it had rather than going blank; the tracks start from now whatever time it came.

Until settings are saved, the SDK emulator shows a sample day (`src/pkjs/demo.js`), through the same tracks and icons: rain now, a
coffee under way, a flight in five hours, ground school after it, a windy afternoon, clearing cloud,
and a TAF of low cloud lifting by evening, under a lower METAR, with a crosswind till it does.

## Building

```sh
export PATH=$HOME/.local/bin:$PATH   # pebble-tool 5.5, SDK 4.44
pebble build
pebble install --emulator gabbro
npm test                             # the phone side
```

## Install, releases and the appstore

**Newest build of main:** [pebble-round-timeline.pbw](https://github.com/joshspicer/pebble-round-timeline/releases/download/main/pebble-round-timeline.pbw).
Open it on your iPhone and share it to the Pebble app, or run
`pebble install --phone <IP> pebble-round-timeline.pbw` with the Pebble app's Developer Connection on.

**Appstore releases** are automatic: bump `version` in `package.json` (`major.minor.0`) and push to main.
The Publish workflow (`.github/workflows/publish.yml`) uploads that version to the Pebble appstore and tags
it with a GitHub release; every store release needs a version not used before
([preparing a submission](https://developer.repebble.com/guides/appstore-publishing/preparing-a-submission)).
It signs in with the dashboard's "Publish from GitHub Actions" setting, which trusts `publish.yml` on main:
no stored credentials. A workflow can add releases to an app but not create one, so the first release was
published by hand (`pebble publish`, signed in) and tagged. Nor can it change the listing's
description (the store answers 401). After changing `store/description.txt`, signed in:
`pebble app-update --description "$(cat store/description.txt)"`.
