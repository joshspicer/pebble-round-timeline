#pragma once
#include <pebble.h>

// The icons on the ring, at the spot where something happens (pins.c; the phone's pkjs/pins.js).
void pins_init(void);
void pins_draw(GContext *ctx, GRect bounds, time_t now, int open);
