#include "dial.h"
#include "digits.h"
#include "ring.h"
#include "options.h"
#include "text.h"

// The dial inside the ring: a mark at each hour (longer at 12, 3, 6 and 9), the now marker (a bar where the hour
// hand points, through every track to a little inside the ring, so its shape tells it apart when the backlight
// washes the colours out) and the hands, drawn before the text so they never hide a letter, as the settings say (options.h: marks, hand colour, bolder hands). Angles are
// TRIG_MAX_ANGLE a turn from 12 o'clock, with sin_lookup/cos_lookup (pebble.h). The hands have black
// keylines; white is the default because on a reflective screen it reads brightest with the backlight off.
#define MARK_GAP 4       // between the ring and the marks
#define MARK_LEN 4
#define MAJOR_LEN 9
#define NOW_W 5
#define NOW_IN 12        // how far the now marker reaches inside the ring ...
#define NOW_IN_HANDS 6   // ... and with hands, which point at it: clear of the minute hand's tip as it passes
#define NOW_CLEAR 10     // an hour mark closer to it than this, centre to centre, is left out
// The hands' lengths with two tracks (ring_inner() 115); they scale with the dial.
#define DESIGN_INNER 115
#define HOUR_LEN 60
#define MINUTE_LEN 92
#define SECOND_LEN 100
#define SECOND_TAIL 18
#define HOUR_W 8
#define MINUTE_W 6
#define BOLD_EXTRA 4     // bolder hands are this much wider
#define SECOND_W 2
#define KEYLINE 2
#define HUB_R 6

static GPoint at(GPoint c, int32_t angle, int len) {
  return GPoint(c.x + sin_lookup(angle) * len / TRIG_MAX_RATIO, c.y - cos_lookup(angle) * len / TRIG_MAX_RATIO);
}

// A hand from `from` to `to` px along `angle`: black first, wider, then its colour.
static void hand(GContext *ctx, GPoint c, int32_t angle, int from, int to, int width, GColor color) {
  graphics_context_set_stroke_color(ctx, GColorBlack);
  graphics_context_set_stroke_width(ctx, width + 2 * KEYLINE);
  graphics_draw_line(ctx, at(c, angle, from), at(c, angle, to));
  graphics_context_set_stroke_color(ctx, color);
  graphics_context_set_stroke_width(ctx, width);
  graphics_draw_line(ctx, at(c, angle, from), at(c, angle, to));
}

// By Hands (options.h).
static const GColor8 kHands[] = { { .argb = GColorWhiteARGB8 }, { .argb = GColorChromeYellowARGB8 },
                                  { .argb = GColorCelesteARGB8 } };

static GColor hand_color(void) { return kHands[opt(OPT_HANDS) % ARRAY_LENGTH(kHands)]; }

void dial_marks(GContext *ctx, GRect bounds, time_t now, bool lit) {
  GPoint c = grect_center_point(&bounds);
  int32_t now_a = ring_angle(now);
  int outer = ring_inner() - MARK_GAP;
  for (int h = 0; h < 12; h++) {
    bool major = h % 3 == 0;
    if (opt(OPT_MARKS) == MARKS_NONE || (!major && opt(OPT_MARKS) == MARKS_QUARTERS)) continue;
    int32_t a = TRIG_MAX_ANGLE * h / 12;
    if (ring_apart(a, now_a, outer) < NOW_CLEAR) continue;
    graphics_context_set_stroke_color(ctx, major || lit ? GColorLightGray : GColorDarkGray);
    graphics_context_set_stroke_width(ctx, major ? 3 : 2);
    graphics_draw_line(ctx, at(c, a, outer - (major ? MAJOR_LEN : MARK_LEN)), at(c, a, outer));
  }
  int in = opt(OPT_TIME) == TIME_ANALOG ? NOW_IN_HANDS : NOW_IN;
  hand(ctx, c, now_a, ring_inner() - in, PBL_DISPLAY_WIDTH / 2 + NOW_W, NOW_W, ring_accent());
}

void dial_hands(GContext *ctx, GRect bounds, const struct tm *t, bool seconds) {
  GPoint c = grect_center_point(&bounds);
  int32_t minute = TRIG_MAX_ANGLE * (t->tm_min * 60 + t->tm_sec) / 3600;
  int32_t hour = TRIG_MAX_ANGLE * ((t->tm_hour % 12) * 60 + t->tm_min) / 720;
  GColor color = hand_color();
  int inner = ring_inner();
  int extra = opt(OPT_BOLD) ? BOLD_EXTRA : 0;
  hand(ctx, c, hour, 0, HOUR_LEN * inner / DESIGN_INNER, HOUR_W + extra, color);
  hand(ctx, c, minute, 0, MINUTE_LEN * inner / DESIGN_INNER, MINUTE_W + extra, color);
  if (seconds) {
    hand(ctx, c, TRIG_MAX_ANGLE * t->tm_sec / 60, -SECOND_TAIL, SECOND_LEN * inner / DESIGN_INNER, SECOND_W, GColorRed);
  }
  graphics_context_set_fill_color(ctx, GColorBlack);
  graphics_fill_circle(ctx, c, HUB_R + KEYLINE);
  graphics_context_set_fill_color(ctx, seconds ? GColorRed : color);
  graphics_fill_circle(ctx, c, HUB_R);
}

void dial_digits(GContext *ctx, GRect box, time_t now) {
  char clock[8];
  text_clock(now, clock, sizeof(clock));
  const DigitFont *f = digits_fit(box.size);
  GPoint c = grect_center_point(&box);
  int w = digits_w("00:00", f); // the same whatever the time, so an icon doesn't shift with it
  text_at(GRect(c.x - w / 2, c.y - f->height / 2, w, f->height));
  digits_draw(ctx, clock, f, GPoint(c.x - digits_w(clock, f) / 2, c.y - f->height / 2), hand_color());
}
