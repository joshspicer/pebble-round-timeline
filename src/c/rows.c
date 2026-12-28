#include "rows.h"
#include "data.h"
#include "options.h"
#include "picks.h"
#include "text.h"
#include "trip.h"
#include <string.h>

// What a row is made of, in the order it reads.
enum { DATE = 1, UTC = 2, TEMP = 4, SUN = 8, AIRPORT = 16, BATTERY = 32, PICK = 64, CARDS = 128, DATED = 256, PARTS_END = 512 };
#define DATE_UTC (DATE | UTC)
#define WEATHER (TEMP | SUN)
#define SHORTER 2 // how many times a row that doesn't fit is written shorter

enum { ABOVE, BELOW }; // which row

static const uint16_t kParts[] = {
  [ROW_DAY] = DATE, [ROW_DATE] = DATE, [ROW_MONTH] = DATE, [ROW_DAY_UTC] = DATE | UTC, [ROW_UTC] = UTC,
  [ROW_WEATHER] = WEATHER, [ROW_TEMP] = TEMP, [ROW_SUN] = SUN, [ROW_AIRPORT] = AIRPORT, [ROW_BATTERY] = BATTERY,
  [ROW_NONE] = 0, [ROW_PICKS] = PICK,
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

// "12 CARDS DUE", shorter "12 DUE".
static void cards(time_t now, bool shorter, char *out, size_t size) {
  char due[8];
  if (!picks_cards(data_text(SLOT_PICKS), now, due, sizeof(due))) return;
  snprintf(out, size, "%s %sDUE", due, shorter ? "" : strcmp(due, "1") ? "CARDS " : "CARD ");
}

// A row as it is for now: what it's made of, `row` as the settings call that, and which it is.
typedef struct { int parts; Row row; int which; } Line;

static void part(int which, const Line *line, time_t now, int shorter, char *out, size_t size) {
  Row row = line->row;
  Pick pick;
  bool both;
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
    case PICK:
      if (picks_text(data_text(SLOT_PICKS), line->which, now, &pick)) snprintf(out, size, "%s", pick.text);
      break;
    case CARDS: cards(now, shorter, out, size); break;
    case DATED: picks_dated(data_text(SLOT_PICKS), now, out, size, &both); break;
  }
}

// A row's parts that are known, "43° · SUNSET 16:19", shorter as `room` needs; false for none.
static bool compose(Line line, time_t now, int room, char *out, size_t size) {
  for (int shorter = 0; shorter <= SHORTER; shorter++) {
    out[0] = '\0';
    for (int p = 1; p < PARTS_END; p <<= 1) {
      char s[80];
      if (!(line.parts & p)) continue;
      part(p, &line, now, shorter, s, sizeof(s));
      if (out[0] && s[0]) strcat(out, shorter < SHORTER ? " \xc2\xb7 " : " ");
      strcat(out, s);
    }
    if (text_w(out, text_small()) <= room) break;
  }
  if (line.parts & (PICK | DATED)) picks_fit(out, text_small(), room);
  return out[0];
}

static void draw(GContext *ctx, Line line, time_t now, GRect box, GColor color) {
  char text[96];
  if (!compose(line, now, box.size.w, text, sizeof(text))) return;
  text_in(ctx, text, text_small(), box, color);
  if (line.parts & AIRPORT) trip_category(ctx, text, strrchr(text, ' ') + 1, box); // "KPAE MVFR"
}

// A row that shows what the settings say, beside one with `taken`. One that chooses for itself has the flashcards if any are due, else what the
// settings say for that (the face's word in PICKS, a Row for each row) less what's taken; the next event has its own place.
static Line settle(int which, time_t now, int room, int taken) {
  Line line = { .row = opt(which == ABOVE ? OPT_TOP : OPT_BOTTOM), .which = which };
  const char *picks = data_text(SLOT_PICKS);
  char s[80];
  Pick pick;
  bool both;
  line.parts = kParts[line.row];
  if (line.row != ROW_AUTO) return line;
  line.parts = CARDS;
  if (!(taken & CARDS) && picks_cards(picks, now, s, sizeof(s))) return line;
  picks_own(picks, s, sizeof(s));
  int row = strlen(s) > (size_t)which ? s[which] - '0' : ROW_DAY_UTC;
  if (row < 0 || row >= ROW_AUTO) row = ROW_DAY_UTC;
  if (row == ROW_PICKS && (!picks_text(picks, which, now, &pick) || (pick.clock && taken & DATE_UTC))) row = ROW_DAY_UTC;
  line.row = row;
  line.parts = kParts[row] & ~taken;
  if (line.parts == DATE_UTC && picks_dated(picks, now, s, sizeof(s), &both) && (!both || text_w(s, text_small()) <= room)) line.parts = DATED;
  return line;
}

// What a row has that one beside it needn't: a clock's format says the date and UTC its own way.
static int takes(const Line *line, time_t now) {
  Pick pick;
  bool clock = line->parts & DATED || (line->parts & PICK && picks_text(data_text(SLOT_PICKS), line->which, now, &pick) && pick.clock);
  return line->parts | (clock ? DATE_UTC : 0);
}

void rows_draw(GContext *ctx, time_t now, bool more, GRect top, const GRect *bottom, GColor color) {
  Line above, below = { .which = BELOW };
  if (bottom && opt(OPT_BOTTOM) != ROW_AUTO) below = settle(BELOW, now, bottom->size.w, 0);
  above = settle(ABOVE, now, top.size.w, takes(&below, now));
  if (bottom && opt(OPT_BOTTOM) == ROW_AUTO) below = settle(BELOW, now, bottom->size.w, takes(&above, now));
  if (more) {
    char known[96];
    Line instead = above;
    instead.parts = (above.parts == WEATHER ? DATE : WEATHER) & ~takes(&below, now);
    if (compose(instead, now, top.size.w, known, sizeof(known))) above = instead;
  }
  draw(ctx, above, now, top, color);
  if (bottom) draw(ctx, below, now, *bottom, color);
}
