#include "pins.h"
#include "data.h"
#include "icons.h"
#include "ring.h"
#include "text.h"
#include "trip.h"
#include <stdio.h>

// The icons the phone sends (PINS, pkjs/pins.js has the codes), each drawn just inside the ring where the
// hour hand will point when it happens, on black; an hour mark it would half cover goes:
//   sunrise and sunset   half a sun on the horizon under an arrow up or down, yellow or orange
//   rain, snow           a blue drop, a white flake
//   an event             a white ring
//   night landings count a crescent moon
//   high, low            the temperature, yellow or ice blue
//   a crosswind          "18X", red: over the settings' limit, and how strong it gets
//   a flight category    its name, in aviationweather.gov's colours (VFR green, MVFR blue, IFR red, LIFR magenta)
// All the black goes down first, so one's never cuts into the next one.
// They keep upright, so they read at a glance. One that would touch the last (by their reach along the ring) or the now
// marker is left out, and so is any in the ring's last hour: there the 12 hours come
// round to now again, so an icon just behind the hand would read as now. One that would touch the text moves out.
#define PIN_IN 11        // the icons' centres, at least this far in from the ring's inner edge
#define PIN_OFF 2        // a long label goes further in, to sit this far off the ring ...
#define PIN_DEEPEST 104  // ... but its centre no closer to the dial's than this, clear of the text
#define TEXT_CLEAR 3     // and this far from text
#define OUT_MOST 18      // moving out at most this much for it
#define MARK_IN 14       // the hour marks (dial.c) end this far inside the ring, and are at most ...
#define MARK_W 5         // ... this wide with a little room
#define BACK_R 8         // the black disc behind each
#define PILL_CLEAR 2     // and the black pill reaches this far above and below its text
#define SPACE_PX 3       // icons at least this far apart, edge to edge
#define NOW_PX 8         // and this far from now, edge to centre
#define BEHIND 3600      // none in the ring's last this long
#define FULL (12 * 3600) // the whole ring
#define MAX_PINS 12

static GFont s_font;

void pins_init(void) { s_font = fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD); }

static void drop(GContext *ctx, GPoint p) {
  graphics_context_set_fill_color(ctx, GColorPictonBlue);
  graphics_fill_circle(ctx, GPoint(p.x, p.y + 2), 3);
  GPoint tip[] = { { p.x - 3, p.y + 1 }, { p.x + 3, p.y + 1 }, { p.x, p.y - 5 } };
  GPathInfo info = { ARRAY_LENGTH(tip), tip };
  GPath *path = gpath_create(&info);
  gpath_draw_filled(ctx, path);
  gpath_destroy(path);
}

static void flake(GContext *ctx, GPoint p) {
  graphics_context_set_stroke_color(ctx, GColorWhite);
  graphics_context_set_stroke_width(ctx, 1);
  graphics_draw_line(ctx, GPoint(p.x, p.y - 5), GPoint(p.x, p.y + 5));
  graphics_draw_line(ctx, GPoint(p.x - 4, p.y - 3), GPoint(p.x + 4, p.y + 3));
  graphics_draw_line(ctx, GPoint(p.x - 4, p.y + 3), GPoint(p.x + 4, p.y - 3));
}

static void ring_icon(GContext *ctx, GPoint p) {
  graphics_context_set_stroke_color(ctx, GColorWhite);
  graphics_context_set_stroke_width(ctx, 2);
  graphics_draw_circle(ctx, p, 3);
}

static void moon(GContext *ctx, GPoint p) {
  graphics_context_set_fill_color(ctx, GColorPastelYellow);
  graphics_fill_circle(ctx, p, 5);
  graphics_context_set_fill_color(ctx, GColorBlack);
  graphics_fill_circle(ctx, GPoint(p.x + 3, p.y - 2), 4);
}

static bool is_pill(const char *t) { return t[0] == 'H' || t[0] == 'L' || t[0] == 'C' || t[0] == 'X'; }

// A pill's text: "39°" for a high or low ("H39"), the category for a flight category ("CIFR"), "18X" for a
// crosswind ("X18").
static GSize pill_size(const char *t, char *text, size_t size) {
  snprintf(text, size, t[0] == 'C' ? "%s" : t[0] == 'X' ? "%sX" : "%s\xc2\xb0", t + 1);
  GSize s = graphics_text_layout_get_content_size(text, s_font, GRect(0, 0, 60, 24), GTextOverflowModeFill,
                                                  GTextAlignmentCenter);
  return GSize(s.w + 4, 16);
}

// Half an icon's width.
static int half_width(const char *t) {
  char text[8];
  return is_pill(t) ? pill_size(t, text, sizeof(text)).w / 2 : BACK_R;
}

static void pill(GContext *ctx, GPoint p, const char *t, GColor color) {
  char text[8];
  GSize size = pill_size(t, text, sizeof(text));
  graphics_context_set_text_color(ctx, color);
  graphics_draw_text(ctx, text, s_font, GRect(p.x - size.w / 2, p.y - 13, size.w, 22), GTextOverflowModeFill,
                     GTextAlignmentCenter, NULL);
}

