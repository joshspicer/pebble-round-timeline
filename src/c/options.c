#include "options.h"
#include <string.h>

#define PERSIST_OPTIONS 100 // apart from data.c's message keys

static char s_options[OPT_COUNT + 1] = OPT_DEFAULT;

// Only a saved string with every field counts.
void options_load(void) {
  if (persist_get_size(PERSIST_OPTIONS) == sizeof(s_options)) persist_read_string(PERSIST_OPTIONS, s_options, sizeof(s_options));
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
