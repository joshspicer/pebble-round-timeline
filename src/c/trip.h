#pragma once
#include <pebble.h>
#include "data.h"

// A flight category's colour (aviationweather.gov's; VFR green).
GColor trip_color(const char *category);

// A line of text_small centred in r has `category`, which is part of it, drawn again in its colour.
void trip_category(GContext *ctx, const char *line, const char *category, GRect r);

// An event's title centred in r, each airport it names in its forecast's colour.
void trip_title(GContext *ctx, const Event *e, GRect r, GColor color);

// The event's airports and their forecasts in words, in `rows` (two boxes): "KPAE MVFR, maybe IFR". A single
// airport takes the second row. Returns how many it drew (0: the event isn't a trip).
int trip_forecast(GContext *ctx, const Event *e, const GRect rows[2], GColor color);
