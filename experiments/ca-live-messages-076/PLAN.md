# Conjunction warnings against live provider messages, at each provider's own limits, days and method

Stack issue DigitalArsenal/spacedatanetwork-stack#1296. This file is the registration. It replaces
`experiments/ca-public-limits-076/` (a simulation, registered the same day and stopped before any count was read) on the
owner's words of 2026-11-29: "our methodology and days run should match the others exactly" and "we need to compare to
live messages, not a simulation. the rigor here must be whitepaper worthy to pass muster with reviewers".

## Question

When a catalog made from public data (and operator ephemerides where an operator publishes them) is screened the way
each provider screens, over that provider's own look-ahead and at that provider's own published limits, how do its
warnings compare with the provider's live messages: how many of the provider's events does it also report, how many
warnings does it raise that the provider never raised, and how early?

## Live reference lists

| List | What it is | In the archive |
| --- | --- | --- |
| R1 Space-Track public conjunction messages (`cdm_public`) | every message has collision probability 1e-4 or more and a closest approach within 3 days: the provider's emergency list, from its own precise catalog | one file a day since 2026-10-11 |
| R2 CelesTrak SOCRATES Plus | every pass under 5 km in the next 7 days, public sets on SGP4, active payloads against everything | one run on 2026-10-28, daily runs since 2026-11-21 |

Not available as live lists, and therefore not scored: TraCSS public notifications (announced, not yet served), full
Space-Track messages (operator agreement), SpaceX (publishes its limits, not its events). The TraCSS and SpaceX limits
are applied to our own screens and reported as counts only, with no claim of right or wrong.

## Arms (all causal: nothing created after the screening epoch is read)

- S: the newest public element set on SGP4 (what SOCRATES Plus flies).
- X: SGP4-XP record built from public set history.
- A: SDN-AP 0.7.6 record built from public set history.
- O: A, with the operator's own ephemeris where one is published before the epoch.

Builds: `space-data-network-modules` `a25262626af865b19561ff49e0ee1195941bb802` (SDN-AP 0.7.6, catalog-builder 0.2.8,
gp-error-model 0.19.3, conjunction-assessment 0.19.3), hashes in `config.json` of the stopped simulation folder.

## Method, matched to each provider

**Space-Track (R1).** Screening epochs every 8 hours (the handbook's re-screening interval). At each epoch every arm
screens the whole catalog 3 days ahead and reports an event when its predicted miss is 1 km or less and its collision
probability is 1e-4 or more (near Earth; 5 km or less in deep space), the handbook's emergency criteria. An arm's
collision probability uses that arm's own position uncertainty. An arm event and a provider event are the same event
when the pair is the same and the closest approaches are within 60 s.

**CelesTrak (R2).** At each archived run's epoch, with the element sets that run used, every arm screens active payloads
against the catalog 7 days ahead and lists every pass under 5 km. Arm S must reproduce the published list (parity)
before any other arm is read.

**TraCSS and SpaceX limits (counts only).** The same epochs; TraCSS's screening volumes over 5 days (low orbit) and 10
days (above); SpaceX's 3e-7, 1e-6 and miss box judged 12 hours before closest approach, and 1e-5 at 48 hours.

## Endpoints

Primary (R1), per arm against S, paired by event:

1. Recall: the share of the provider's events the arm reports at or before the provider's first message.
2. Extra warnings per day: events the arm reports that the provider never reports.
3. Miss-distance error against the provider's last message before closest approach (median, and worst 1 in 20).

Secondary: lead time of first report; the same three by orbit band and by object type; R2 list agreement (shared, only
ours, only theirs) per arm; for pairs where both objects have an independent truth orbit (operator ephemeris issued
later, precise orbit), which list was right.

Rule for reading endpoint 1 and 2 at the probability limit: an arm's probability counts are confirmatory only for
orbit groups whose position uncertainty passes the realism check registered in `ca-rollup-075` (held-out containment
inside its limits). For every other group the distance part alone is reported and the probability counts are printed
as "uncertainty not validated".

## Windows

- Development: every archived day up to 2026-11-29. These days have been read by earlier work, and the 0.7.6 builds
  were made on 2026-11-27, so nothing from them is a confirmatory result. They size the test and prove the code.
- Confirmatory: closest approaches from 2026-11-30T00:00Z to 2026-12-13T24:00Z, run once on or after 2026-12-14, code
  and builds frozen at the commit that merges this file's last amendment before 2026-11-30T00:00Z.

## Statistics

Paired differences between arms on the same events; 95% intervals from a cluster bootstrap over objects and days
(10,000 draws); Holm's correction across the three primary endpoints and the two comparisons (A against S, O against
S); a primary is confirmed only when its corrected interval excludes no difference. Fewer than 300 provider events in
the confirmatory window reads INSUFFICIENT. Every exclusion is counted by reason in the output. Aggregates only are
published: no message row, no object identifier.

## What this cannot show

- The reference is each provider's own assessment, not ground truth: an "extra" warning is a warning the provider did
  not raise, which is a false warning only if the provider's precise catalog was right.
- R1 holds only events past the provider's emergency limit; agreement below that limit cannot be scored.
- R2 is made from the same public sets as arm S; it is a list to compare with, not a truth.
- The registered test `conjunction-miss-from-public-sets` (looks on 2026-11-24, 12-01 and 12-15) is a separate
  registration on the same feed and is not changed or re-read here.

## Amendment 1 (2026-11-29, before any confirmatory closest approach can have a provider message)

Writing and smoke-testing the screen on a 142-object set (counts only, no whole-catalog endpoint read) showed points
the text above leaves open or cannot meet. Each is fixed here. Where this amendment and the text above differ, this
amendment holds.

