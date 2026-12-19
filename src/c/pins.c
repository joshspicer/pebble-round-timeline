#include "pins.h"
#include "data.h"
#include "ring.h"
#include <stdio.h>

// The icons the phone sends (PINS, pkjs/pins.js has the codes), each drawn just inside the ring where the
// hour hand will point when it happens, on a black disc that clears the hour marks under it:
//   sunrise and sunset   half a sun on the horizon, yellow or orange
//   rain, snow           a blue drop, a white flake
//   an event             a white ring
//   high, low            the temperature, yellow or ice blue
// They keep upright, so they read at a glance. One too close to the last (or to now's pointer) is left out.
#define PIN_IN 11        // the icons' centres, in from the ring's inner edge
#define BACK_R 8         // the black disc behind each
#define SPACE_DEG 12     // icons at least this far apart, degrees
#define NOW_DEG 7        // and this far from now
#define MAX_PINS 12

static GFont s_font;

void pins_init(void) { s_font = fonts_get_system_font(FONT_KEY_GOTHIC_14_BOLD); }

static void sun(GContext *ctx, GPoint p, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_circle(ctx, GPoint(p.x, p.y + 2), 5);
  graphics_context_set_fill_color(ctx, GColorBlack);
  graphics_fill_rect(ctx, GRect(p.x - 6, p.y + 3, 13, 6), 0, GCornerNone);
  graphics_context_set_stroke_color(ctx, color);
  graphics_context_set_stroke_width(ctx, 1);
  graphics_draw_line(ctx, GPoint(p.x - 6, p.y + 4), GPoint(p.x + 6, p.y + 4));
}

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

// "39°" on a black pill.
static void degrees(GContext *ctx, GPoint p, const char *value, GColor color) {
  char text[8];
  snprintf(text, sizeof(text), "%s\xc2\xb0", value);
  GSize size = graphics_text_layout_get_content_size(text, s_font, GRect(0, 0, 40, 20), GTextOverflowModeFill,
                                                     GTextAlignmentCenter);
  GRect box = GRect(p.x - size.w / 2 - 2, p.y - 7, size.w + 4, 14);
  graphics_context_set_fill_color(ctx, GColorBlack);
  graphics_fill_rect(ctx, box, 4, GCornersAll);
  graphics_context_set_text_color(ctx, color);
  graphics_draw_text(ctx, text, s_font, GRect(box.origin.x, p.y - 10, box.size.w, 16), GTextOverflowModeFill,
                     GTextAlignmentCenter, NULL);
}

static int32_t apart(int32_t a, int32_t b) {
  int32_t d = (a - b) % TRIG_MAX_ANGLE;
  if (d < 0) d += TRIG_MAX_ANGLE;
  return d > TRIG_MAX_ANGLE / 2 ? TRIG_MAX_ANGLE - d : d;
}

void pins_draw(GContext *ctx, GRect bounds, time_t now) {
  Span pins[MAX_PINS];
  int n = data_points(SLOT_PINS, now, now + ring_ahead(), pins, MAX_PINS);
  GPoint c = grect_center_point(&bounds);
  int r = ring_inner() - PIN_IN;
  int32_t last = ring_angle(now), now_a = last;
  bool any = false;
  for (int i = 0; i < n; i++) {
    int32_t a = ring_angle(pins[i].from);
    if (apart(a, now_a) < DEG_TO_TRIGANGLE(NOW_DEG) || (any && apart(a, last) < DEG_TO_TRIGANGLE(SPACE_DEG))) continue;
    last = a;
    any = true;
    GPoint p = { c.x + sin_lookup(a) * r / TRIG_MAX_RATIO, c.y - cos_lookup(a) * r / TRIG_MAX_RATIO };
    const char *t = pins[i].text;
    if (t[0] != 'H' && t[0] != 'L') {
      graphics_context_set_fill_color(ctx, GColorBlack);
      graphics_fill_circle(ctx, p, BACK_R);
    }
    switch (t[0]) {
      case 'R': sun(ctx, p, GColorIcterine); break;
      case 'S': sun(ctx, p, GColorChromeYellow); break;
      case 'D': drop(ctx, p); break;
      case 'F': flake(ctx, p); break;
      case 'E': ring_icon(ctx, p); break;
      case 'H': degrees(ctx, p, t + 1, GColorChromeYellow); break;
      case 'L': degrees(ctx, p, t + 1, GColorCeleste); break;
      default: break;
    }
  }
}
