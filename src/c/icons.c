#include "icons.h"
#include "text.h"

// The icons (icons.h has what each means), as vector shapes in a 16 × 16 box. The low-battery level bars are red:
// the one thing to notice.
#define SIZE ICONS_H
#define GAP 7
#define CLEAR 2         // the black behind each reaches this far round it
#define COUNT_GAP 2     // an icon to its count
#define COUNT_MAX 9     // more shows as "9+"
#define WATCH_LOW_PERCENT 20
#define ALARM_AHEAD (24 * 3600)

typedef void (*IconFn)(GContext *ctx, GPoint o);

static GColor s_color; // this draw's icon colour, for the filled shapes

static void fill(GContext *ctx, GColor c) { graphics_context_set_fill_color(ctx, c); }

static void alarm(GContext *ctx, GPoint o) {
  graphics_draw_circle(ctx, GPoint(o.x + 8, o.y + 9), 6);
  graphics_draw_line(ctx, GPoint(o.x + 8, o.y + 9), GPoint(o.x + 8, o.y + 5));
  graphics_draw_line(ctx, GPoint(o.x + 8, o.y + 9), GPoint(o.x + 11, o.y + 9));
  graphics_draw_line(ctx, GPoint(o.x + 1, o.y + 3), GPoint(o.x + 4, o.y));
  graphics_draw_line(ctx, GPoint(o.x + 15, o.y + 3), GPoint(o.x + 12, o.y));
}

static void quiet(GContext *ctx, GPoint o) {
  // A crescent moon: a disc with a black one over its upper right.
  fill(ctx, s_color);
  graphics_fill_circle(ctx, GPoint(o.x + 8, o.y + 8), 7);
  fill(ctx, GColorBlack);
  graphics_fill_circle(ctx, GPoint(o.x + 12, o.y + 5), 6);
}

static void phone_outline(GContext *ctx, GPoint o) {
  graphics_draw_round_rect(ctx, GRect(o.x + 3, o.y, 10, 16), 2);
}

static void low_bar(GContext *ctx, GRect r) {
  fill(ctx, GColorRed);
  graphics_fill_rect(ctx, r, 0, GCornerNone);
}

static void phone_low(GContext *ctx, GPoint o) {
  phone_outline(ctx, o);
  low_bar(ctx, GRect(o.x + 5, o.y + 11, 6, 3));
}

static void watch_outline(GContext *ctx, GPoint o) {
  graphics_draw_line(ctx, GPoint(o.x + 5, o.y), GPoint(o.x + 11, o.y));
  graphics_draw_line(ctx, GPoint(o.x + 5, o.y + 15), GPoint(o.x + 11, o.y + 15));
  graphics_draw_circle(ctx, GPoint(o.x + 8, o.y + 8), 5);
}

static void watch_low(GContext *ctx, GPoint o) {
  watch_outline(ctx, o);
  low_bar(ctx, GRect(o.x + 6, o.y + 9, 5, 2));
}

// A slash across an icon, cut out of it with a black keyline so the two don't merge.
static void slash(GContext *ctx, GPoint o) {
  graphics_context_set_stroke_color(ctx, GColorBlack);
  graphics_context_set_stroke_width(ctx, 5);
  graphics_draw_line(ctx, GPoint(o.x + 1, o.y + 15), GPoint(o.x + 15, o.y + 1));
  graphics_context_set_stroke_color(ctx, s_color);
  graphics_context_set_stroke_width(ctx, 2);
  graphics_draw_line(ctx, GPoint(o.x + 1, o.y + 15), GPoint(o.x + 15, o.y + 1));
}

static void no_phone(GContext *ctx, GPoint o) {
  phone_outline(ctx, o);
  slash(ctx, o);
}

static void charging(GContext *ctx, GPoint o) {
  // A lightning bolt, filled and outlined so its thin waist still reads.
  static GPoint bolt[] = {{10, 1}, {4, 9}, {8, 9}, {6, 15}, {12, 7}, {8, 7}, {11, 1}};
  GPathInfo info = { ARRAY_LENGTH(bolt), bolt };
  GPath *path = gpath_create(&info);
  gpath_move_to(path, o);
  fill(ctx, s_color);
  gpath_draw_filled(ctx, path);
  gpath_draw_outline(ctx, path);
  gpath_destroy(path);
}

static void notifications(GContext *ctx, GPoint o) {
  // A speech bubble with its tail at the lower left.
  graphics_draw_round_rect(ctx, GRect(o.x + 1, o.y + 1, 14, 10), 3);
  graphics_draw_line(ctx, GPoint(o.x + 4, o.y + 11), GPoint(o.x + 3, o.y + 15));
  graphics_draw_line(ctx, GPoint(o.x + 3, o.y + 15), GPoint(o.x + 8, o.y + 11));
}

