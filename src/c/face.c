#include "face.h"
#include "data.h"
#include "dial.h"
#include "options.h"
#include "pins.h"
#include "ring.h"
#include "text.h"
#include "trip.h"
#include <string.h>

// The face on a 260 × 260 round screen (gabbro, developer.repebble.com/guides/tools-and-resources/
// hardware-information): the timeline ring at the edge (ring.c), the dial inside it, the date above the hub
// and the next event below it, all inside the ring, each as the settings say (options.h). More Info brings
// everything up to full brightness, puts the temperature and the next sunrise or sunset in the date's place
// (or the date, if that's what's there at rest), and names the event after the next one, or for a trip its
// airports' forecasts (trip.c).
// The hands or, between the two lines, the time in digits: the now marker shows the hour either way. With no
// event, the date and digits move down together to the middle.
// The lines sit where they do for two tracks and move with the ring as its tracks come and go, each as wide
// as fits inside the hour marks at its height.
_Static_assert(PBL_DISPLAY_WIDTH == 260 && PBL_DISPLAY_HEIGHT == 260, "layout is for Pebble Round 2 (gabbro)");
#define DESIGN_INNER 115 // ring_inner() with two tracks: the offsets below are for it, and scale with it
#define DATE_DY (-54)    // each line's centre, px below the dial's centre, and its height
#define DATE_H 24
#define TIME_DY (-8)
#define TIME_H 42
#define PAIR_DOWN 23     // without an event, the date and digits go this much lower, centred as one
#define WHEN_DY 36
#define WHEN_H 20
#define TITLE_DY 60
#define TITLE_H 28
#define TEXT_IN 14       // text stays this far inside the ring (the hour marks and icons)

void face_init(void) {
  text_init();
  pins_init();
}

static int isqrt(int n) {
  int r = 0;
  while ((r + 1) * (r + 1) <= n) r++;
  return r;
}

// The box of a line `dy` (at two tracks) below the centre, `h` high, as wide as fits.
static GRect line_box(int dy, int h) {
  int c = PBL_DISPLAY_WIDTH / 2, inner = ring_inner(), y = dy * inner / DESIGN_INNER;
  int r = inner - TEXT_IN, edge = (y < 0 ? -y : y) + h / 2;
  int half = r > edge ? isqrt(r * r - edge * edge) : 0;
  return GRect(c - half, c + y - h / 2, 2 * half, h);
}

// How much lower the date and digits go: not while there's an event, or the timeline peek covers the bottom.
// By the settings, not what More Info has on the top line, so its flicks never move the time.
static int lower(const FaceState *st) {
  Event e;
  if (opt(OPT_TIME) != TIME_DIGITAL || st->obstructed) return 0;
  if (opt(OPT_EVENT) != EVENT_OFF && data_event(st->now, 0, &e)) return 0;
  return opt(OPT_TOP) == TOP_NONE ? -TIME_DY : PAIR_DOWN;
}

static void upcase(char *s) { for (; *s; s++) if (*s >= 'a' && *s <= 'z') *s -= 32; }

// "15:28 in 5h 20m", "15:28" or "in 5h 20m" today, "SAT 09:30" later; the title under it, cut to fit ("…").
static void event(GContext *ctx, const FaceState *st, GColor color) {
  Event e;
  if (opt(OPT_EVENT) == EVENT_OFF || !data_event(st->now, 0, &e)) return;
  GRect when_box = line_box(WHEN_DY, WHEN_H), title_box = line_box(TITLE_DY, TITLE_H);
  int airports = st->more ? trip_forecast(ctx, &e, (GRect[]){ when_box, title_box }, color) : 0;
  if (airports > 1) return; // both rows are taken
  if (st->more && !airports) data_event(st->now, 1, &e);
  char when[32], clock[8];
  text_clock(e.start, clock, sizeof(clock));
  struct tm now = *localtime(&st->now), day = *localtime(&e.start);
  if (day.tm_yday == now.tm_yday && day.tm_year == now.tm_year) {
    char left[12];
    text_countdown((int)(e.start - st->now), left, sizeof(left));
    switch (opt(OPT_EVENT)) {
      case EVENT_TIME: snprintf(when, sizeof(when), "%s", clock); break;
      case EVENT_COUNTDOWN: snprintf(when, sizeof(when), "in %s", left); break;
      default: snprintf(when, sizeof(when), "%s in %s", clock, left);
    }
  } else {
    strftime(when, sizeof(when), "%a ", &day);
    upcase(when);
    strncat(when, clock, sizeof(when) - strlen(when) - 1);
  }
  text_ellipsize(when, text_small(), when_box.size.w);
  graphics_context_set_text_color(ctx, color);
  text_in(ctx, when, text_small(), when_box);
  if (!airports) trip_title(ctx, &e, title_box, color);
}

