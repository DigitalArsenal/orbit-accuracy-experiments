# Fourth Preregistered Band-Height Atmosphere-Sensor Test (2026-06-01 to 2026-07-30)

Tracking issue: [DigitalArsenal/spacedatanetwork-stack#1445](https://github.com/DigitalArsenal/spacedatanetwork-stack/issues/1445).

**Headline verdict (named first in [MEASURE-NAMED-FIRST.txt](../../experiments/debris-drag-sensor/MEASURE-NAMED-FIRST.txt) at `2026-12-07T07:29:22Z`, before any `2026-06-01..2026-07-30` FFM flight, debris extraction, or target scoring existed):** **REFUTED under the preregistered unscreened 5-target criterion** (`Swarm A` and `Swarm C` fail `upper 95% bound < 1.0` due to unscreened July 2026 orbit-raising maneuvers, while all three non-maneuvering targets — `Swarm B`, `GRACE-FO 1`, and `GRACE-FO 2` — replicate the `×0.31–0.40` nowcast reduction with `r = +0.93 to +0.97`).

- **Nature & input availability:** **NOWCAST (not forecast skill).** At lead day `d`, the `350–450 km` debris+rocket-body signal uses public Space-Track GP sets published (`CREATION_DATE`) up to `cutoff + d + 6 h`. Target 24 h FFM flights (`propagator/ffm 2.2.0` + `analysis/estimation 0.7.0`, setting `L70S`) use precise orbits (ESA `SW_OPER_SP3[ABC]COM_2__`, GFZ ISDC `GFZOP_RSO_L6[45]_`) up to `cutoff` and as-issued `weatherAt(D0, 72)` (`RSGA` + `GFZ` observed `< D0` + hold-last).
- **Strictly unused period:** `60` daily `00:00 UTC` cutoffs from `2026-06-01` through `2026-07-30` (`300/300` converged 24 h FFM flights, `0` errors), zero overlap with Tests 1 (`2026-01..02`), 2 (`2025-04..12`), or 3 (`2026-02-22..05-31`).
- **Effective sample size & intervals:** `22` usable cutoffs (`6` 10-day calendar blocks) at Day 3 and `16` usable cutoffs (`4` 10-day calendar blocks) at Day 5 meeting the `>= 15` object threshold in `350–450 km` (`median = 20` objects at Day 3, `18` at Day 5); `2,000` 10-day block bootstrap draws (seed `14453`).

## Primary Preregistered Result (`350–450 km`, no learned scale, unlagged causal `OURWAY_CAUSAL=1`)

From [fourth-test-summary.json](fourth-test-summary.json):

| Target (420–510 km) | Day 3 (`n=22`, 6 blks) RMS before -> after | Day 3 ratio [95% block CI] | Day 3 `r` | Day 5 (`n=16`, 4 blks) RMS before -> after | Day 5 ratio [95% block CI] | Day 5 `r` | Pass (`hi < 1.0` both)? |
|---|---:|---:|---:|---:|---:|---:|:---:|
| Swarm A | 292.47 -> 293.64 km | ×1.0040 [0.3248, 1.0042] | −0.440 | 161.56 -> 163.11 km | ×1.0096 [0.1483, 1.0133] | −0.222 | **Fail** |
| **Swarm B** | 1.545 -> 0.610 km | **×0.3945** [0.2922, 0.4512] | **+0.930** | 5.211 -> 2.073 km | **×0.3978** [0.3579, 0.6241] | **+0.960** | **Pass** |
| Swarm C | 149.92 -> 151.12 km | ×1.0080 [0.3260, 1.0082] | −0.448 | 71.27 -> 72.26 km | ×1.0138 [0.2053, 1.0302] | −0.147 | **Fail** |
| **GRACE-FO 1** | 1.450 -> 0.492 km | **×0.3395** [0.2529, 0.4142] | **+0.938** | 5.065 -> 1.589 km | **×0.3138** [0.2646, 0.5616] | **+0.971** | **Pass** |
| **GRACE-FO 2** | 1.461 -> 0.485 km | **×0.3319** [0.2421, 0.4069] | **+0.941** | 5.118 -> 1.581 km | **×0.3090** [0.2615, 0.5712] | **+0.974** | **Pass** |

## First-Principles Drag Checks & Fixed Secondary Sensitivities

- **24 h drag `B` (public GP sets) vs FFM `DRAG_AREA_OVER_MASS`:** median ratio `1.0043` (Swarm A), `0.9849` (Swarm B), `0.9987` (Swarm C), `1.0017` (GRACE-FO 1), `1.0073` (GRACE-FO 2); correlation over cutoffs `0.714` to `0.835`.
- **Days 1 & 2 (`350–450 km`, causal, no scale):** Swarm B `×0.4243` / `×0.4330`; GRACE-FO 1 `×0.3972` / `×0.3833`; GRACE-FO 2 `×0.3977` / `×0.3852` (all CIs `< 1.0`); Swarm A `×1.4619` / `×1.0026`; Swarm C `×0.9987` / `×1.0064`.
- **Fixed 1–2 day lagged causal (`350–450 km`, `d3_from_d2` / `d5_from_d3`):** Swarm B `×0.4591 [0.3659, 0.6132]` / `×0.4339 [0.3258, 0.4868]`; GRACE-FO 1 `×0.4309 [0.3272, 0.6364]` / `×0.3959 [0.3687, 0.5098]`; GRACE-FO 2 `×0.4331 [0.3243, 0.6925]` / `×0.3859 [0.3563, 0.4897]`; Swarm A & C fail (`×1.003–1.008`).
- **`450–550 km` band (causal, no scale, `34–35` usable cutoffs, median `35–41` objs):** Swarm B `×0.5504 [0.3761, 0.7860]` (d3) / `×0.6210 [0.5075, 0.7991]` (d5); GRACE-FO 1 `×0.5375` / `×0.5984`; GRACE-FO 2 `×0.5521` / `×0.6050`; Swarm A & C fail (`×1.002–1.143`).
- **Look-ahead sensitivity (`OURWAY_CAUSAL=0`, `350–450 km`):** matches causal on all 5 targets (Swarm B `×0.4087` / `×0.3647`; GRACE-FO 1 `×0.3408` / `×0.2993`; GRACE-FO 2 `×0.3446` / `×0.2994`; Swarm A/C fail `×1.004–1.123`).

## Post-Hoc Maneuver Diagnostic (Non-Primary; Explains Why Swarm A & C Failed)

Swarm A and Swarm C executed orbit-raising maneuvers during `2026-07-19..2026-07-29`, generating `280–1,294 km` along-track residuals on unscreened 24 h fits:
- **Pre-maneuver (`2026-06-01..2026-07-15`):** Swarm A Day 3 (`n=16`) `4.330 -> 1.505 km` (`×0.3475`, `r = +0.949`), Day 5 (`n=14`) `15.426 -> 2.998 km` (`×0.1943`, `r = +0.989`); Swarm C Day 5 (`n=14`) `14.353 -> 3.689 km` (`×0.2570`, `r = +0.974`; Day 3 had a smaller June 16 event: `×0.8934`, `r = +0.490`).
- **Maneuver window (`>= 2026-07-16`):** Swarm A Day 3 (`n=6`) `560.00 -> 562.27 km` (`×1.0040`), Day 5 (`n=2`) `455.15 -> 461.29 km` (`×1.0135`); Swarm C Day 3 (`n=6`) `286.88 -> 289.23 km` (`×1.0082`), Day 5 (`n=2`) `197.98 -> 204.13 km` (`×1.0311`).

## Conclusion for Stage 4

1. **Preregistered verdict:** **REFUTED** when applied unscreened to arbitrary targets without an active maneuver gate, and `350–450 km` debris density in mid-2026 leaves only `16–22 / 60` cutoffs with `>= 15` quiet objects.
2. **Where the physics holds:** On every non-maneuvering band-height satellite (`Swarm B`, `GRACE-FO 1`, `GRACE-FO 2`, and pre-maneuver `Swarm A/C`), the causal no-scale debris density nowcast removes `60–69%` of RMS along-track drift (`×0.31–0.40`, `r = +0.93 to +0.97`) and remains effective (`×0.39–0.46`) with 1–2 days of latency. Stage 4 therefore requires both (i) a strict target maneuver screen (`burnInArc`) before applying any density correction and (ii) fallback to `450–550 km` (`34–35/60` usable cutoffs) when `350–450 km` object counts drop below `15`.

## Credits and licenses

- GFZ Potsdam Geomagnetic & Solar Indices (`Kp_ap_Ap_SN_F107_since_1932.txt`, CC BY 4.0).
- NOAA SWPC RSGA (US Government work).
- Source: USSPACECOM / 18th Space Defense Squadron, via Space-Track.org (<https://www.space-track.org>).
- Swarm Level-2 precise orbits (`SW_OPER_SP3[ABC]COM_2__`) and GFZ ISDC GRACE-FO rapid science orbits (`GFZOP_RSO_L6[45]_`) used locally for scoring only (aggregates only published).
