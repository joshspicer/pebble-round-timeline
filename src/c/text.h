#pragma once
#include <pebble.h>

// Text: fonts, measuring, and the strings the watch writes itself (clock times and countdowns).
void text_init(void);
GFont text_small(void);   // the date, and the event's "when" line
GFont text_title(void);   // the event's title

// Width as the watch will draw it (graphics_text_layout_get_content_size): everything fits by measuring.
int text_w(const char *s, GFont f);
// Where text is on the face, so the ring's icons can keep clear of it: text_start as a draw begins, text_at for
// each piece (text_in does), and whether a box is clear of them all.
void text_start(void);
void text_at(GRect r);
bool text_clear(GRect r);
// Text centred in r (text_small or text_title), outlined in black so it stays readable in front of the hands.
void text_in(GContext *ctx, const char *s, GFont f, GRect r, GColor color);
// The same without the outline: a part of a line drawn over it again, in another colour.
void text_over(GContext *ctx, const char *s, GFont f, GRect r, GColor color);
// Cuts s to fit `room` in f, at a word boundary if it can, ending in "…".
void text_ellipsize(char *s, GFont f, int room);

// Capitals, for the day and month names strftime writes.
void text_upcase(char *s);
// "14:30" or "2:30", as the watch's 12/24-hour setting says.
void text_clock(time_t t, char *out, size_t size);
// Time left, exactly: "5h 20m", "5h", "42m", "1m".
void text_countdown(int seconds, char *out, size_t size);