static void offline(GContext *ctx, GPoint o) {
  // A cloud, struck through.
  fill(ctx, s_color);
  graphics_fill_circle(ctx, GPoint(o.x + 5, o.y + 10), 4);
  graphics_fill_circle(ctx, GPoint(o.x + 10, o.y + 8), 5);
  graphics_fill_rect(ctx, GRect(o.x + 5, o.y + 9, 10, 5), 2, GCornersRight);
  slash(ctx, o);
}

static void music(GContext *ctx, GPoint o) {
  // An eighth note.
  fill(ctx, s_color);
  graphics_fill_circle(ctx, GPoint(o.x + 6, o.y + 12), 3);
  graphics_draw_line(ctx, GPoint(o.x + 8, o.y + 12), GPoint(o.x + 8, o.y + 1));
  graphics_draw_line(ctx, GPoint(o.x + 8, o.y + 1), GPoint(o.x + 13, o.y + 5));
}

// "3", "9+", or "" for one: an icon on its own means one.
static void count_text(int count, char *out, size_t size) {
  if (count < 2) out[0] = '\0';
  else if (count > COUNT_MAX) snprintf(out, size, "%d+", COUNT_MAX);
  else snprintf(out, size, "%d", count);
}

static const IconFn kIcons[ICON_COUNT] = {
  [ICON_NO_PHONE] = no_phone, [ICON_WATCH_LOW] = watch_low, [ICON_PHONE_LOW] = phone_low, [ICON_QUIET] = quiet,
  [ICON_NOTIFICATIONS] = notifications, [ICON_ALARM] = alarm, [ICON_CHARGING] = charging, [ICON_OFFLINE] = offline,
  [ICON_MUSIC] = music,
};

static int icon_width(int count, GFont font) {
  char c[4];
  count_text(count, c, sizeof(c));
  return SIZE + (c[0] ? COUNT_GAP + text_w(c, font) : 0);
}

void icons_watch(time_t now, int counts[ICON_COUNT]) {
  BatteryChargeState b = battery_state_service_peek();
  time_t alarm_at = 0;
  counts[ICON_NO_PHONE] = !connection_service_peek_pebble_app_connection();
  counts[ICON_WATCH_LOW] = b.charge_percent <= WATCH_LOW_PERCENT && !b.is_charging && !b.is_plugged;
  counts[ICON_QUIET] = quiet_time_is_active();
  counts[ICON_ALARM] = alarm_service_peek_next(&alarm_at) && alarm_at - now < ALARM_AHEAD; // SDK 4.33
  counts[ICON_CHARGING] = b.is_plugged;
}

GRect icons_draw(GContext *ctx, GPoint top, int room, GColor color, const int counts[ICON_COUNT]) {
  s_color = color;
  GFont font = fonts_get_system_font(FONT_KEY_GOTHIC_14_BOLD);
  int w = -GAP, end = 0; // the icons before `end` fit
  for (; end < ICON_COUNT; end++) {
    int more = counts[end] ? icon_width(counts[end], font) + GAP : 0;
    if (w + more > room) break;
    w += more;
  }
  if (w <= 0) return GRectZero;

  GRect row = GRect(top.x - w / 2, top.y, w, SIZE);
  int x = row.origin.x;
  for (int i = 0; i < end; i++) {
    if (!counts[i]) continue;
    int wide = icon_width(counts[i], font);
    fill(ctx, GColorBlack);
    graphics_fill_rect(ctx, GRect(x - CLEAR, top.y - CLEAR, wide + 2 * CLEAR, SIZE + 2 * CLEAR), 4, GCornersAll);
    graphics_context_set_stroke_color(ctx, color);
    graphics_context_set_stroke_width(ctx, 2);
    kIcons[i](ctx, GPoint(x, top.y));
    char c[4];
    count_text(counts[i], c, sizeof(c));
    if (c[0]) {
      graphics_context_set_text_color(ctx, color);
      graphics_draw_text(ctx, c, font, GRect(x + SIZE + COUNT_GAP, top.y - 3, 20, 18), GTextOverflowModeFill,
                         GTextAlignmentLeft, NULL);
    }
    x += wide + GAP;
  }
  return row;
}

void icons_sun(GContext *ctx, GPoint o, bool rise, GColor color) {
  graphics_context_set_fill_color(ctx, color);
  graphics_fill_circle(ctx, GPoint(o.x + 6, o.y + 9), 4);
  graphics_context_set_fill_color(ctx, GColorBlack);
  graphics_fill_rect(ctx, GRect(o.x, o.y + 10, 13, 5), 0, GCornerNone);
  graphics_context_set_stroke_color(ctx, color);
  graphics_context_set_stroke_width(ctx, 1);
  graphics_draw_line(ctx, GPoint(o.x, o.y + 10), GPoint(o.x + 12, o.y + 10));
  int tip = rise ? o.y : o.y + 3, base = rise ? o.y + 3 : o.y;
  graphics_draw_line(ctx, GPoint(o.x + 3, base), GPoint(o.x + 6, tip));
  graphics_draw_line(ctx, GPoint(o.x + 6, tip), GPoint(o.x + 9, base));
}
