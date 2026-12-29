#include "options.h"
#include <string.h>

#define PERSIST_OPTIONS 100 // apart from data.c's message keys

static char s_options[OPT_COUNT + 1] = OPT_DEFAULT;

// One saved before the fields at the end were there leaves those at their defaults.
void options_load(void) {
  char saved[sizeof(s_options)];
  int size = persist_get_size(PERSIST_OPTIONS);
  if (size <= OPT_NEAR || size > (int)sizeof(saved)) return;
  persist_read_string(PERSIST_OPTIONS, saved, sizeof(saved));
  memcpy(s_options, saved, strlen(saved));
}

bool options_set(const char *options) {
  if (strlen(options) != OPT_COUNT || strcmp(options, s_options) == 0) return false;
  strcpy(s_options, options);
  persist_write_string(PERSIST_OPTIONS, s_options);
  return true;
}

int opt(OptField f) { return s_options[f] - '0'; }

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

int opt_near_seconds(void) {
  static const uint8_t kHours[] = { 1, 3, 6, 12 };
  return kHours[opt(OPT_NEAR)] * 3600;
}
