#pragma once
#include <pebble.h>

// The timeline ring: the next 12 hours on the dial's edge, read with the hour hand (ring.c).
// Where on the dial `t` falls: 0 at 12 o'clock, one turn in 12 hours of local time (TRIG_MAX_ANGLE).
int32_t ring_angle(time_t t);
// Px between dial angles a and b around a circle of radius r, the short way.
int ring_apart(int32_t a, int32_t b, int r);
// The ring's inner edge, px from the centre, as ring_draw last drew it: the dial stays inside it.
int ring_inner(void);
// How far ahead the ring shows: 12 hours, or the look-ahead's 6.
time_t ring_ahead(void);
// The theme's accent (the now marker, an event that's close).
GColor ring_accent(void);
// The ring as the settings say (options.h); `lit` is full brightness.
void ring_draw(GContext *ctx, GRect bounds, time_t now, bool lit);
