#include "trip.h"
#include "text.h"
#include <string.h>

// Trips: events that name airports, with the forecast the phone found for each (TRIPS, pkjs/trips.js). The
// title has each code in its flight category's colour, underlined in the worse one's where that's possible
// (a TAF's TEMPO or PROB), as a METAR + TAF track has its stripe. More Info says the same in words.
#define UNDERLINE 2 // px thick
#define MAX_LEGS 2

GColor trip_color(const char *category) {
  if (strcmp(category, "LIFR") == 0) return GColorMagenta;
  if (strcmp(category, "IFR") == 0) return GColorRed;
  if (strcmp(category, "MVFR") == 0) return GColorVividCerulean;
  return GColorGreen;
}

static bool in_word(char c) { return (c >= '0' && c <= '9') || (c >= 'A' && c <= 'Z') || (c >= 'a' && c <= 'z'); }

// Where `word` stands on its own in s, from `from`; NULL if it doesn't.
static const char *find(const char *s, const char *from, const char *word) {
  size_t len = strlen(word);
  for (const char *p = from; len && (p = strstr(p, word)); p++) {
    if ((p == s || !in_word(p[-1])) && !in_word(p[len])) return p;
  }
  return NULL;
}

// Draws `word`, which starts at `at` in s, again in its own colour over s centred in r. Returns its box.
static GRect recolor(GContext *ctx, const char *s, const char *at, const char *word, GFont f, GRect r, GColor color) {
  char upto[64];
  size_t n = at - s + strlen(word);
  if (n >= sizeof(upto)) return GRectZero;
  memcpy(upto, s, n);
  upto[n] = '\0';
  int w = text_w(word, f), x = r.origin.x + (r.size.w - text_w(s, f)) / 2 + text_w(upto, f) - w;
  GRect box = GRect(x, r.origin.y, w, r.size.h);
  graphics_context_set_text_color(ctx, color);
  text_in(ctx, word, f, box);
  return box;
}

void trip_category(GContext *ctx, const char *line, const char *category, GRect r) {
  recolor(ctx, line, category, category, text_small(), r, trip_color(category));
}

void trip_title(GContext *ctx, const Event *e, GRect r, GColor color) {
  char title[sizeof(e->title) + 4]; // room for the "…"
  strncpy(title, e->title, sizeof(title));
  text_ellipsize(title, text_title(), r.size.w);
  graphics_context_set_text_color(ctx, color);
  text_in(ctx, title, text_title(), r);
  Leg leg;
  for (int i = 0; i < MAX_LEGS && data_leg(e->start, i, &leg); i++) {
    if (!leg.category[0]) continue;
    for (const char *p = title; (p = find(title, p, leg.code)); p++) {
      GRect box = recolor(ctx, title, p, leg.code, text_title(), r, trip_color(leg.category));
      if (!leg.possible[0]) continue;
      graphics_context_set_fill_color(ctx, trip_color(leg.possible));
      graphics_fill_rect(ctx, GRect(box.origin.x, box.origin.y + box.size.h - UNDERLINE, box.size.w, UNDERLINE), 0,
                         GCornerNone);
    }
  }
}

int trip_forecast(GContext *ctx, const Event *e, const GRect rows[2], GColor color) {
  Leg legs[MAX_LEGS];
  int n = 0;
  while (n < MAX_LEGS && data_leg(e->start, n, &legs[n])) n++;
  for (int i = 0; i < n; i++) {
    const Leg *l = &legs[i];
    GRect r = rows[n == 1 ? 1 : i];
    char line[48];
    if (!l->category[0]) snprintf(line, sizeof(line), "%s no forecast", l->code);
    else if (!l->possible[0]) snprintf(line, sizeof(line), "%s %s", l->code, l->category);
    else {
      snprintf(line, sizeof(line), "%s %s, maybe %s", l->code, l->category, l->possible);
      if (text_w(line, text_small()) > r.size.w) snprintf(line, sizeof(line), "%s %s/%s", l->code, l->category, l->possible);
    }
    graphics_context_set_text_color(ctx, color);
    text_in(ctx, line, text_small(), r);
    const char *after = line + strlen(l->code), *p = l->category[0] ? find(line, after, l->category) : NULL;
    if (p) recolor(ctx, line, p, l->category, text_small(), r, trip_color(l->category));
    p = p && l->possible[0] ? find(line, p + strlen(l->category), l->possible) : NULL;
    if (p) recolor(ctx, line, p, l->possible, text_small(), r, trip_color(l->possible));
  }
  return n;
}
