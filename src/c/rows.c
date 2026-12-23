#include "rows.h"
#include "data.h"
#include "options.h"
#include "text.h"
#include "trip.h"
#include <string.h>

// What a row is made of, in the order it reads.
enum { DATE = 1, UTC = 2, TEMP = 4, SUN = 8, AIRPORT = 16, BATTERY = 32, PARTS_END = 64 };
#define WEATHER (TEMP | SUN)
#define SHORTER 2 // how many times a row that doesn't fit is written shorter

static const uint8_t kParts[] = {
  [ROW_DAY] = DATE, [ROW_DATE] = DATE, [ROW_MONTH] = DATE, [ROW_DAY_UTC] = DATE | UTC, [ROW_UTC] = UTC,
  [ROW_WEATHER] = WEATHER, [ROW_TEMP] = TEMP, [ROW_SUN] = SUN, [ROW_AIRPORT] = AIRPORT, [ROW_BATTERY] = BATTERY,
  [ROW_NONE] = 0,
};

// "18:10Z", always 24-hour; with its own day when that isn't the watch's: "TUE 02:10Z", shorter "02:10Z+1".
static void utc(time_t now, bool shorter, char *out, size_t size) {
  int today = localtime(&now)->tm_wday;
  struct tm t = *gmtime(&now);
  bool same = t.tm_wday == today;
  strftime(out, size, same || shorter ? "%H:%MZ" : "%a %H:%MZ", &t);
  text_upcase(out);
  if (!same && shorter) strcat(out, (t.tm_wday - today + 7) % 7 == 1 ? "+1" : "-1");
}

// "SUNSET 16:19", shorter "SET 16:19"; "" when it isn't known.
static void next_sun(time_t now, bool shorter, char *out, size_t size) {
  time_t rise, set;
  data_next_sun(now, &rise, &set);
  time_t next = rise && (!set || rise < set) ? rise : set;
  if (!next) return;
  char clock[8];
  text_clock(next, clock, sizeof(clock));
  snprintf(out, size, "%s%s %s", shorter ? "" : "SUN", next == rise ? "RISE" : "SET", clock);
}

static void part(int which, Row row, time_t now, int shorter, char *out, size_t size) {
  out[0] = '\0';
  switch (which) {
    case DATE:
      strftime(out, size, row == ROW_DATE ? "%d %b" : row == ROW_MONTH ? "%b %d" : "%a %d", localtime(&now));
      text_upcase(out);
      break;
    case UTC: utc(now, shorter, out, size); break;
    case TEMP: data_pill(SLOT_TEMP, now, out, size); break;
    case SUN: next_sun(now, shorter, out, size); break;
    case AIRPORT: data_pill(SLOT_AIRPORT, now, out, size); break;
    case BATTERY: snprintf(out, size, "BATTERY %d%%", battery_state_service_peek().charge_percent); break;
  }
}

// A row's parts that are known, "43° · SUNSET 16:19", shorter as `room` needs; false for none.
static bool compose(int parts, Row row, time_t now, int room, char *out, size_t size) {
  for (int shorter = 0; shorter <= SHORTER; shorter++) {
    out[0] = '\0';
    for (int p = 1; p < PARTS_END; p <<= 1) {
      char s[20];
      if (!(parts & p)) continue;
      part(p, row, now, shorter, s, sizeof(s));
      if (out[0] && s[0]) strcat(out, shorter < SHORTER ? " \xc2\xb7 " : " ");
      strcat(out, s);
    }
    if (text_w(out, text_small()) <= room) break;
  }
  return out[0];
}

static void draw(GContext *ctx, int parts, Row row, time_t now, GRect box, GColor color) {
  char line[64];
  if (!compose(parts, row, now, box.size.w, line, sizeof(line))) return;
  graphics_context_set_text_color(ctx, color);
  text_in(ctx, line, text_small(), box);
  if (parts & AIRPORT) trip_category(ctx, line, strrchr(line, ' ') + 1, box); // "KPAE MVFR"
}

void rows_draw(GContext *ctx, time_t now, bool more, GRect top, const GRect *bottom, GColor color) {
  Row above = opt(OPT_TOP), below = bottom ? opt(OPT_BOTTOM) : ROW_NONE;
  int parts = kParts[above];
  if (more) {
    char known[64];
    int instead = (parts == WEATHER ? DATE : WEATHER) & ~kParts[below];
    if (compose(instead, above, now, top.size.w, known, sizeof(known))) parts = instead;
  }
  draw(ctx, parts, above, now, top, color);
  if (bottom) draw(ctx, kParts[below], below, now, *bottom, color);
}
