#include <pebble.h>
#include "data.h"
#include "face.h"

// Round Timeline for PebbleOS. The watch keeps time and draws the dial; the ring's day (sunrise and sunset,
// rain, your calendar) comes from the phone (pkjs/index.js) as schedules the face reads by time, so the ring
// moves on with the phone away. README.md has the message format.
//
// A watchface gets no buttons (pebble.h: "Watchfaces cannot use the buttons") and no touch (PebbleOS
// applib/touch_service.c: "Touch is reserved for watchapps"), so More Info is two wrist flicks
// (AccelerometerService, accel_tap_service_subscribe): the OS keeps the first to light the screen, and a
// second soon after brings More Info up for a minute (and asks the phone for fresh data).

#define MORE_SECONDS 60
#define ASK_EVERY (30 * 60)   // ask the phone for new data this often
#define ASK_MIN_GAP 60        // More Info asks at most once a minute
#define SECOND_FLICK_MS 1500  // the second flick comes this soon after the one that lit the screen
#define SECONDS true          // the second hand

static Window *s_window;
static Layer *s_canvas;
static time_t s_more_until, s_last_ask;
static AppTimer *s_more_timer, *s_flick_timer;

static void canvas_update(Layer *layer, GContext *ctx) {
  time_t now = time(NULL);
  FaceState st = { .now = now, .more = s_more_until > now, .seconds = SECONDS };
  face_draw(ctx, layer_get_bounds(layer), &st);
}

static void redraw(void) { layer_mark_dirty(s_canvas); }

// Asks the phone for fresh data: the JS side reads the calendar, fetches the weather and sends the ring.
static void ask_phone(void) {
  DictionaryIterator *out;
  if (app_message_outbox_begin(&out) != APP_MSG_OK) return;
  dict_write_uint8(out, MESSAGE_KEY_REFRESH, 1);
  if (app_message_outbox_send() == APP_MSG_OK) s_last_ask = time(NULL);
}

static void tick(struct tm *t, TimeUnits changed) {
  redraw();
  if (time(NULL) - s_last_ask >= ASK_EVERY) ask_phone();
}

static void more_done(void *ctx) { s_more_timer = NULL; redraw(); }

static void toggle_more(void) {
  time_t now = time(NULL);
  if (s_more_until > now) {
    s_more_until = 0; // the gesture again turns it off
  } else {
    s_more_until = now + MORE_SECONDS;
    if (s_more_timer) app_timer_cancel(s_more_timer);
    s_more_timer = app_timer_register(MORE_SECONDS * 1000 + 100, more_done, NULL);
    if (now - s_last_ask >= ASK_MIN_GAP) ask_phone();
  }
  redraw();
}

static void flick_late(void *ctx) { s_flick_timer = NULL; }

// The first flick lights the screen; a second within SECOND_FLICK_MS is the gesture.
static void flick(AccelAxisType axis, int32_t direction) {
  if (s_flick_timer) {
    app_timer_cancel(s_flick_timer);
    s_flick_timer = NULL;
    toggle_more();
  } else {
    s_flick_timer = app_timer_register(SECOND_FLICK_MS, flick_late, NULL);
  }
}

static void inbox(DictionaryIterator *iter, void *ctx) {
  if (data_receive(iter)) redraw();
}

static void connection(bool connected) {
  if (connected) ask_phone();
}

static void window_load(Window *window) {
  Layer *root = window_get_root_layer(window);
  s_canvas = layer_create(layer_get_bounds(root));
  layer_set_update_proc(s_canvas, canvas_update);
  layer_add_child(root, s_canvas);
}

static void window_unload(Window *window) { layer_destroy(s_canvas); }

static void init(void) {
  face_init();
  data_load();
  s_window = window_create();
  window_set_background_color(s_window, GColorBlack);
  window_set_window_handlers(s_window, (WindowHandlers){ .load = window_load, .unload = window_unload });
  window_stack_push(s_window, true);

  app_message_register_inbox_received(inbox);
  // Every slot's string value at its longest, plus the dictionary's per-tuple headers.
  uint32_t want = SLOT_COUNT * (SLOT_LEN + 8), max = app_message_inbox_size_maximum();
  app_message_open(want < max ? want : max, 64);
  tick_timer_service_subscribe(SECONDS ? SECOND_UNIT : MINUTE_UNIT, tick);
  accel_tap_service_subscribe(flick);
  connection_service_subscribe((ConnectionHandlers){ .pebble_app_connection_handler = connection });
  // The JS side sends everything when it starts (its "ready" event), so the face doesn't ask here.
  s_last_ask = time(NULL);
}

static void deinit(void) {
  tick_timer_service_unsubscribe();
  accel_tap_service_unsubscribe();
  connection_service_unsubscribe();
  window_destroy(s_window);
}

int main(void) {
  init();
  app_event_loop();
  deinit();
}