1. **Arms X and A use public set history only.** The operator's ephemeris enters arm O only. (The first development
   build gave the ephemerides to X and A as well; those records are rebuilt.)
2. **Every arm starts from each object's newest public set created at or before the screening epoch.**
3. **Cadence: one screening epoch a day, at 00:00Z.** The provider re-screens every 8 hours. One whole-catalog epoch
   (build and screen of four arms) costs this machine about 7 hours, so 8-hourly epochs cannot be run. This is a
   departure from the provider's method and is stated in every output.
4. **Look-ahead stays 3 days** and the criteria stay as the provider states them. An arm reports an event at an epoch
   when the closest approach is within 3 days of that epoch and the criteria are met.
5. **Primary endpoint 1 is recall at any epoch:** the share of the provider's events the arm reports at one or more
   of its epochs before the closest approach. With one epoch a day, "at or before the provider's first message" is
   quantized to a day; lead time stays a secondary endpoint with that limit stated.
6. **First message:** the earliest creation time among the archived messages of the event. The archive is one copy of
   the public list a day; a message created and removed between two copies is not seen.
7. **Position uncertainty.** S uses the public-set error model of `ca-rollup-075`; X, A and O use the covariance
   their records carry. The realism check of `ca-rollup-075` tested a different uncertainty model, so it does not
   validate these. Therefore no arm's uncertainty is validated for this study: primary endpoints 1 and 2 are read on
   the distance part of the criteria (miss 1 km or less near Earth, 5 km or less in deep space). The version with
   each arm's own collision probability, exactly as the provider states its criteria, is reported beside it as
   descriptive and marked "uncertainty not validated".
8. **Primary endpoint 3 pairing:** the arm's latest epoch at or before the provider's last message; the arm's closest
   approach of that pair nearest the provider's time, within 10 minutes. Holm's correction covers the difference in
   medians; the worst 1 in 20 is reported with its interval outside the Holm family.
9. **Bootstrap:** days and objects resampled with replacement; an event weighs its day's count times both its
   objects' counts.
10. **TraCSS and SpaceX counts.** TraCSS volumes reach 44 to 51 km over 5 and 10 days; the screen keeps 5 km over 3
    days, so TraCSS counts are counts inside the 3-day 5 km screen and are lower bounds. SpaceX limits are judged at
    the latest epoch at least 12 hours (maneuver limits) or 48 hours (operator alert) before the closest approach,
    for all pairs and for pairs with a Starlink satellite. Counts only, as before.
11. **CelesTrak (R2).** A run has no single time cut: its epoch is the creation time of the newest set it used.
    Arm S must reproduce every archived run in the window (parity). X, A and O are built at the run's epoch and
    compared for three runs only (2026-12-07, 12-14 and 12-21), because each needs its own build. Primaries are the
    run's listed first objects: an active payload with no listed pass is not screened as a primary by the other arms.
12. **Windows.** Development: closest approaches up to 2026-12-03. Confirmatory: closest approaches from
    2026-12-04T00:00Z to 2026-12-21T24:00Z (18 days: the public list averages about 17 events a day, so 14 days
    would be expected to fall under the 300-event floor, which stays). The public list holds only approaches within
    3 days, so no message about a confirmatory approach can exist before 2026-12-01T00:00Z. Code and builds are
    frozen at the commit that merges the last amendment before 2026-12-01T00:00Z. Screens run day by day as the
    archive fills; no endpoint is computed until the single scoring run on or after 2026-12-22.

## Amendment 2 (2026-11-29, before the freeze): what "created after the screening epoch" means for operator ephemerides

Running the first development epoch, the causality check stopped the screen: 10,843 of the archive's copies of
operator ephemerides had been written after the epoch. The provider's file list for that cycle was taken 2 minutes
before the epoch, each of those ephemerides carries a provider creation time at least 2 hours before the epoch, and
the archive's copy of a cycle takes more than an hour to write. The check was comparing the wrong time. The rule is
fixed here:

- An operator ephemeris may be read at an epoch when (a) the provider's cycle that lists it was started before the
  epoch and (b) the provider's own creation time recorded with the file is at or before the epoch. A file with no
  recorded creation time is not read. When the archive's copy was written is not judged; the number of copies written
  after the epoch is counted and printed with every run.
- The screen audits the cycle from the archive itself, per object, and does not rely on the build's summary. An
  ephemeris that fails is left out, arm O falls back to arm A for that object, and the count is printed.
- A record reused from an earlier build of the same epoch must pass the same audit as a fresh one.

Limit, stated: this assumes the provider did not replace a file between its listing and the archive's copy with a
version carrying the same creation time. The archive keeps each cycle's listing and each file's recorded creation
time, so a replaced file with a later creation time fails rule (b).

## Amendment 3 (2026-11-30, before the freeze): what the "extra warnings per day" count is, in words

Written after two development epochs were scored (2026-11-24T17:00Z and 2026-11-26T00:00Z; both print INSUFFICIENT,
83 provider events pooled) and before any confirmatory closest approach. No endpoint, limit, window or statistic
changes; only the description of one printed number, so that it is not read as more than it is.

- The provider's public list holds only the events it rates at a collision probability of 1 in 10,000 or more. An arm
  screened on the distance limit alone reports every predicted pass inside the limit, which the provider also sees
  and does not list. The count printed as "extra/day" on the distance part is therefore a count of predicted passes
  inside the limit that have no listed provider event. It is NOT a false-warning rate, and a lower count is not by
  itself evidence of a better catalog: without ground truth for those passes it cannot be said which arm is right.
- It is reported with that wording wherever it is published. No claim of "fewer false warnings" is made from it.
- The count on the probability part (in parentheses in the score's text) stays as registered: not validated, shown
  only.