// The black behind one.
static void back(GContext *ctx, GPoint p, const char *t) {
  char text[8];
  graphics_context_set_fill_color(ctx, GColorBlack);
  if (is_pill(t)) {
    GSize size = pill_size(t, text, sizeof(text));
    GRect box = GRect(p.x - size.w / 2, p.y - size.h / 2, size.w, size.h);
    graphics_fill_rect(ctx, grect_inset(box, GEdgeInsets(-PILL_CLEAR, 0)), 4, GCornersAll);
  } else graphics_fill_circle(ctx, p, BACK_R);
}

static void pin(GContext *ctx, GPoint p, const char *t) {
  switch (t[0]) {
    case 'R': icons_sun(ctx, GPoint(p.x - 6, p.y - 5), true, GColorIcterine); break;
    case 'S': icons_sun(ctx, GPoint(p.x - 6, p.y - 5), false, GColorChromeYellow); break;
    case 'D': drop(ctx, p); break;
    case 'F': flake(ctx, p); break;
    case 'E': ring_icon(ctx, p); break;
    case 'N': moon(ctx, p); break;
    case 'X': pill(ctx, p, t, GColorRed); break;
    case 'H': pill(ctx, p, t, GColorChromeYellow); break;
    case 'L': pill(ctx, p, t, GColorCeleste); break;
    case 'C': pill(ctx, p, t, trip_color(t + 1)); break;
    default: break;
  }
}

// Blacks out the hour mark nearest angle a if an icon there, reaching `along` px each way round the ring, touches it.
static void clear_mark(GContext *ctx, GPoint c, int32_t a, int along) {
  int32_t hour = TRIG_MAX_ANGLE * ((a * 12 + TRIG_MAX_ANGLE / 2) / TRIG_MAX_ANGLE) / 12;
  int out = ring_inner() - 3, in = ring_inner() - MARK_IN;
  if (ring_apart(a, hour, in) > along + MARK_W) return;
  int32_t sin = sin_lookup(hour), cos = cos_lookup(hour);
  graphics_context_set_stroke_color(ctx, GColorBlack);
  graphics_context_set_stroke_width(ctx, MARK_W);
  graphics_draw_line(ctx, GPoint(c.x + sin * in / TRIG_MAX_RATIO, c.y - cos * in / TRIG_MAX_RATIO),
                     GPoint(c.x + sin * out / TRIG_MAX_RATIO, c.y - cos * out / TRIG_MAX_RATIO));
}

static GPoint pin_at(GPoint c, int32_t a, int r) {
  return GPoint(c.x + sin_lookup(a) * r / TRIG_MAX_RATIO, c.y - cos_lookup(a) * r / TRIG_MAX_RATIO);
}

static bool clear_of_text(GPoint p, int half) {
  int w = half + TEXT_CLEAR, h = BACK_R + TEXT_CLEAR;
  return text_clear(GRect(p.x - w, p.y - h, 2 * w, 2 * h));
}

void pins_draw(GContext *ctx, GRect bounds, time_t now, int open) {
  Span pins[MAX_PINS];
  time_t ahead = ring_ahead() < FULL - BEHIND ? ring_ahead() : FULL - BEHIND;
  int n = data_points(SLOT_PINS, now, now + ahead, pins, MAX_PINS);
  GPoint c = grect_center_point(&bounds);
  int inner = ring_inner(), r = inner - PIN_IN;
  int32_t now_a = ring_angle(now), last = 0;
  int last_reach = -1; // none placed yet
  struct { GPoint at; const char *text; } placed[MAX_PINS];
  int count = 0;
  for (int i = 0; i < n; i++) {
    const char *t = pins[i].text;
    int32_t a = ring_angle(pins[i].from);
    int half = half_width(t);
    int32_t sin = sin_lookup(a), cos = cos_lookup(a);
    int deep = half * (sin < 0 ? -sin : sin) / TRIG_MAX_RATIO; // its reach towards the centre ...
    int along = half * (cos < 0 ? -cos : cos) / TRIG_MAX_RATIO; // ... and along the ring: at the sides, only its height
    if (along < BACK_R) along = BACK_R;
    if (ring_apart(a, now_a, r) < along + NOW_PX) continue;
    if (last_reach >= 0 && ring_apart(a, last, r) < last_reach + along + SPACE_PX) continue;
    last = a;
    last_reach = along;
    int at = inner - PIN_OFF - deep;
    if (at < PIN_DEEPEST) at = PIN_DEEPEST;
    if (at > r) at = r;
    GPoint p = pin_at(c, a, at);
    for (int out = 1; out <= OUT_MOST && !clear_of_text(p, half); out++) p = pin_at(c, a, at + out);
    if (p.y + BACK_R > open) continue; // whole, or not at all
    clear_mark(ctx, c, a, along);
    back(ctx, p, t);
    placed[count].at = p;
    placed[count++].text = t;
  }
  for (int i = 0; i < count; i++) pin(ctx, placed[i].at, placed[i].text);
}
