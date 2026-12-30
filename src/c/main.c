#include <pebble.h>
#include "data.h"
#include "face.h"
#include "options.h"

// Round Timeline for PebbleOS. The watch keeps time and draws the dial; the ring's day (sunrise and sunset,
// rain, your calendar) comes from the phone (pkjs/index.js) as schedules the face reads by time, so the ring
// moves on with the phone away. README.md has the message format.
//
// A watchface gets no buttons (pebble.h: "Watchfaces cannot use the buttons") and no touch (PebbleOS
// applib/touch_service.c: "Touch is reserved for watchapps"), so More Info is two or three wrist flicks, as
// the settings pick (AccelerometerService, accel_tap_service_subscribe): the OS keeps the first to light the
// screen, and the rest soon after bring More Info up for a while (and ask the phone for fresh data).
// The buzzes (an event coming up, a trip's forecast getting worse, the hour, the phone going) never come in Quiet Time.

#define ASK_MIN_GAP 60        // flick or backlight nudges the phone at most once a minute
#define ASK_NUDGE (10 * 60)   // periodic BLE nudge so iOS wakes the Pebble app for plugin updates
#define SECOND_FLICK_MS 1500  // the second flick comes this soon after the one that lit the screen
#define THIRD_FLICK_MS 1000   // and a third this soon after the second

static Window *s_window;
static Layer *s_canvas;
static time_t s_more_until, s_last_ask, s_last_nudge;
static AppTimer *s_more_timer, *s_flick_timer;
static int s_flicks;
static TimeUnits s_unit;
static time_t s_alerted; // the start of the last event buzzed for

static void canvas_update(Layer *layer, GContext *ctx) {
  time_t now = time(NULL);
  GRect bounds = layer_get_bounds(layer), open = layer_get_unobstructed_bounds(layer);
  FaceState st = { .now = now, .more = s_more_until > now, .open = open.size.h };
  face_draw(ctx, bounds, &st);
}

static void redraw(void) { layer_mark_dirty(s_canvas); }

// Asks the phone for fresh data (`kind` 1: full refresh; 2: BLE wake nudge that lets the phone reuse cached weather/reports).
static void ask_phone(uint8_t kind) {
  DictionaryIterator *out;
  if (app_message_outbox_begin(&out) != APP_MSG_OK) return;
  dict_write_uint8(out, MESSAGE_KEY_REFRESH, kind);
  if (app_message_outbox_send() == APP_MSG_OK) {
    time_t now = time(NULL);
    s_last_nudge = now;
    if (kind == 1) s_last_ask = now;
  }
}

// Wakes the phone over Bluetooth on wrist flick, backlight, or periodic nudge, at most once a minute.
static void nudge(void) {
  if (time(NULL) - s_last_nudge >= ASK_MIN_GAP) ask_phone(2);
}

static void buzz(void (*pattern)(void)) {
  if (!quiet_time_is_active()) pattern();
}

// A buzz `lead` seconds before the next event: as the minute comes that the event, less the lead, falls in.
static void alert(time_t now) {
  int lead = opt_alert_lead();
  Event e;
  if (lead < 0 || !data_event(now + lead - 60, 0, &e) || e.start == s_alerted) return;
  if (e.start - lead > now - 60 && e.start - lead <= now) {
    s_alerted = e.start;
    buzz(vibes_double_pulse);
  }
}

// Every second while the second hand shows, otherwise once a minute (it saves power).
static void tick(struct tm *t, TimeUnits changed);
static void tick_unit(void) {
  Seconds sec = opt(OPT_SECONDS);
  bool seconds = sec == SECONDS_ALWAYS || (sec == SECONDS_MORE && s_more_until > time(NULL));
  TimeUnits unit = seconds && opt(OPT_TIME) == TIME_ANALOG ? SECOND_UNIT : MINUTE_UNIT;
  if (unit == s_unit) return;
  s_unit = unit;
  tick_timer_service_subscribe(unit, tick);
}

