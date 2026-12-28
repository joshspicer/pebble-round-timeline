#pragma once
#include <pebble.h>

// What a format from the Date and Zulu plugin says at `now` (plugins/zulu in github.com/joshspicer/pebble-faces):
// "U;L:%a %d \u00b7 |0:%H:%MZ" is U for capitals and I for Italian, a semicolon, then pieces, each its zone (L is the wearer's, else minutes
// from UTC), a colon and its text. Here: "MON 28 · 14:05Z".
void clock_say(const char *format, time_t now, char *out, size_t size);
