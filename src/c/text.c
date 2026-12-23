#include "text.h"
#include <stdlib.h>
#include <string.h>

static GFont s_small, s_title;

void text_init(void) {
  s_small = fonts_get_system_font(FONT_KEY_GOTHIC_18_BOLD);
  s_title = fonts_get_system_font(FONT_KEY_GOTHIC_24_BOLD);
}

GFont text_small(void) { return s_small; }
GFont text_title(void) { return s_title; }

int text_w(const char *s, GFont f) {
  return graphics_text_layout_get_content_size(s, f, GRect(0, 0, 400, 40), GTextOverflowModeFill,
                                               GTextAlignmentLeft).w;
}

// The box that centres a line of f vertically in r. Gothic glyphs sit low in their line box, so it's
// lifted: 4 px for Gothic 18 (line 18), which centres capitals in a pill (7 px above, 8 below, measured
// from emulator screenshots), and 6 for Gothic 24 (line 24).
static GRect line_box(GRect r, GFont f) {
  int line_h = f == s_title ? 24 : 18, lift = f == s_title ? 6 : 4;
  return GRect(r.origin.x, r.origin.y + (r.size.h - line_h) / 2 - lift, r.size.w, line_h + 4);
}

void text_in(GContext *ctx, const char *s, GFont f, GRect r) {
  graphics_draw_text(ctx, s, f, line_box(r, f), GTextOverflowModeFill, GTextAlignmentCenter, NULL);
}

void text_ellipsize(char *s, GFont f, int room) {
  if (text_w(s, f) <= room) return;
  size_t len = strlen(s);
  while (len > 0) {
    // Back off a word if one ends within the last third, else a character (not mid UTF-8 sequence).
    char *space = strrchr(s, ' ');
    if (space && space > s && (size_t)(space - s) * 3 > len * 2) len = space - s;
    else do len--; while (len > 0 && (s[len] & 0xC0) == 0x80);
    s[len] = '\0';
    char with[96];
    snprintf(with, sizeof(with), "%s\xe2\x80\xa6", s); // "…"
    if (text_w(with, f) <= room) { strcpy(s, with); return; }
  }
}

void text_upcase(char *s) { for (; *s; s++) if (*s >= 'a' && *s <= 'z') *s -= 32; }

void text_clock(time_t t, char *out, size_t size) {
  strftime(out, size, clock_is_24h_style() ? "%H:%M" : "%l:%M", localtime(&t));
  if (out[0] == ' ') memmove(out, out + 1, strlen(out));
}

// "42m", "5h", "5h 20m".
static void span(int minutes, char *out, size_t size) {
  if (minutes < 60) snprintf(out, size, "%dm", minutes);
  else if (minutes % 60 == 0) snprintf(out, size, "%dh", minutes / 60);
  else snprintf(out, size, "%dh %dm", minutes / 60, minutes % 60);
}

// Minutes rounded up, so "1m" until it's time.
void text_countdown(int seconds, char *out, size_t size) {
  int minutes = (seconds + 59) / 60;
  span(minutes < 1 ? 1 : minutes, out, size);
}
