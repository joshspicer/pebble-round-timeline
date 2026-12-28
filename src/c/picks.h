#pragma once
#include <pebble.h>

// Reads PICKS (pkjs/picks.js encode): the wearer's complications for the spots set to show them, and what the spots that choose for themselves
// may show besides. This file, picks.c, clock.h and clock.c are the same in Pilot Briefing GMT and Round Timeline (README.md).

// The spot's pick, counting from 0, as text; a time is "14:00", with its day if that isn't today, and what it's of after it.
// `at` is that time, or 0, and `title` where in the text what it's of begins, or 0; `clock` is whether it's the date or the time somewhere. False for none.
typedef struct { char text[80]; time_t at; int title; bool clock; } Pick;
bool picks_text(const char *picks, int spot, time_t now, Pick *out);
// Drops " \u00b7 part"s from a text's end while it's wider than `room` in f, then cuts what's left ("\u2026").
void picks_fit(char *text, GFont f, int room);
// How many flashcards are due: "12"; false for none.
bool picks_cards(const char *picks, time_t now, char *out, size_t size);
// The date and UTC as the wearer has them in a plugin; false if they don't. `both`: it has a date and a time, so the face's own can stand in where it doesn't fit.
bool picks_dated(const char *picks, time_t now, char *out, size_t size, bool *both);
// The face's own word on how those choose; "" for none.
void picks_own(const char *picks, char *out, size_t size);
