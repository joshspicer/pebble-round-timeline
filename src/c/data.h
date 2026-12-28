#pragma once
// What the phone last sent (README.md "Phone → watch"), kept in persistent storage so the face is right
// straight after a restart, and the time-based lookups the face does on it.
#include <pebble.h>

// One slot per message key (data.c slot_key): the tracks are TRACK0..TRACK3, outside in.
#define TRACKS 4
typedef enum { SLOT_EVENTS, SLOT_TRIPS, SLOT_SUN, SLOT_TEMP, SLOT_PINS, SLOT_AIRPORT, SLOT_PICKS, SLOT_TRACK0, SLOT_COUNT = SLOT_TRACK0 + TRACKS } Slot;

// PERSIST_STRING_MAX_LENGTH is 256 (pebble.h), so every value fits one persist key; the phone keeps
// each message value under that (pkjs/schedule.js `encode`).
#define SLOT_LEN 256

typedef struct { time_t start; char title[40]; } Event;

void data_load(void);
// Stores whatever slots the message carries. Returns true if any did.
bool data_receive(DictionaryIterator *iter);

// A schedule's text at `now`: the last "unix\ttext" line whose time has come ("" = nothing to show).
void data_pill(Slot slot, time_t now, char *out, size_t size);

// A slot's value as sent: SLOT_PICKS (picks.h).
const char *data_text(Slot slot);

// The next calendar event within EVENT_AHEAD, or (skip 1) the one after if it's within it too.
#define EVENT_AHEAD (12 * 3600)
bool data_event(time_t now, int skip, Event *out);

// An airport of the event starting at `start` (TRIPS, pkjs/trips.js), `i` counting from 0: its code as the
// title has it, and its forecast flight category ("" for none) and the worse one that's possible ("" for none).
typedef struct { char code[5], category[5], possible[5]; } Leg;
bool data_leg(time_t start, int i, Leg *out);

// A schedule's lines as spans, each lasting until the next line, clipped to from..to; lines with no text
// (gaps) are left out. Returns how many went into `out`.
typedef struct { time_t from, to; char text[12]; } Span;
int data_spans(Slot slot, time_t from, time_t to, Span *out, int max);
// A schedule's lines as points (`from` is the line's time, `to` unused) after `from`, up to `to`.
int data_points(Slot slot, time_t from, time_t to, Span *out, int max);

// The next sunrise and sunset after `now` (SUN lines titled "Sunrise" / "Sunset"); 0 when not known.
void data_next_sun(time_t now, time_t *rise, time_t *set);
