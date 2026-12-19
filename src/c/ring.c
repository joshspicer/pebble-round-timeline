#include "ring.h"
#include "data.h"
#include "options.h"

// The ring is two lanes at the edge of the 260 × 260 screen, both on the 12-hour dial, from now (where the
// hour hand points) round to the same place 12 hours on:
//   the sky, outside: night as a grey track, daylight warm over it, rain and snow cut into it;
//   the calendar, inside it: each event a block for its length, the next one lit, amber when it's close.
// A black notch at now marks where the 12 hours start and end. The look-ahead style keeps only the next
// 6 hours, each 2 thinner than the last, so what's soon stands out and the rest tapers away. It tapers
// rather than fades: a colour a step darker is near black on the reflective screen, with no backlight. Either
// lane can be turned off. Arcs are graphics_fill_radial (pebble.h), angles TRIG_MAX_ANGLE a turn from
// 12 o'clock. At rest the colours are mid-tones, so the hands read first; lit (More Info, or the "Bright at
// rest" setting) they're at full brightness. Colour names are the SDK's (gcolor_definitions.h).
#define AHEAD (12 * 3600)
#define SKY_W 7          // the sky lane, in from the edge
#define LANE_GAP 3       // black between the lanes
#define CAL_W 5          // the calendar lane
#define NOTCH_DEG 3      // the black notch at now, degrees wide
#define CUT_DEG 1        // the black cut where one event block meets the next
#define POINTER 8        // the hour pointer's depth, in from the ring's inner edge
#define SOON (15 * 60)   // the next event's block turns amber this close
#define MAX_SPANS 10
#define FADE_STEP (2 * 3600) // look-ahead: each this long thinner ...
#define FADE_STEPS 3         // ... and gone after this many
#define TAPER 2              // px thinner a step

typedef struct { GColor night, rain, snow, next, later; } RingColors;
typedef struct { GColor day, accent; } ThemeColors; // daylight; the pointer and an event that's close

static const RingColors kRest = {
  { .argb = GColorDarkGrayARGB8 }, { .argb = GColorCobaltBlueARGB8 }, { .argb = GColorLightGrayARGB8 },
  { .argb = GColorLightGrayARGB8 }, { .argb = GColorDarkGrayARGB8 },
};
static const RingColors kLit = {
  { .argb = GColorDarkGrayARGB8 }, { .argb = GColorPictonBlueARGB8 }, { .argb = GColorWhiteARGB8 },
  { .argb = GColorWhiteARGB8 }, { .argb = GColorLightGrayARGB8 },
};
// By Theme (options.h), at rest and lit.
static const ThemeColors kThemes[][2] = {
  [THEME_AMBER] = { { { .argb = GColorWindsorTanARGB8 }, { .argb = GColorChromeYellowARGB8 } },
                    { { .argb = GColorChromeYellowARGB8 }, { .argb = GColorChromeYellowARGB8 } } },
  [THEME_GREEN] = { { { .argb = GColorIslamicGreenARGB8 }, { .argb = GColorSpringBudARGB8 } },
                    { { .argb = GColorScreaminGreenARGB8 }, { .argb = GColorSpringBudARGB8 } } },
  [THEME_ROSE] = { { { .argb = GColorRoseValeARGB8 }, { .argb = GColorMelonARGB8 } },
                   { { .argb = GColorMelonARGB8 }, { .argb = GColorMelonARGB8 } } },
};

int32_t ring_angle(time_t t) {
  struct tm *tm = localtime(&t);
  int secs = (tm->tm_hour % 12) * 3600 + tm->tm_min * 60 + tm->tm_sec;
  return (int32_t)((int64_t)TRIG_MAX_ANGLE * secs / (12 * 3600));
}

int ring_inner(void) { return PBL_DISPLAY_WIDTH / 2 - SKY_W - LANE_GAP - CAL_W; }

static bool s_ahead; // this draw is the look-ahead style

// An arc of a lane from t0 to t1 (arc clips them). `inset` is the lane's outer edge, px in.
static void span_arc(GContext *ctx, GRect b, time_t t0, time_t t1, int inset, int width, GColor c) {
  int32_t a0 = ring_angle(t0), a1 = a0 + (int32_t)((int64_t)TRIG_MAX_ANGLE * (t1 - t0) / AHEAD);
  GRect r = grect_inset(b, GEdgeInsets(inset));
  graphics_context_set_fill_color(ctx, c);
  if (a1 <= TRIG_MAX_ANGLE) {
    graphics_fill_radial(ctx, r, GOvalScaleModeFitCircle, width, a0, a1);
  } else { // past 12 o'clock: two arcs
    graphics_fill_radial(ctx, r, GOvalScaleModeFitCircle, width, a0, TRIG_MAX_ANGLE);
    graphics_fill_radial(ctx, r, GOvalScaleModeFitCircle, width, 0, a1 - TRIG_MAX_ANGLE);
  }
}

