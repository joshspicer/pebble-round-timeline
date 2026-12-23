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
// The dial's now marker (dial.c) crosses every track where the 12 hours start and end. A track with nothing to
// show in the ring's hours gives its room to the rest, which move outward in order; with "Track guides" on it
// keeps it, and a dark hairline down each shows where it is. The look-ahead style keeps only the next
// 6 hours, each 2 thinner than the last, so what's soon stands out and the rest tapers away. It tapers
// rather than fades: a colour a step darker is near black on the reflective screen, with no backlight.
// Arcs are graphics_fill_radial (pebble.h), angles TRIG_MAX_ANGLE a turn from 12 o'clock. At rest the
// colours are mid-tones, so the hands read first; lit (More Info, or "Bright at rest") they're at full
// brightness. Colour names are the SDK's (gcolor_definitions.h).
#define AHEAD (12 * 3600)
#define OUTER_W 7        // the outside track
#define TRACK_W 5        // each track inside it
#define TRACK_GAP 3      // black between tracks
#define CUT_DEG 1        // the black cut where one event block meets the next
#define SOON (15 * 60)   // the next event's block turns the accent colour this close
#define UNDER_NOW (5 * 60) // the now marker covers about this long either side of now
#define MAX_SPANS 16
#define FADE_STEP (2 * 3600) // look-ahead: each this long thinner ...
#define FADE_STEPS 3         // ... and gone after this many
#define TAPER 2              // px thinner a step
#define STRIPE 2             // a possible colour's stripe, px wide

typedef struct { GColor next, later; } CalendarColors;
static const CalendarColors kRest = { { .argb = GColorLightGrayARGB8 }, { .argb = GColorDarkGrayARGB8 } };
static const CalendarColors kLit = { { .argb = GColorWhiteARGB8 }, { .argb = GColorLightGrayARGB8 } };
// The now marker, and an event that's close, by Theme (options.h).
static const GColor8 kAccent[] = {
  [THEME_AMBER] = { .argb = GColorChromeYellowARGB8 },
  [THEME_GREEN] = { .argb = GColorSpringBudARGB8 },
  [THEME_ROSE] = { .argb = GColorMelonARGB8 },
};

int32_t ring_angle(time_t t) {
  struct tm *tm = localtime(&t);
  int secs = (tm->tm_hour % 12) * 3600 + tm->tm_min * 60 + tm->tm_sec;
  return (int32_t)((int64_t)TRIG_MAX_ANGLE * secs / (12 * 3600));
}

int ring_apart(int32_t a, int32_t b, int r) {
  int32_t d = (a - b) % TRIG_MAX_ANGLE;
  if (d < 0) d += TRIG_MAX_ANGLE;
  if (d > TRIG_MAX_ANGLE / 2) d = TRIG_MAX_ANGLE - d;
  return (int)((int64_t)d * r * 6283 / 1000 / TRIG_MAX_ANGLE); // 2π r per turn
}

static bool s_ahead; // this draw is the look-ahead style
static int s_inner = PBL_DISPLAY_WIDTH / 2 - OUTER_W; // this draw's inner edge

int ring_inner(void) { return s_inner; }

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

// A black cut across a track, centred on t.
static void cut(GContext *ctx, GRect b, time_t t, int inset, int width) {
  int32_t a = ring_angle(t), half = DEG_TO_TRIGANGLE(CUT_DEG) / 2;
  graphics_context_set_fill_color(ctx, GColorBlack);
  graphics_fill_radial(ctx, grect_inset(b, GEdgeInsets(inset)), GOvalScaleModeFitCircle, width, a - half, a + half);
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

// Whether any of a track's spans can be seen: more than the now marker covers, either side of it.
static bool shows(const Span *s, int n, time_t now) {
  for (int k = 0; k < n; k++) {
    if (s[k].to > now + UNDER_NOW && s[k].from < now + AHEAD - UNDER_NOW) return true;
  }
  return false;
}

// Track i, `inset` px in and `w` wide; false if it has nothing to show and gives up its room.
static bool track(GContext *ctx, GRect b, time_t now, int i, int inset, int w, bool lit) {
  const CalendarColors *c = lit ? &kLit : &kRest;
  Span s[MAX_SPANS];
  int n = data_spans(SLOT_TRACK0 + i, now, now + ring_ahead(), s, MAX_SPANS);
  if (opt(OPT_GUIDES)) guide(ctx, b, now, inset, w);
  else if (!shows(s, n, now)) return false;
  bool next_lit = false;
  for (int k = 0; k < n; k++) {
    GColor col;
    if (s[k].text[0] == 'e' && !s[k].text[1]) { // a calendar block
      bool ahead = s[k].from > now, on = !ahead || !next_lit;
      if (ahead && on) next_lit = true;
      col = !on ? c->later : ahead && s[k].from - now <= SOON ? ring_accent() : c->next;
      arc(ctx, b, now, s[k].from, s[k].to, inset, w, 0, col);
      if (ahead) cut(ctx, b, s[k].from, inset, w);
      continue;
    }
    if (span_color(s[k].text, 0, lit, &col)) arc(ctx, b, now, s[k].from, s[k].to, inset, w, 0, col);
    if (span_color(s[k].text, 1, lit, &col)) arc(ctx, b, now, s[k].from, s[k].to, inset, w, STRIPE, col);
  }
  return true;
}

GColor ring_accent(void) { return kAccent[opt(OPT_THEME) % ARRAY_LENGTH(kAccent)]; }

time_t ring_ahead(void) { return opt(OPT_RING) == RING_AHEAD ? FADE_STEP * FADE_STEPS : AHEAD; }

void ring_draw(GContext *ctx, GRect bounds, time_t now, bool lit) {
  s_ahead = opt(OPT_RING) == RING_AHEAD;
  int inset = 0;
  for (int i = 0; i <= opt(OPT_TRACKS); i++) {
    int w = inset ? TRACK_W : OUTER_W;
    if (track(ctx, bounds, now, i, inset, w, lit)) inset += w + TRACK_GAP;
  }
  // With no track at all, the outside one's room is still kept, for the now marker.
  s_inner = PBL_DISPLAY_WIDTH / 2 - (inset ? inset - TRACK_GAP : OUTER_W);
}
