#pragma once
#include <pebble.h>

// What the face shows that isn't in data.c or the settings (options.h): the time and the gesture's state.
typedef struct {
  time_t now;
  bool more;        // More Info is on (a gesture)
  int open;         // px from the top that the system leaves uncovered (layer_get_unobstructed_bounds)
} FaceState;

void face_init(void);
void face_draw(GContext *ctx, GRect bounds, const FaceState *st);
