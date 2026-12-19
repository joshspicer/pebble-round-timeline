// Sample data for screenshots and the emulator: a day with rain falling now, a coffee under way, a flight
// this afternoon and ground school this evening.
var schedule = require('./schedule');

// A December day's sunrise (07:53) and sunset (16:19), today and tomorrow, in the phone's zone.
function sun(now) {
  var out = [];
  [0, 1].forEach(function (day) {
    [[7, 53, 'Sunrise'], [16, 19, 'Sunset']].forEach(function (e) {
      var d = new Date(now * 1000);
      d.setDate(d.getDate() + day);
      d.setHours(e[0], e[1], 0, 0);
      out.push([Math.floor(d.getTime() / 1000), e[2]]);
    });
  });
  return out.filter(function (e) { return e[0] > now; });
}

function message(now) {
  now = Math.floor(now);
  var events = [[now - 1200, 'Coffee with Sam', now + 1500], [now + 5 * 3600 + 1200, 'Flight to Boise', now + 6 * 3600 + 3000],
    [now + 9 * 3600 + 1800, 'Ground school', now + 11 * 3600 + 1800]];
  return {
    EVENTS: schedule.encode(events.filter(function (e) { return e[0] > now; })),
    BUSY: schedule.encode(schedule.busy(events)),
    SUN: schedule.encode(sun(now)),
    RAIN: schedule.encode(schedule.rain([{ start: now - 600, end: now + 6000, snow: false }])),
    TEMP: schedule.encode([[0, '43\u00b0'], [now + 3 * 3600, '']])
  };
}

module.exports = { message: message };
