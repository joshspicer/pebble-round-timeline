#pragma once
#include <pebble.h>

// What the face shows that isn't in data.c: the watch's own state.
typedef struct {
  time_t now;
  bool more;      // More Info is on (two wrist flicks)
  bool seconds;   // the second hand shows
} FaceState;

void face_init(void);
void face_draw(GContext *ctx, GRect bounds, const FaceState *st);
