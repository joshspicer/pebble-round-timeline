#include "face.h"
#include "data.h"
#include "dial.h"
#include "ring.h"
#include "text.h"
#include <string.h>

// The face on a 260 × 260 round screen (gabbro, developer.repebble.com/guides/tools-and-resources/
// hardware-information): the timeline ring at the edge (ring.c), the dial inside it, the date above the hub
// and the next event below it, all inside the ring. More Info brings everything up to full brightness and
// names the event after the next one.
_Static_assert(PBL_DISPLAY_WIDTH == 260 && PBL_DISPLAY_HEIGHT == 260, "layout is for Pebble Round 2 (gabbro)");
#define DATE_BOX GRect(70, 64, 120, 24)
#define WHEN_BOX GRect(45, 156, 170, 20)
#define TITLE_BOX GRect(45, 176, 170, 28)

void face_init(void) { text_init(); }

static void upcase(char *s) { for (; *s; s++) if (*s >= 'a' && *s <= 'z') *s -= 32; }

// "15:28 in 5h 20m" today, "SAT 09:30" later; the title under it, cut to fit ("…").
static void event(GContext *ctx, const FaceState *st, GColor color) {
  Event e;
  if (!data_event(st->now, st->more ? 1 : 0, &e)) return;
  char when[32], clock[8];
  text_clock(e.start, clock, sizeof(clock));
  struct tm now = *localtime(&st->now), day = *localtime(&e.start);
  if (day.tm_yday == now.tm_yday && day.tm_year == now.tm_year) {
    char left[12];
    text_countdown((int)(e.start - st->now), left, sizeof(left));
    snprintf(when, sizeof(when), "%s in %s", clock, left);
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

void face_draw(GContext *ctx, GRect bounds, const FaceState *st) {
  graphics_context_set_fill_color(ctx, GColorBlack);
  graphics_fill_rect(ctx, bounds, 0, GCornerNone);
  GColor text = st->more ? GColorWhite : GColorLightGray;

  ring_draw(ctx, bounds, st->now, st->more);
  dial_marks(ctx, bounds, st->more);
  char date[12];
  struct tm local = *localtime(&st->now);
  strftime(date, sizeof(date), "%a %d", &local);
  upcase(date);
  graphics_context_set_text_color(ctx, text);
  text_in(ctx, date, text_small(), DATE_BOX);
  event(ctx, st, text);
  dial_hands(ctx, bounds, &local, st->seconds);
}
