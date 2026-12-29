#include "face.h"
#include "data.h"
#include "dial.h"
#include "icons.h"
#include "options.h"
#include "pins.h"
#include "ring.h"
#include "rows.h"
#include "text.h"
#include "trip.h"
#include <string.h>

// The face on a 260 × 260 round screen (gabbro, developer.repebble.com/guides/tools-and-resources/
// hardware-information): the timeline ring at the edge (ring.c), the dial inside it, the top row above the hub
// and the next event below it, or the bottom row while there's none (rows.c), all inside the ring, each as the
// settings say (options.h). More Info brings everything up to full brightness, puts the weather in the top row,
// and names the event after the next one, or for a trip its airports' forecasts (trip.c).
// The hands or, between the two, the time in digits: the now marker shows the hour either way. With no event,
// the digits and the rows there are sit together in the middle.
// With both hands over the event, it changes places with the top row.
// The lines sit where they do for two tracks and move with the ring as its tracks come and go, each as wide
// as fits inside the hour marks at its height.
_Static_assert(PBL_DISPLAY_WIDTH == 260 && PBL_DISPLAY_HEIGHT == 260, "layout is for Pebble Round 2 (gabbro)");
#define DESIGN_INNER 115 // ring_inner() with two tracks: the offsets below are for it, and scale with it
#define ROW_DY 54        // each line's centre, px below the dial's centre (the top row's, above), and its height
#define ROW_H 24
#define ICONS_UP 20      // the status icons' centre, px above the top row's (or in its place, if that's set to nothing)
#define ROW_CLEAR 3      // and the rows this much further in than the other lines, clear of the ring's labels
#define TIME_DY (-8)
#define TIME_H 42
#define PAIR_DY 15       // the digits' centre with no event and only a row above them (or, with one below, above)
#define WHEN_DY 36
#define WHEN_H 20
#define TITLE_DY 60
#define TITLE_H 28
#define OVER 60          // a hand this many degrees or less from six o'clock is over the event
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

// A box `y` px below the centre, `h` high, as wide as fits.
static GRect wide_box(int y, int h) {
  int c = PBL_DISPLAY_WIDTH / 2;
  int r = ring_inner() - TEXT_IN, edge = (y < 0 ? -y : y) + h / 2;
  int half = r > edge ? isqrt(r * r - edge * edge) : 0;
  return GRect(c - half, c + y - h / 2, 2 * half, h);
}

// A line's, `dy` as it is at two tracks.
static GRect line_box(int dy, int h) { return wide_box(dy * ring_inner() / DESIGN_INNER, h); }

static GRect row_box(int dy) { return grect_inset(line_box(dy, ROW_H), GEdgeInsets(0, ROW_CLEAR)); }

// How much lower the digits and the top row go when nothing else has the bottom row's place, to centre them with it.
// By the settings, not what the rows have to show, so More Info's flicks and old data never move the time.
static int lower(void) {
  if (opt(OPT_TIME) != TIME_DIGITAL) return 0;
  return PAIR_DY * ((opt(OPT_TOP) != ROW_NONE) - (opt(OPT_BOTTOM) != ROW_NONE)) - TIME_DY;
}

static bool over(int degrees) { return degrees >= 180 - OVER && degrees <= 180 + OVER; }

// Whether both hands are.
static bool hands_over(const struct tm *t) { return over(t->tm_min * 6) && over(t->tm_hour % 12 * 30 + t->tm_min / 2); }

// "15:28 in 5h 20m", "15:28" or "in 5h 20m" today, "SAT 09:30" later; the title under it, cut to fit ("…"). Below the hub, or `above` it.
static void event(GContext *ctx, const FaceState *st, Event e, bool above, GColor color) {
  GRect when_box = line_box(above ? -TITLE_DY : WHEN_DY, WHEN_H), title_box = line_box(above ? -WHEN_DY : TITLE_DY, TITLE_H);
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
    text_upcase(when);
    strncat(when, clock, sizeof(when) - strlen(when) - 1);
  }
  text_ellipsize(when, text_small(), when_box.size.w);
  text_in(ctx, when, text_small(), when_box, color);
  if (!airports) trip_title(ctx, &e, title_box, color);
}

// The status icons the watch knows itself, above the line whose centre is `under`, or in its place if there's `none`.
static void icons(GContext *ctx, time_t now, int under, bool none, GColor color) {
  int counts[ICON_COUNT] = { 0 };
  icons_watch(now, counts);
  if (opt(OPT_ICONS) == ICONS_PROBLEMS) counts[ICON_QUIET] = counts[ICON_ALARM] = counts[ICON_CHARGING] = 0;
  int y = under - (none ? 0 : ICONS_UP);
  GRect box = wide_box(y - PBL_DISPLAY_HEIGHT / 2, ICONS_H);
  text_at(icons_draw(ctx, GPoint(PBL_DISPLAY_WIDTH / 2, box.origin.y), box.size.w, color, counts)); // the ring's icons keep clear
}

void face_draw(GContext *ctx, GRect bounds, const FaceState *st) {
  graphics_context_set_fill_color(ctx, GColorBlack);
  graphics_fill_rect(ctx, bounds, 0, GCornerNone);
  bool lit = st->more || opt(OPT_BRIGHT), digital = opt(OPT_TIME) == TIME_DIGITAL;
  // Digits stand out by their size, so what's round them can be white too; hands need it quieter.
  GColor text = lit || digital ? GColorWhite : GColorLightGray;

  text_start();
  ring_draw(ctx, bounds, st->now, lit);
  dial_marks(ctx, bounds, st->now, lit);
  struct tm local = *localtime(&st->now);
  if (!digital) { // before the text, which is outlined to stay readable in front of them
    Seconds sec = opt(OPT_SECONDS);
    dial_hands(ctx, bounds, &local, sec == SECONDS_ALWAYS || (sec == SECONDS_MORE && st->more));
  }
  Event e;
  bool busy = opt(OPT_EVENT) != EVENT_OFF && data_event(st->now, 0, &e) && e.start - st->now <= opt_near_seconds();
  bool covered = st->open < bounds.size.h; // the timeline peek would half cover an event or the bottom row
  bool open = !busy && !covered, above = busy && !covered && !digital && hands_over(&local);
  int down = open ? lower() : 0;
  // Rows either side of digits are as far from them.
  int below = digital ? down + 2 * TIME_DY : 0;
  GRect top = row_box(above ? ROW_DY : down - ROW_DY), highest = above ? line_box(-TITLE_DY, WHEN_H) : top, bottom = row_box(ROW_DY + below);
  if (opt(OPT_ICONS) != ICONS_OFF) icons(ctx, st->now, grect_center_point(&highest).y, !above && opt(OPT_TOP) == ROW_NONE, text);
  rows_draw(ctx, st->now, st->more, top, open ? &bottom : NULL, text);
  if (busy && !covered) event(ctx, st, e, above, text);
  if (digital) dial_digits(ctx, line_box(TIME_DY + down, TIME_H), st->now);
  pins_draw(ctx, bounds, st->now, st->open); // clear of the text, so after it
}
