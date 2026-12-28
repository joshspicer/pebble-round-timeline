// Asks again soon when an answer didn't come (no signal, a server down, no position), rather than wait for the watch to ask: less
// and less often, and then no more until every answer has come once. begin() as a refresh starts, miss() for each answer that doesn't
// come, end(refresh) once it's done.
var AFTER = [60, 120, 240, 480]; // seconds

var missed = false, misses = 0, waiting; // whether this one lacks an answer; how many in a row did

function begin() { clearTimeout(waiting); missed = false; }
function miss() { missed = true; }
function end(refresh) {
  clearTimeout(waiting);
  if (!missed) misses = 0;
  else if (misses < AFTER.length) waiting = setTimeout(refresh, AFTER[misses++] * 1000);
}

module.exports = { begin: begin, miss: miss, end: end };