static void tick(struct tm *t, TimeUnits changed) {
  time_t now = time(NULL);
  redraw();
  if (changed & MINUTE_UNIT) alert(now);
  if (changed & HOUR_UNIT && opt(OPT_CHIME)) buzz(vibes_short_pulse);
  if (now - s_last_ask >= opt_update_seconds()) ask_phone(1);
  else if (now - s_last_nudge >= ASK_NUDGE) ask_phone(2);
}

static void more_done(void *ctx) { s_more_timer = NULL; tick_unit(); redraw(); }

static void show_more(void) {
  s_more_until = time(NULL) + opt_more_seconds();
  if (s_more_timer) app_timer_cancel(s_more_timer);
  s_more_timer = app_timer_register(opt_more_seconds() * 1000 + 100, more_done, NULL);
  tick_unit();
  redraw();
}

static void toggle_more(void) {
  time_t now = time(NULL);
  if (s_more_until > now) { // the gesture again turns it off
    s_more_until = 0;
    tick_unit();
    redraw();
    nudge();
    return;
  }
  show_more();
  if (now - s_last_ask >= ASK_MIN_GAP) ask_phone(1);
}

static Gesture gesture(void) { return opt(OPT_GESTURE); }

// The flicks in a row so far, counted when the next is late (or as soon as there are enough).
static void flicks_done(void *ctx) {
  s_flick_timer = NULL;
  int n = s_flicks;
  s_flicks = 0;
  if ((n == 2 && gesture() == GESTURE_TWO_FLICKS) || (n >= 3 && gesture() == GESTURE_THREE_FLICKS)) toggle_more();
}

static void flick(AccelAxisType axis, int32_t direction) {
  nudge();
  if (gesture() == GESTURE_OFF) return;
  if (s_flick_timer) app_timer_cancel(s_flick_timer);
  s_flick_timer = NULL;
  s_flicks++;
  if (s_flicks >= 3 || (s_flicks == 2 && gesture() == GESTURE_TWO_FLICKS)) flicks_done(NULL);
  else s_flick_timer = app_timer_register(s_flicks == 1 ? SECOND_FLICK_MS : THIRD_FLICK_MS, flicks_done, NULL);
}

static void backlight(bool on) {
  if (on) nudge();
}

// The services the settings call for: ticks for the second hand; flicks stay subscribed to nudge the phone.
static void subscribe(void) {
  s_more_until = 0;
  tick_unit();
}

static void inbox(DictionaryIterator *iter, void *ctx) {
  Tuple *options = dict_find(iter, MESSAGE_KEY_OPTIONS);
  bool changed = options && options->type == TUPLE_CSTRING && options_set(options->value->cstring);
  if (changed) subscribe();
  if (data_receive(iter) || changed) redraw();
  if (dict_find(iter, MESSAGE_KEY_WORSE) && !quiet_time_is_active()) { // a trip's forecast got worse
    vibes_double_pulse();
    show_more();
  }
}

static void connection(bool connected) {
  redraw();
  if (connected) ask_phone(1);
  else if (opt(OPT_DISCONNECT)) buzz(vibes_long_pulse);
}

static void battery(BatteryChargeState state) { redraw(); }

static void unobstructed_done(void *ctx) { redraw(); }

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
  options_load();
  // The JS side sends everything when it starts (its "ready" event), so the face doesn't ask here.
  s_last_ask = s_last_nudge = time(NULL);
  subscribe();
  accel_tap_service_subscribe(flick);
  backlight_service_subscribe(backlight);
  connection_service_subscribe((ConnectionHandlers){ .pebble_app_connection_handler = connection });
  battery_state_service_subscribe(battery);
  unobstructed_area_service_subscribe((UnobstructedAreaHandlers){ .did_change = unobstructed_done }, NULL);
}

static void deinit(void) {
  tick_timer_service_unsubscribe();
  accel_tap_service_unsubscribe();
  backlight_service_unsubscribe();
  connection_service_unsubscribe();
  battery_state_service_unsubscribe();
  unobstructed_area_service_unsubscribe();
  window_destroy(s_window);
}

int main(void) {
  init();
  app_event_loop();
  deinit();
}
