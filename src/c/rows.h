#pragma once
#include <pebble.h>

// The two lines of text the settings pick (options.h Row): the top row, above the hub, and the bottom row,
// below it while no event is there.

// Draws them; `bottom` is NULL while something else has its place. More Info puts the temperature and the next
// sunrise or sunset in the top row (or the date, if they're there at rest), less what the bottom row shows.
void rows_draw(GContext *ctx, time_t now, bool more, GRect top, const GRect *bottom, GColor color);
