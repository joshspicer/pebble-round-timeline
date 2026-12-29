#pragma once
#include <pebble.h>

// The face's settings: OPTIONS from the phone, one field per watch setting of the settings page, in the
// order of pkjs/config.js SECTIONS, but for those that are `last` (tests/schedule.test.js checks the fields and each choice's values against
// it). A choice's value is its index in the page's list.
typedef enum {
  OPT_TIME, OPT_HANDS, OPT_BOLD, OPT_SECONDS, OPT_RING, OPT_TRACKS, OPT_GUIDES, OPT_MARKS, OPT_THEME,
  OPT_TOP, OPT_BOTTOM, OPT_EVENT, OPT_BRIGHT, OPT_ICONS, OPT_GESTURE, OPT_MORE_FOR, OPT_ALERT, OPT_CHIME, OPT_DISCONNECT, OPT_UPDATE,
  OPT_NEAR, OPT_COUNT // new ones go at the end (options_load)
} OptField;

typedef enum { RING_FULL, RING_AHEAD } Ring;
typedef enum { TRACKS_ONE, TRACKS_TWO, TRACKS_THREE, TRACKS_FOUR } Tracks; // how many, less one
typedef enum { THEME_AMBER, THEME_GREEN, THEME_ROSE } Theme;
typedef enum { HANDS_WHITE, HANDS_AMBER, HANDS_ICE } Hands;
typedef enum { TIME_ANALOG, TIME_DIGITAL } TimeStyle;
typedef enum { MARKS_ALL, MARKS_QUARTERS, MARKS_NONE } Marks;
typedef enum { SECONDS_ALWAYS, SECONDS_MORE, SECONDS_OFF } Seconds;
typedef enum {
  ROW_DAY, ROW_DATE, ROW_MONTH, ROW_DAY_UTC, ROW_UTC, ROW_WEATHER, ROW_TEMP, ROW_SUN, ROW_AIRPORT, ROW_BATTERY, ROW_NONE,
  ROW_PICKS, ROW_AUTO // the wearer's complications, and one that chooses for itself (rows.c)
} Row; // the top and the bottom row
typedef enum { EVENT_BOTH, EVENT_TIME, EVENT_COUNTDOWN, EVENT_OFF } EventLine;
typedef enum { NEAR_1_H, NEAR_3_H, NEAR_6_H, NEAR_12_H } EventNear;
typedef enum { ICONS_PROBLEMS, ICONS_ALL, ICONS_OFF } StatusIcons;
typedef enum { GESTURE_TWO_FLICKS, GESTURE_THREE_FLICKS, GESTURE_OFF } Gesture;
typedef enum { MORE_FOR_1_MIN, MORE_FOR_30_S, MORE_FOR_2_MIN, MORE_FOR_5_MIN } MoreFor;
typedef enum { ALERT_OFF, ALERT_AT_START, ALERT_5_MIN, ALERT_15_MIN } Alert;
typedef enum { UPDATE_30_MIN, UPDATE_15_MIN, UPDATE_1_H, UPDATE_2_H } Update;

// Every setting at its default, as OPTIONS has them: a character each, '0' plus its value (the test checks this too).
#define OPT_DEFAULT "0000011000:0000000003"

// Loads the saved settings (or the defaults).
void options_load(void);
// Saves new ones; true if they changed.
bool options_set(const char *options);
// A field's value.
int opt(OptField f);
// The seconds a few settings stand for.
int opt_more_seconds(void);
int opt_alert_lead(void);   // -1 for no alert
int opt_update_seconds(void);
int opt_near_seconds(void);   // how long before it the next event shows
