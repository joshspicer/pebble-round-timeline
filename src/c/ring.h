#pragma once
#include <pebble.h>

// The timeline ring: the next 12 hours on the dial's edge, read with the hour hand (ring.c).
// Where on the dial `t` falls: 0 at 12 o'clock, one turn in 12 hours of local time (TRIG_MAX_ANGLE).
int32_t ring_angle(time_t t);
// The ring's inner edge, px from the centre: the dial's marks and the hands stay inside it.
int ring_inner(void);
// The ring as the settings say (options.h: style, colours, lanes); `lit` is full brightness.
void ring_draw(GContext *ctx, GRect bounds, time_t now, bool lit);
