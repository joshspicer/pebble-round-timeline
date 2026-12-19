#include "face.h"
#include "data.h"
#include "dial.h"
#include "options.h"
#include "ring.h"
#include "text.h"
#include <string.h>

// The face on a 260 × 260 round screen (gabbro, developer.repebble.com/guides/tools-and-resources/
// hardware-information): the timeline ring at the edge (ring.c), the dial inside it, the date above the hub
// and the next event below it, all inside the ring, each as the settings say (options.h). More Info brings
// everything up to full brightness, puts the temperature and the next sunrise or sunset in the date's place
// (or the date, if that's what's there at rest), and names the event after the next one.
_Static_assert(PBL_DISPLAY_WIDTH == 260 && PBL_DISPLAY_HEIGHT == 260, "layout is for Pebble Round 2 (gabbro)");
#define DATE_BOX GRect(40, 64, 180, 24)
#define WHEN_BOX GRect(45, 156, 170, 20)
#define TITLE_BOX GRect(45, 176, 170, 28)

void face_init(void) { text_init(); }

static void upcase(char *s) { for (; *s; s++) if (*s >= 'a' && *s <= 'z') *s -= 32; }

// "15:28 in 5h 20m", "15:28" or "in 5h 20m" today, "SAT 09:30" later; the title under it, cut to fit ("…").
static void event(GContext *ctx, const FaceState *st, GColor color) {
  Event e;
  if (opt(OPT_EVENT) == EVENT_OFF || !data_event(st->now, st->more ? 1 : 0, &e)) return;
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
  text_ellipsize(e.title, text_title(), TITLE_BOX.size.w);
  graphics_context_set_text_color(ctx, color);
  text_in(ctx, when, text_small(), WHEN_BOX);
  text_in(ctx, e.title, text_title(), TITLE_BOX);
}

// The weather line: "43° · SUNSET 16:19", either part alone when the other isn't known.
static void weather_line(time_t now, char *out, size_t size) {
  char temp[8], sun[20] = "", clock[8];
  data_pill(SLOT_TEMP, now, temp, sizeof(temp));
  time_t rise, set;
  data_next_sun(now, &rise, &set);
  time_t next = rise && (!set || rise < set) ? rise : set;
  if (next) {
    text_clock(next, clock, sizeof(clock));
    snprintf(sun, sizeof(sun), "%s %s", next == rise ? "SUNRISE" : "SUNSET", clock);
  }
  snprintf(out, size, "%s%s%s", temp, temp[0] && sun[0] ? " \xc2\xb7 " : "", sun);
}

// The line above the hub: the date as the settings say, or the weather. More Info shows the weather, or
// the day and date when the weather is already there.
static void top_line(const FaceState *st, char *out, size_t size) {
  static const char *const kFormats[] = { [TOP_DAY] = "%a %d", [TOP_DATE] = "%d %b", [TOP_MONTH] = "%b %d" };
  Top top = opt(OPT_TOP);
  if (st->more) top = top == TOP_WEATHER ? TOP_DAY : TOP_WEATHER;
  out[0] = '\0';
  if (top == TOP_WEATHER) weather_line(st->now, out, size);
  else if (top < TOP_WEATHER) {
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
  dial_marks(ctx, bounds, lit);
  char top[40];
  top_line(st, top, sizeof(top));
  graphics_context_set_text_color(ctx, text);
  text_in(ctx, top, text_small(), DATE_BOX);
  event(ctx, st, text);
  struct tm local = *localtime(&st->now);
  Seconds sec = opt(OPT_SECONDS);
  dial_hands(ctx, bounds, &local, sec == SECONDS_ALWAYS || (sec == SECONDS_MORE && st->more));
}
