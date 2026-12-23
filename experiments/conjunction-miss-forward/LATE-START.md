# The forward fit with a later start for older sets (stack #3715)

Written 2026-12-23T13:17:22Z, before any score of this version was made or read.

**Why.** With the forward fit on every object, 0.7.27 passed all five rules on both event sets (`../../results/conjunction-miss-live-recipe`). It can't be published like that: a record that starts over 7 days before the publish time is refused. Giving objects with a set over 3.0 days old the older 24-hour fit instead made it fail rule C on Nov 30-Dec 20 (63 vs 60 missed).

**Version (`fly-late-start.mjs`).** Build 0.7.27, the forward fit every 1500 s. Its arc starts at the later of 2.5 days before the set's epoch and 5.5 days before the cutoff, and ends 5 days after the epoch. The cutoff is the message's creation time here and 12:00 UTC in the daily job; 5.5 days follow from the 7-day limit and the hours until the next day's set is loaded. The 24-hour fit serves only where that leaves under 2.5 days of arc (a set over 8 days old), or where the forward fit is refused, doesn't converge or misses its arc by over 20 km.

**Rules, fixed now.**
1. All five rules of `../conjunction-miss-0727` must hold on Nov 16-29 and on Nov 30-Dec 20, each on its own. One run; the 5.5 and 2.5 days are not changed to pass.
2. If they do, the same version is run once on the events of Oct 9-Nov 15, from the first day whose weather inputs can be built from files received at the time. All five rules must hold there too, with at least 100 primary events.
3. Only then may it go into the daily job. The results are published either way.

**What this is not.** New independent evidence. The first two event sets have been scored several times, and this version was made because of a failure on one of them. The Oct 9-Nov 15 events were used in November to choose the forces and the arc, with module 0.6.57; no fit of 0.7.27 has been scored on them. The registered test on events from 2026-12-23 on stays as it is.
