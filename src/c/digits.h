#pragma once
#include <pebble.h>

// The time in big digits, for the settings' Digital (digits.c).
typedef struct { const char *key; int8_t top, height; } DigitFont;

// The largest font that fits any time in `room`, else the smallest, so the size never changes with the time.
const DigitFont *digits_fit(GSize room);
int digits_w(const char *text, const DigitFont *font);
// `text` with its digits' top left corner at p.
void digits_draw(GContext *ctx, const char *text, const DigitFont *font, GPoint p, GColor color);
