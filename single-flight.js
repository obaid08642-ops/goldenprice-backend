// Single-flight wrapper (the brief.js/monthly.js pattern, extracted so
// server.js's overview body can share it and tests can import it —
// server.js itself starts listening on import, so it is not importable).
// Concurrent callers share the one in-flight build — including its result
// object or its rejection — instead of each running their own. The slot
// clears when the build settles, success or failure, so the next caller
// (or a retry after a failure) rebuilds. Nothing is cached beyond the
// in-flight build; the caller's own cache owns freshness. While a build
// is in flight, later callers' arguments are ignored. `build` must
// return a promise (an async function).
export function singleFlight(build) {
  let inFlight = null;
  return (...args) => {
    if (inFlight) return inFlight;
    // A build that throws synchronously or returns a non-promise
    // used to wedge the slot forever: run.then threw after inFlight
    // was set, so every later caller got the same dead value and
    // nothing ever rebuilt. Normalise to a real promise first.
    let run;
    try { run = Promise.resolve(build(...args)); }
    catch (e) { run = Promise.reject(e); }
    inFlight = run;
    const clear = () => { if (inFlight === run) inFlight = null; };
    run.then(clear, clear);
    return run;
  };
}
