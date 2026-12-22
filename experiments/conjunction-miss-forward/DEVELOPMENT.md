# Development: a forward fit for SDN-AP 0.7.27 (stack #3715)

Written 2026-12-22 before any score of these arms was read. **Development evidence, not a test:** these are the events on which 0.7.27 with the daily job's recipe failed (`../../results/conjunction-miss-0727`), and the forward fit was chosen because of that failure and look 2 of the earlier test.

Same store (events, sets, rows, arm S), scorer and five rules as `../conjunction-miss-0727`. Two arms, both the shipped 0.7.27 build, both fitted to the newest set's own SGP4 flight from 2.5 days before its epoch to 5 days after:

- `job`: the daily job's own fit call and forces. Only the arc differs from the job (sampled every 1500 s).
- `november`: the forces and epoch placement of the November recipe (sampled every 300 s; weather horizon 25 days, not 30).

Choice, fixed now: an arm is a candidate only if all five rules hold on these events. If both are, the one that misses fewer approaches under 1 km; if equal, the lower median error. If neither is, no new test is registered. A candidate is then tested once on conjunctions not yet seen.