// Clipped to the ring's hours from now: 12, or for the look-ahead 6, each 2 thinner.
static void arc(GContext *ctx, GRect b, time_t now, time_t t0, time_t t1, int inset, int width, GColor c) {
  int steps = s_ahead ? FADE_STEPS : 1;
  time_t band = s_ahead ? FADE_STEP : AHEAD;
  for (int k = 0; k < steps; k++) {
    time_t from = now + k * band, to = from + band;
    time_t a = t0 > from ? t0 : from, z = t1 < to ? t1 : to;
    int w = width - k * TAPER;
    if (z > a && w > 0) span_arc(ctx, b, a, z, inset, w, c);
  }
}

// A black cut across the lanes, `deg` degrees wide, centred on t.
static void cut(GContext *ctx, GRect b, time_t t, int deg, int from, int width) {
  int32_t a = ring_angle(t), half = DEG_TO_TRIGANGLE(deg) / 2;
  graphics_context_set_fill_color(ctx, GColorBlack);
  graphics_fill_radial(ctx, grect_inset(b, GEdgeInsets(from)), GOvalScaleModeFitCircle, width, a - half, a + half);
}

static void sky(GContext *ctx, GRect b, time_t now, const RingColors *c, const ThemeColors *t) {
  arc(ctx, b, now, now, now + AHEAD, 0, SKY_W, c->night);
  // Daylight from each sunrise to the sunset after it: if the next sunset comes first, it's day now.
  time_t rise, set;
  data_next_sun(now, &rise, &set);
  if (set && (!rise || set < rise)) arc(ctx, b, now, now, set, 0, SKY_W, t->day);
  if (rise) arc(ctx, b, now, rise, set > rise ? set : rise + AHEAD, 0, SKY_W, t->day);
  Span s[MAX_SPANS];
  int n = data_spans(SLOT_RAIN, now, now + AHEAD, s, MAX_SPANS);
  for (int i = 0; i < n; i++) {
    arc(ctx, b, now, s[i].from, s[i].to, 0, SKY_W, s[i].text[0] == 's' ? c->snow : c->rain);
  }
}

static void calendar(GContext *ctx, GRect b, time_t now, const RingColors *c, const ThemeColors *t) {
  int inset = SKY_W + LANE_GAP;
  Span s[MAX_SPANS];
  int n = data_spans(SLOT_BUSY, now, now + AHEAD, s, MAX_SPANS);
  bool next_lit = false; // what's under way, and the next to start (the one the face names), are lit
  for (int i = 0; i < n; i++) {
    bool ahead = s[i].from > now, lit = !ahead || !next_lit;
    if (ahead && lit) next_lit = true;
    GColor col = !lit ? c->later : ahead && s[i].from - now <= SOON ? t->accent : c->next;
    arc(ctx, b, now, s[i].from, s[i].to, inset, CAL_W, col);
    if (ahead) cut(ctx, b, s[i].from, CUT_DEG, inset, CAL_W);
  }
}

// A small triangle at the ring's inner edge where the hour hand points: the hour hand is now.
static void pointer(GContext *ctx, GRect b, time_t now, GColor color) {
  GPoint c = grect_center_point(&b);
  int32_t a = ring_angle(now), half = DEG_TO_TRIGANGLE(5);
  int r = ring_inner() - 1, tip = r - POINTER;
  GPoint p[] = {
    { c.x + sin_lookup(a - half) * r / TRIG_MAX_RATIO, c.y - cos_lookup(a - half) * r / TRIG_MAX_RATIO },
    { c.x + sin_lookup(a + half) * r / TRIG_MAX_RATIO, c.y - cos_lookup(a + half) * r / TRIG_MAX_RATIO },
    { c.x + sin_lookup(a) * tip / TRIG_MAX_RATIO, c.y - cos_lookup(a) * tip / TRIG_MAX_RATIO },
  };
  GPathInfo info = { ARRAY_LENGTH(p), p };
  GPath *path = gpath_create(&info);
  graphics_context_set_fill_color(ctx, color);
  gpath_draw_filled(ctx, path);
  gpath_destroy(path);
}

void ring_draw(GContext *ctx, GRect bounds, time_t now, bool lit) {
  const RingColors *c = lit ? &kLit : &kRest;
  const ThemeColors *t = &kThemes[opt(OPT_THEME) % ARRAY_LENGTH(kThemes)][lit];
  s_ahead = opt(OPT_RING) == RING_AHEAD;
  if (opt(OPT_SKY)) sky(ctx, bounds, now, c, t);
  if (opt(OPT_CALENDAR)) calendar(ctx, bounds, now, c, t);
  cut(ctx, bounds, now, NOTCH_DEG, 0, SKY_W + LANE_GAP + CAL_W);
  pointer(ctx, bounds, now, t->accent);
}
