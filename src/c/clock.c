#include "clock.h"
#include <stdlib.h>
#include <string.h>

static const char kDays[2][7][4] = { { "Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat" }, { "Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab" } };
static const char kMonths[2][12][4] = { { "Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec" },
                                        { "Gen", "Feb", "Mar", "Apr", "Mag", "Giu", "Lug", "Ago", "Set", "Ott", "Nov", "Dic" } };

// How many days from b to a, which are at most one apart.
static int days(const struct tm *a, const struct tm *b) {
  if (a->tm_year != b->tm_year) return a->tm_year > b->tm_year ? 1 : -1;
  return a->tm_yday - b->tm_yday;
}

static void code(char c, bool italian, const struct tm *t, const struct tm *home, char *out, size_t size) {
  char as[] = { '%', c, '\0' };
  int apart = days(t, home);
  out[0] = '\0';
  if (c == 'a') snprintf(out, size, "%s", kDays[italian][t->tm_wday]);
  else if (c == 'b') snprintf(out, size, "%s", kMonths[italian][t->tm_mon]);
  else if (c == '+') snprintf(out, size, apart > 0 ? "+%d" : apart ? "%d" : "", apart);
  else if (strchr("dmyYHM", c)) strftime(out, size, as, t);
}

// Reads a piece's zone and returns its text, or NULL for one it can't.
static const char *zone(const char *s, time_t now, const struct tm *home, struct tm *out) {
  char *end;
  if (*s == 'L') {
    *out = *home;
    return s[1] == ':' ? s + 2 : NULL;
  }
  long minutes = strtol(s, &end, 10);
  if (*end == '>') {
    bool changed = now >= strtol(end + 1, &end, 10);
    if (*end != '>') return NULL;
    long after = strtol(end + 1, &end, 10);
    if (changed) minutes = after;
  }
  time_t there = now + minutes * 60;
  *out = *gmtime(&there);
  return end != s && *end == ':' ? end + 1 : NULL;
}

void clock_say(const char *format, time_t now, char *out, size_t size) {
  struct tm home = *localtime(&now), t;
  const char *s = strchr(format, ';');
  bool capitals = false, italian = false;
  size_t n = 0;
  out[0] = '\0';
  if (!s) return;
  for (const char *f = format; f < s; f++) capitals |= *f == 'U', italian |= *f == 'I';
  while (*s++ && (s = zone(s, now, &home, &t))) { // past the ';' or a '|'
    while (*s && *s != '|' && n + 1 < size) {
      if (*s == '%' && s[1]) {
        code(s[1], italian, &t, &home, out + n, size - n);
        n += strlen(out + n);
        s += 2;
      } else {
        out[n++] = *s++;
        out[n] = '\0';
      }
    }
    if (*s != '|') break;
  }
  for (char *c = out; capitals && *c; c++) if (*c >= 'a' && *c <= 'z') *c -= 32;
}
