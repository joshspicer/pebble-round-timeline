#pragma once
#include <pebble.h>

// The hour marks inside the ring, and the hands, or the time in digits centred in `box` (dial.c).
void dial_marks(GContext *ctx, GRect bounds, bool more);
void dial_hands(GContext *ctx, GRect bounds, const struct tm *t, bool seconds);
void dial_digits(GContext *ctx, GRect box, time_t now);
