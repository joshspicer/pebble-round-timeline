#include "ring.h"
#include "data.h"
#include "options.h"
#include <string.h>

// The ring is 1 to 4 tracks at the edge of the 260 × 260 screen, all on the 12-hour dial, from now (where
// the hour hand points) round to the same place 12 hours on. What a track shows is the phone's
// (pkjs/tracks.js): its spans carry their colours, at rest and lit, as two GColor8 bytes in hex, and maybe a
// second pair for what's only possible (a TAF's TEMPO), drawn as a stripe along the track's inner edge. A
// calendar track's blocks ("e") are coloured here instead, since what's next changes with the time: what's
// under way and the next to start are lit, later ones dim, and the next turns the theme's accent close to.
// A black notch at now marks where the 12 hours start and end. A track with nothing to show is a gap, and
// "Track guides" draws a dark hairline down each so it still shows where it is. The look-ahead style keeps only the next
// 6 hours, each 2 thinner than the last, so what's soon stands out and the rest tapers away. It tapers
// rather than fades: a colour a step darker is near black on the reflective screen, with no backlight.
// Arcs are graphics_fill_radial (pebble.h), angles TRIG_MAX_ANGLE a turn from 12 o'clock. At rest the
// colours are mid-tones, so the hands read first; lit (More Info, or "Bright at rest") they're at full
// brightness. Colour names are the SDK's (gcolor_definitions.h).
#define AHEAD (12 * 3600)
#define OUTER_W 7        // the outside track
#define TRACK_W 5        // each track inside it
#define TRACK_GAP 3      // black between tracks
#define NOTCH_DEG 3      // the black notch at now, degrees wide
#define CUT_DEG 1        // the black cut where one event block meets the next
#define POINTER 8        // the hour pointer's depth, in from the ring's inner edge
#define SOON (15 * 60)   // the next event's block turns the accent colour this close
#define MAX_SPANS 16
#define FADE_STEP (2 * 3600) // look-ahead: each this long thinner ...
#define FADE_STEPS 3         // ... and gone after this many
#define TAPER 2              // px thinner a step
#define STRIPE 2             // a possible colour's stripe, px wide

typedef struct { GColor next, later; } CalendarColors;
static const CalendarColors kRest = { { .argb = GColorLightGrayARGB8 }, { .argb = GColorDarkGrayARGB8 } };
static const CalendarColors kLit = { { .argb = GColorWhiteARGB8 }, { .argb = GColorLightGrayARGB8 } };
// The pointer, and an event that's close, by Theme (options.h).
static const GColor8 kAccent[] = {
  [THEME_AMBER] = { .argb = GColorChromeYellowARGB8 },
  [THEME_GREEN] = { .argb = GColorSpringBudARGB8 },
  [THEME_ROSE] = { .argb = GColorMelonARGB8 },
};

static int tracks(void) { return opt(OPT_TRACKS) + 1; }
static int track_w(int i) { return i ? TRACK_W : OUTER_W; }
static int track_inset(int i) {
  int inset = 0;
  for (int k = 0; k < i; k++) inset += track_w(k) + TRACK_GAP;
  return inset;
}

int32_t ring_angle(time_t t) {
  struct tm *tm = localtime(&t);
  int secs = (tm->tm_hour % 12) * 3600 + tm->tm_min * 60 + tm->tm_sec;
  return (int32_t)((int64_t)TRIG_MAX_ANGLE * secs / (12 * 3600));
}

int ring_inner(void) { return PBL_DISPLAY_WIDTH / 2 - track_inset(tracks() - 1) - track_w(tracks() - 1); }

static bool s_ahead; // this draw is the look-ahead style

// An arc from t0 to t1 (arc clips them). `inset` is the track's outer edge, px in.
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

