#include "options.h"

#define PERSIST_OPTIONS 100 // apart from data.c's message keys

// Each field's width in bits (pkjs/config.js width): one for a switch, enough for a choice's options.
static const uint8_t kWidth[OPT_COUNT] = {
  [OPT_RING] = 1, [OPT_TRACKS] = 2, [OPT_THEME] = 2, [OPT_BRIGHT] = 1, [OPT_HANDS] = 2,
  [OPT_BOLD] = 1, [OPT_GUIDES] = 1, [OPT_TIME] = 1, [OPT_MARKS] = 2, [OPT_SECONDS] = 2, [OPT_TOP] = 3,
  [OPT_EVENT] = 2, [OPT_GESTURE] = 2,
  [OPT_MORE_FOR] = 2, [OPT_ALERT] = 2, [OPT_CHIME] = 1, [OPT_DISCONNECT] = 1, [OPT_UPDATE] = 2,
};

static int32_t s_bits = OPT_DEFAULT;

void options_load(void) {
  if (persist_exists(PERSIST_OPTIONS)) s_bits = persist_read_int(PERSIST_OPTIONS);
}

bool options_set(int32_t bits) {
  if (bits == s_bits) return false;
  s_bits = bits;
  persist_write_int(PERSIST_OPTIONS, bits);
  return true;
}

int opt(OptField f) {
  int shift = 0;
  for (int i = 0; i < f; i++) shift += kWidth[i];
  return s_bits >> shift & ((1 << kWidth[f]) - 1);
}

int opt_more_seconds(void) {
  static const int16_t kSeconds[] = { 60, 30, 120, 300 };
  return kSeconds[opt(OPT_MORE_FOR)];
}

int opt_alert_lead(void) {
  static const int16_t kLead[] = { -1, 0, 5 * 60, 15 * 60 };
  return kLead[opt(OPT_ALERT)];
}

int opt_update_seconds(void) {
  static const int16_t kMinutes[] = { 30, 15, 60, 120 };
  return kMinutes[opt(OPT_UPDATE)] * 60;
}
