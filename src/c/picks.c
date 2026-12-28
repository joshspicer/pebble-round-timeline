#include "picks.h"
#include "clock.h"
#include "text.h"
#include <stdlib.h>
#include <string.h>

#define MOMENT '\1' // before a pick that's a time, and what it's of may follow
#define FORMAT '\2' // and before one that's a clock's format

enum { UNTIL, CARDS_UNTIL, CARDS, DATED, OWN, TEXTS }; // the fields, a tab between them

static bool field(const char *s, int f, char *out, size_t size) {
  for (; f > 0 && s; f--) if ((s = strchr(s, '\t'))) s++;
  size_t n = s ? strcspn(s, "\t") : 0;
  if (n > size - 1) n = size - 1;
  if (n) memcpy(out, s, n);
  out[n] = '\0';
  return n;
}

static bool standing(const char *picks, int until, time_t now) {
  char end[12];
  return field(picks, until, end, sizeof(end)) && strtol(end, NULL, 10) > now;
}

bool picks_text(const char *picks, int spot, time_t now, Pick *out) {
  char s[80], clock[8], day[8] = "", *title;
  *out = (Pick){ .at = 0 };
  if (!standing(picks, UNTIL, now) || !field(picks, TEXTS + spot, s, sizeof(s))) return false;
  if (s[0] == FORMAT) {
    out->clock = true;
    clock_say(s + 1, now, out->text, sizeof(out->text));
  } else if (s[0] == MOMENT) {
    out->at = strtol(s + 1, &title, 10);
    struct tm today = *localtime(&now), at = *localtime(&out->at);
    if (at.tm_yday != today.tm_yday || at.tm_year != today.tm_year) strftime(day, sizeof(day), "%a ", &at);
    for (char *c = day; *c; c++) if (*c >= 'a' && *c <= 'z') *c -= 32;
    text_clock(out->at, clock, sizeof(clock));
    snprintf(out->text, sizeof(out->text), "%s%s%s", day, clock, title);
    if (*title) out->title = strlen(day) + strlen(clock) + 1;
  } else {
    strcpy(out->text, s);
  }
  return out->text[0];
}

void picks_fit(char *text, GFont f, int room) {
  while (text_w(text, f) > room) {
    char *last = NULL, *next = text;
    while ((next = strstr(next + 1, " \xc2\xb7 "))) last = next;
    if (!last) break;
    *last = '\0';
  }
  text_ellipsize(text, f, room);
}

bool picks_cards(const char *picks, time_t now, char *out, size_t size) {
  return standing(picks, CARDS_UNTIL, now) && field(picks, CARDS, out, size);
}

bool picks_dated(const char *picks, time_t now, char *out, size_t size, bool *both) {
  char format[80];
  if (!field(picks, DATED, format, sizeof(format))) return false;
  *both = strstr(format, "%d") && strstr(format, "%H");
  clock_say(format, now, out, size);
  return out[0];
}

void picks_own(const char *picks, char *out, size_t size) { field(picks, OWN, out, size); }