// Clipped to the ring's hours from now: 12, or for the look-ahead 6, each 2 thinner. A `stripe` (px; 0 for
// the whole width) keeps to the inner edge, wherever the taper puts it.
static void arc(GContext *ctx, GRect b, time_t now, time_t t0, time_t t1, int inset, int width, int stripe,
                GColor c) {
  int steps = s_ahead ? FADE_STEPS : 1;
  time_t band = s_ahead ? FADE_STEP : AHEAD;
  for (int k = 0; k < steps; k++) {
    time_t from = now + k * band, to = from + band;
    time_t a = t0 > from ? t0 : from, z = t1 < to ? t1 : to;
    int w = width - k * TAPER;
    int sw = stripe && stripe < w ? stripe : w;
    if (z > a && w > 0) span_arc(ctx, b, a, z, inset + w - sw, sw, c);
  }
}

// A track's guide: a hairline over the ring's hours, down the middle of its thinnest part (the look-ahead
// tapers), so it runs as one line.
static void guide(GContext *ctx, GRect b, time_t now, int inset, int width) {
  int thinnest = s_ahead ? width - (FADE_STEPS - 1) * TAPER : width;
  int mid = thinnest > 1 ? thinnest / 2 : 0;
  span_arc(ctx, b, now, now + ring_ahead(), inset + mid, 1, GColorDarkGray);
}

// A black cut across the tracks, `deg` degrees wide, centred on t.
static void cut(GContext *ctx, GRect b, time_t t, int deg, int from, int width) {
  int32_t a = ring_angle(t), half = DEG_TO_TRIGANGLE(deg) / 2;
  graphics_context_set_fill_color(ctx, GColorBlack);
  graphics_fill_radial(ctx, grect_inset(b, GEdgeInsets(from)), GOvalScaleModeFitCircle, width, a - half, a + half);
}

static int hex_digit(char c) { return c >= 'A' ? (c - 'A' + 10) & 15 : (c - '0') & 15; }

// A span's colour (`pair` 0) or its possible colour (1): that pair's rest or lit byte ("E4F8E0F0"); false
// if there's none, or it's clear.
static bool span_color(const char *text, int pair, bool lit, GColor *out) {
  if (strlen(text) < (size_t)(4 * pair + 4)) return false;
  const char *h = text + 4 * pair + (lit ? 2 : 0);
  *out = (GColor){ .argb = (uint8_t)(hex_digit(h[0]) << 4 | hex_digit(h[1])) };
  return out->a != 0;
}

static void track(GContext *ctx, GRect b, time_t now, int i, bool lit, GColor accent) {
  const CalendarColors *c = lit ? &kLit : &kRest;
  int inset = track_inset(i), w = track_w(i);
  Span s[MAX_SPANS];
  if (opt(OPT_GUIDES)) guide(ctx, b, now, inset, w);
  int n = data_spans(SLOT_TRACK0 + i, now, now + AHEAD, s, MAX_SPANS);
  bool next_lit = false;
  for (int k = 0; k < n; k++) {
    GColor col;
    if (s[k].text[0] == 'e' && !s[k].text[1]) { // a calendar block
      bool ahead = s[k].from > now, on = !ahead || !next_lit;
      if (ahead && on) next_lit = true;
      col = !on ? c->later : ahead && s[k].from - now <= SOON ? accent : c->next;
      arc(ctx, b, now, s[k].from, s[k].to, inset, w, 0, col);
      if (ahead) cut(ctx, b, s[k].from, CUT_DEG, inset, w);
      continue;
    }
    if (span_color(s[k].text, 0, lit, &col)) arc(ctx, b, now, s[k].from, s[k].to, inset, w, 0, col);
    if (span_color(s[k].text, 1, lit, &col)) arc(ctx, b, now, s[k].from, s[k].to, inset, w, STRIPE, col);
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

GColor ring_accent(void) { return kAccent[opt(OPT_THEME) % ARRAY_LENGTH(kAccent)]; }

time_t ring_ahead(void) { return opt(OPT_RING) == RING_AHEAD ? FADE_STEP * FADE_STEPS : AHEAD; }

void ring_draw(GContext *ctx, GRect bounds, time_t now, bool lit) {
  s_ahead = opt(OPT_RING) == RING_AHEAD;
  for (int i = 0; i < tracks(); i++) track(ctx, bounds, now, i, lit, ring_accent());
  cut(ctx, bounds, now, NOTCH_DEG, 0, PBL_DISPLAY_WIDTH / 2 - ring_inner());
  pointer(ctx, bounds, now, ring_accent());
}
