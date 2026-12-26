#pragma once
#include <pebble.h>

// The status icons, most important first: when more show than fit, the last ones give way. This file and icons.c
// are the same in Pilot Briefing GMT and Round Timeline (README.md), so they know nothing of either face.
typedef enum {
  ICON_NO_PHONE,       // the Pebble app is disconnected
  ICON_WATCH_LOW,      // the watch's battery is low and not charging
  ICON_PHONE_LOW,      // the phone's battery is low
  ICON_QUIET,          // Quiet Time is on, by hand or on schedule
  ICON_NOTIFICATIONS,  // notifications waiting on the phone
  ICON_ALARM,          // a watch alarm goes off within a day
  ICON_CHARGING,       // the watch is on its charger
  ICON_OFFLINE,        // the phone has no Wi-Fi or mobile data
  ICON_MUSIC,          // music is playing on the phone
  ICON_COUNT
} IconId;

#define ICONS_H 16

// Sets the ones the watch knows itself in `counts`: for each icon 0 to hide it, or how many (from 2, it says so).
void icons_watch(time_t now, int counts[ICON_COUNT]);
// The icons in a row, its top edge's middle at `top`, at most `room` px wide, on black so they stand clear of what's
// behind them. Returns the row's box, empty for none.
GRect icons_draw(GContext *ctx, GPoint top, int room, GColor color, const int counts[ICON_COUNT]);
// Sunrise or sunset, 13 × 11 from `o`: a half sun on the horizon under a chevron pointing up or down.
void icons_sun(GContext *ctx, GPoint o, bool rise, GColor color);
