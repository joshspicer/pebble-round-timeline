# Round Timeline

A watchface for the Pebble Round 2 (`gabbro`, 260 × 260, 64 colours) that puts your next 12 hours around
the edge of the dial. The hour hand points at now; the ring runs from there round to the same place
12 hours on.

![Today](screenshots/gabbro_1_today.png) ![More Info](screenshots/gabbro_2_more_info.png)
![Look-ahead](screenshots/gabbro_3_look_ahead.png) ![Bright at rest, bolder hands](screenshots/gabbro_4_bright.png)

## Design

- **The ring is two lanes** on the 12-hour dial (`src/c/ring.c`):
  - **the sky**, outside: night as a grey track, daylight warm over it from sunrise to sunset, and rain
    (blue) or snow (white) cut into it;
  - **your calendar**, inside it: each event a block for its length, with a black cut where one meets the
    next. What's under way and the next event (the one the face names) are lit, later ones dim, and the
    next turns amber in its last 15 minutes.
- **Now** is where the hour hand points, marked by an amber pointer at the ring's inner edge and a black
  notch through both lanes, where the 12 hours start and end.
- **The middle** has the date above the hub and the next event below it: "14:12 in 5h 20m" over its title
  (today), or "SUN 09:30" (later), within 12 hours.
- **White hands with black keylines** (`src/c/dial.c`): on the reflective screen, white reads brightest
  with the backlight off, and the ring's colours stay the ring's. A red second hand.
- **More Info:** two wrist flicks (the first lights the screen, as the OS does). The ring and text come up
  to full brightness, the top line shows the temperature and the next sunrise or sunset, the face names the
  event after next, and the phone is asked for fresh data. It lasts a minute, or until the gesture again.
  Watchfaces get no buttons (pebble.h) and no touch (PebbleOS `applib/touch_service.c`), so flicks are the
  gesture (`accel_tap_service_subscribe`).

## Settings

The settings page (`src/pkjs/settings_page.js`) is drawn from one table, `SECTIONS` in `src/pkjs/config.js`:

- **Ring:** the next 12 hours or the look-ahead (the next 6, tapering thinner), daylight colour, and
  either lane off.
- **Readability:** bright at rest, hand colour, bolder hands.
- **Dial:** hour marks (every hour, quarters, none), and the second hand (always, in More Info, off).
- **Text:** the date's format (or the weather, or nothing), and the next event's line (time and countdown,
  either alone, or hidden).
- **More Info:** two flicks, three or off, and how long it lasts.
- **Buzz:** before an event, on the hour, when the phone disconnects. None of them in Quiet Time.
- **Data:** how often the watch asks for updates, Fahrenheit, how much rain shows, and sample data.

The watch's settings travel as `OPTIONS`, one number holding a field for each, in the table's order;
`src/c/options.h` lists the same fields and choices, and `npm test` checks the two match. Adding a setting
is an entry in the table, a field in `options.h` (and its width in `options.c`), and its use on the watch.

## Phone → watch

The watch keeps time and draws the dial. The ring's day comes from the phone (`src/pkjs/index.js`) as
**schedules**: `unix\ttext\n` lines in time order, each at most 255 bytes (one persist string), kept in
persistent storage (`src/c/data.c`). The ring's lanes are **spans**: a line starts one, the next line ends
it, and a line with no text is a gap (`src/pkjs/schedule.js`). So the ring moves on time with the phone away.

| Key | Content |
|---|---|
| `EVENTS` | events still to start, `start\ttitle`, soonest first: the middle's next event |
| `BUSY` | the calendar lane: `start\te` for each block, `end\t` after it; overlapping events join into one |
| `SUN` | sunrises and sunsets, `unix\tSunrise` / `unix\tSunset` |
| `RAIN` | the sky lane's rain: `start\train` or `start\tsnow`, then `end\t` |
| `TEMP` | the temperature, `0\t43°`, then `fetched+3h\t` so an old one disappears |
| `OPTIONS` | the watch's settings (above) |
| `REFRESH` | watch → phone: send everything again (as often as the settings say, with More Info, on reconnect) |

Sources:

- **Calendar:** the Pebble app's `calendar/event` plugin source (Pebble app 2.0, `Pebble.subscribeToSource`,
  `src/pkjs/sources.js`), which pushes changes. It needs the `Calendar` permission, which is optional;
  without it, the calendar lane stays empty. Pebble apps older than 2.0 don't have the call.
- **Sunrise, sunset and rain:** [Open-Meteo](https://open-meteo.com/en/docs) (no key) for the phone's
  position (or the last one it gave): `daily=sunrise,sunset` and `minutely_15=precipitation,snowfall` for
  the ring's 12 hours, and `current=temperature_2m`. Rain is any 15 minutes with 0.1 mm or more (0.5 for
  "steady"); snow when snowfall is at least a third of it.

The SDK emulator shows a sample day (`src/pkjs/demo.js`): rain now, a coffee under way, a flight this
afternoon and ground school this evening.

## Building

```sh
export PATH=$HOME/.local/bin:$PATH   # pebble-tool 5.5, SDK 4.44
pebble build
pebble install --emulator gabbro
npm test                             # the phone-side schedules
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
published by hand (`pebble publish`, signed in) and tagged.