// The weather line: "43° · SUNSET 16:19" ("43° · SET 16:19" if that won't fit in `room`), either part
// alone when the other isn't known.
static void weather_line(time_t now, char *out, size_t size, int room) {
  char temp[8], sun[20] = "", clock[8];
  data_pill(SLOT_TEMP, now, temp, sizeof(temp));
  time_t rise, set;
  data_next_sun(now, &rise, &set);
  time_t next = rise && (!set || rise < set) ? rise : set;
  if (next) text_clock(next, clock, sizeof(clock));
  for (int shorter = 0; shorter < 2; shorter++) {
    if (next) {
      snprintf(sun, sizeof(sun), "%s %s", next == rise ? (shorter ? "RISE" : "SUNRISE") : (shorter ? "SET" : "SUNSET"),
               clock);
    }
    snprintf(out, size, "%s%s%s", temp, temp[0] && sun[0] ? " \xc2\xb7 " : "", sun);
    if (text_w(out, text_small()) <= room) return;
  }
}

// The line above the hub: the date as the settings say, or the weather. More Info shows the weather (if
// it's known), or the day and date when the weather is already there.
static void top_line(const FaceState *st, char *out, size_t size, int room) {
  static const char *const kFormats[] = { [TOP_DAY] = "%a %d", [TOP_DATE] = "%d %b", [TOP_MONTH] = "%b %d" };
  Top top = opt(OPT_TOP);
  out[0] = '\0';
  if (st->more != (top == TOP_WEATHER)) weather_line(st->now, out, size, room);
  if (st->more && top == TOP_WEATHER) top = TOP_DAY;
  if (!out[0] && top < TOP_WEATHER) {
    strftime(out, size, kFormats[top], localtime(&st->now));
    upcase(out);
  }
}

void face_draw(GContext *ctx, GRect bounds, const FaceState *st) {
  graphics_context_set_fill_color(ctx, GColorBlack);
  graphics_fill_rect(ctx, bounds, 0, GCornerNone);
  bool lit = st->more || opt(OPT_BRIGHT);
  GColor text = lit ? GColorWhite : GColorLightGray;

  ring_draw(ctx, bounds, st->now, lit);
  dial_marks(ctx, bounds, st->now, lit);
  pins_draw(ctx, bounds, st->now);
  char top[40];
  int down = lower(st);
  GRect top_box = line_box(DATE_DY + down, DATE_H);
  top_line(st, top, sizeof(top), top_box.size.w);
  graphics_context_set_text_color(ctx, text);
  text_in(ctx, top, text_small(), top_box);
  if (!st->obstructed) event(ctx, st, text); // else it would be half covered
  if (opt(OPT_TIME) == TIME_DIGITAL) {
    dial_digits(ctx, line_box(TIME_DY + down, TIME_H), st->now);
    return;
  }
  struct tm local = *localtime(&st->now);
  Seconds sec = opt(OPT_SECONDS);
  dial_hands(ctx, bounds, &local, sec == SECONDS_ALWAYS || (sec == SECONDS_MORE && st->more));
}
