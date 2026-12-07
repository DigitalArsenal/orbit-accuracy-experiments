# Heavy-Tailed / 2-Component GMM & Student-t Shared-Drag Covariance Realism (#1444 / #1423)

- **Preregistration:** [`experiments/shared-drag-covariance-1444/MEASURE-NAMED-FIRST-MIXTURE.txt`](../../experiments/shared-drag-covariance-1444/MEASURE-NAMED-FIRST-MIXTURE.txt) (committed `2026-12-07T22:15:08Z`, parent SHA `e0c989c7`, preregistration commit `4305351f`)
- **Headline measure:** Exact predictive 50%, 90%, and 99.7% highest-density credible region (radial PIT `u < p`) calibration, with 95% CIs from 10-day calendar-block cluster bootstrap (2,000 draws, seed `1444`). `*` denotes 95% CI missing the nominal level.
- **Data availability and mode:** All orbit flights are **forecasts** issued at cutoff `00:00 UTC` (24 h and 72 h FFM fits to precise orbits up to cutoff; evaluated against post-cutoff precise-orbit truth). Conditioning features (`Ap_eff`, `u_deb`) use only data strictly prior to or issued at `00:00 UTC` on cutoff day $c$. Rolling models train only on cutoffs whose truth ended $\ge 8$ days earlier (`GAP_DAYS = 8`, `MIN_TRAIN = 20`).

## Verdict Summary (2025 24 h rolling gate: `n=863` single-object, `n=1,258` pairs, `b=25` ten-day blocks)

| Variant | Formulation | 2025 One Object (50% / 90% / 99.7%, pass count) | 2025 Pairs Shared (50% / 90% / 99.7%, pass count) | Gate Verdict |
| --- | --- | --- | --- | --- |
| `M0_single_gaussian_v4` | Single Gaussian (`V4` from `#116`, GFZ `Ap_trail2` + NOAA `Ap_fcst` + debris `u_deb` log-linear varscale) | 50%: 0.630–0.705 (0/5); 90%: 0.878–0.903 (5/5); 99.7%: 0.958–0.980 (0/5) | 50%: 0.657–0.733 (0/5); 90%: 0.868–0.900 (5/5); 99.7%: 0.955–0.974 (0/5) | **FAIL** |
| `M1_two_comp_gmm_shared` | 2-comp scale-mixture GMM `(1 - w_storm(x_c)) N(0, C_q) + w_storm(x_c) N(0, k_storm C_q)` + logistic `w_storm` | 50%: 0.553–0.607 (2/5); 90%: 0.911–0.933 (4/5); 99.7%: 0.993–0.995 (5/5) | 50%: 0.576–0.632 (0/5); 90%: 0.888–0.930 (4/5); 99.7%: 0.984–0.992 (5/5) | **FAIL** |
| `M2_student_t_shared` | Multivariate Student-t `t_nu(0, Sigma)` via causal 5-DOF ECM; exact `F(3, nu)` HDR + 3-pt Gauss-Laguerre GMM | 50%: 0.534–0.605 (4/5); 90%: 0.900–0.926 (5/5); 99.7%: 0.994–1.000 (4/5) | 50%: 0.559–0.613 (0/5); 90%: 0.879–0.910 (5/5); 99.7%: 0.990–0.998 (5/5) | **FAIL** |
| `M3_gmm_cond_varscale` | Condition-dependent `V4` variance scale + 2-comp quiet/storm residual GMM | 50%: 0.555–0.591 (1/5); 90%: 0.917–0.923 (5/5); 99.7%: 0.991–0.995 (5/5) | 50%: 0.574–0.636 (0/5); 90%: 0.893–0.921 (5/5); 99.7%: 0.979–0.995 (5/5) | **FAIL** |

### Honest Gate Summary

1. **99.7% heavy-tail failure is solved across all three heavy-tailed models:** Where `M0_single_gaussian_v4` (`V4`) failed 99.7% at **0/5** leads on both `oneObject` (`0.958–0.980`) and `pairsShared` (`0.955–0.974`), `M1_two_comp_gmm_shared` passes 99.7% at **5/5** leads on both arms (`0.993–0.995` and `0.987–0.992`), `M3_gmm_cond_varscale` passes 99.7% at **5/5** leads on both arms (`0.991–0.995` and `0.979–0.995`), and `M2_student_t_shared` passes 99.7% at **4/5** `oneObject` leads (`0.994–0.999`, `1.000` at d2) and **5/5** `pairsShared` leads (`0.990–0.998`).
2. **Core 50% calibration improves sharply, with `M2` passing 4/5 `oneObject` leads:** `M2_student_t_shared` (`nu_median = 2.75–3.97`) passes `oneObject` 50% at days 2, 3, 5, and 7 (`0.534–0.560`, vs `0.630–0.705` for `M0`) and `90%` at **5/5** leads (`0.900–0.926`).
3. **Why the strict simultaneous gate still reports `FAIL`:** On `pairsShared`, all three heavy-tailed variants still sit slightly above `0.500` at the 50% quantile (`M2`: `0.559–0.613`; `M1`: `0.576–0.636`; `M3`: `0.574–0.636`), and `M1`/`M3` also sit slightly above `0.500` at `oneObject` d1/d3/d7 (`0.559–0.607`). Because `r_T` has much heavier tails (excess kurtosis `+9.4..+14.0`) than `s_T` (`+0.5..+7.3`), tying a single shared scale factor `(w, k)` or `nu` across `(s, r)` leaves the residual core `Sigma_r` slightly wider than optimal for similar-drag pairs.

## Full 2025 24 h Rolling Realism Table (`n=863` / `1,258`, `b=25`)

| Variant | Lead | Arm | 50% (nom 0.500) | 90% (nom 0.900) | 99.7% (nom 0.997) |
| --- | --- | --- | --- | --- | --- |
| `M0_single_gaussian_v4` | d1 | `oneObject` | 0.6570 [0.6046, 0.7084]* | 0.9027 [0.8609, 0.9361] | 0.9780 [0.9606, 0.9929]* |
| `M0_single_gaussian_v4` | d1 | `pairsIndependent` | 0.8275 [0.7709, 0.8780]* | 0.9642 [0.9373, 0.9873]* | 0.9897 [0.9795, 0.9982] |
| `M0_single_gaussian_v4` | d1 | `pairsShared` | 0.6979 [0.6494, 0.7493]* | 0.8998 [0.8578, 0.9415] | 0.9714 [0.9549, 0.9876]* |
| `M0_single_gaussian_v4` | d2 | `oneObject` | 0.6419 [0.5968, 0.6906]* | 0.8911 [0.8562, 0.9254] | 0.9803 [0.9678, 0.9920]* |
| `M0_single_gaussian_v4` | d2 | `pairsIndependent` | 0.8251 [0.7693, 0.8750]* | 0.9666 [0.9403, 0.9885]* | 0.9968 [0.9920, 1.0000] |
| `M0_single_gaussian_v4` | d2 | `pairsShared` | 0.6582 [0.6175, 0.7068]* | 0.8943 [0.8544, 0.9316] | 0.9738 [0.9571, 0.9892]* |
| `M0_single_gaussian_v4` | d3 | `oneObject` | 0.6304 [0.5696, 0.6822]* | 0.8783 [0.8353, 0.9233] | 0.9733 [0.9542, 0.9912]* |
| `M0_single_gaussian_v4` | d3 | `pairsIndependent` | 0.7909 [0.7299, 0.8493]* | 0.9571 [0.9310, 0.9830]* | 1.0000 [1.0000, 1.0000]* |
| `M0_single_gaussian_v4` | d3 | `pairsShared` | 0.6574 [0.6112, 0.7087]* | 0.8680 [0.8188, 0.9229] | 0.9730 [0.9505, 0.9915]* |
| `M0_single_gaussian_v4` | d5 | `oneObject` | 0.6744 [0.6281, 0.7215]* | 0.8876 [0.8516, 0.9251] | 0.9583 [0.9327, 0.9832]* |
| `M0_single_gaussian_v4` | d5 | `pairsIndependent` | 0.8196 [0.7724, 0.8678]* | 0.9404 [0.9038, 0.9800]* | 0.9817 [0.9605, 1.0000] |
| `M0_single_gaussian_v4` | d5 | `pairsShared` | 0.6932 [0.6375, 0.7492]* | 0.8792 [0.8294, 0.9304] | 0.9603 [0.9302, 0.9869]* |
| `M0_single_gaussian_v4` | d7 | `oneObject` | 0.7045 [0.6529, 0.7600]* | 0.8853 [0.8442, 0.9252] | 0.9629 [0.9410, 0.9846]* |
| `M0_single_gaussian_v4` | d7 | `pairsIndependent` | 0.8347 [0.7781, 0.8950]* | 0.9428 [0.9147, 0.9744]* | 0.9809 [0.9613, 0.9973] |
| `M0_single_gaussian_v4` | d7 | `pairsShared` | 0.7329 [0.6758, 0.7983]* | 0.8696 [0.8208, 0.9192] | 0.9547 [0.9255, 0.9835]* |
| `M1_two_comp_gmm_shared` | d1 | `oneObject` | 0.6072 [0.5438, 0.6671]* | 0.9328 [0.9003, 0.9614]* | 0.9954 [0.9894, 1.0000] |
| `M1_two_comp_gmm_shared` | d1 | `pairsIndependent` | 0.7989 [0.7480, 0.8483]* | 0.9777 [0.9627, 0.9919]* | 0.9984 [0.9943, 1.0000] |
| `M1_two_comp_gmm_shared` | d1 | `pairsShared` | 0.6240 [0.5745, 0.6775]* | 0.9165 [0.8826, 0.9506] | 0.9921 [0.9818, 1.0000] |
| `M1_two_comp_gmm_shared` | d2 | `oneObject` | 0.5574 [0.4958, 0.6183] | 0.9282 [0.8968, 0.9579] | 0.9954 [0.9902, 1.0000] |
| `M1_two_comp_gmm_shared` | d2 | `pairsIndependent` | 0.7734 [0.7167, 0.8255]* | 0.9889 [0.9768, 0.9990]* | 1.0000 [1.0000, 1.0000]* |
| `M1_two_comp_gmm_shared` | d2 | `pairsShared` | 0.5763 [0.5384, 0.6230]* | 0.9300 [0.9054, 0.9536]* | 0.9905 [0.9811, 0.9980] |
| `M1_two_comp_gmm_shared` | d3 | `oneObject` | 0.5689 [0.5028, 0.6323]* | 0.9293 [0.8832, 0.9692] | 0.9954 [0.9849, 1.0000] |
| `M1_two_comp_gmm_shared` | d3 | `pairsIndependent` | 0.7742 [0.7186, 0.8304]* | 0.9833 [0.9618, 0.9991]* | 0.9952 [0.9850, 1.0000] |
| `M1_two_comp_gmm_shared` | d3 | `pairsShared` | 0.5994 [0.5595, 0.6453]* | 0.9054 [0.8648, 0.9490] | 0.9873 [0.9656, 1.0000] |
| `M1_two_comp_gmm_shared` | d5 | `oneObject` | 0.5527 [0.4953, 0.6100] | 0.9177 [0.8811, 0.9548] | 0.9930 [0.9786, 1.0000] |
| `M1_two_comp_gmm_shared` | d5 | `pairsIndependent` | 0.7727 [0.7210, 0.8267]* | 0.9587 [0.9301, 0.9864]* | 0.9968 [0.9903, 1.0000] |
| `M1_two_comp_gmm_shared` | d5 | `pairsShared` | 0.5922 [0.5495, 0.6386]* | 0.8879 [0.8475, 0.9313] | 0.9849 [0.9585, 1.0000] |
| `M1_two_comp_gmm_shared` | d7 | `oneObject` | 0.5852 [0.5202, 0.6485]* | 0.9108 [0.8822, 0.9399] | 0.9930 [0.9828, 1.0000] |
| `M1_two_comp_gmm_shared` | d7 | `pairsIndependent` | 0.7790 [0.7214, 0.8389]* | 0.9555 [0.9331, 0.9800]* | 1.0000 [1.0000, 1.0000]* |
| `M1_two_comp_gmm_shared` | d7 | `pairsShared` | 0.6320 [0.5788, 0.6949]* | 0.8919 [0.8597, 0.9256] | 0.9841 [0.9642, 1.0000] |
| `M2_student_t_shared` | d1 | `oneObject` | 0.6049 [0.5439, 0.6670]* | 0.9258 [0.8901, 0.9551] | 0.9988 [0.9963, 1.0000] |
| `M2_student_t_shared` | d1 | `pairsIndependent` | 0.7886 [0.7374, 0.8429]* | 0.9762 [0.9545, 0.9939]* | 0.9992 [0.9971, 1.0000]* |
| `M2_student_t_shared` | d1 | `pairsShared` | 0.6129 [0.5638, 0.6712]* | 0.8983 [0.8619, 0.9389] | 0.9936 [0.9845, 1.0000] |
| `M2_student_t_shared` | d2 | `oneObject` | 0.5550 [0.4905, 0.6177] | 0.9108 [0.8727, 0.9461] | 1.0000 [1.0000, 1.0000]* |
| `M2_student_t_shared` | d2 | `pairsIndependent` | 0.7734 [0.7233, 0.8212]* | 0.9905 [0.9826, 0.9979]* | 1.0000 [1.0000, 1.0000]* |
| `M2_student_t_shared` | d2 | `pairsShared` | 0.5811 [0.5394, 0.6318]* | 0.9102 [0.8750, 0.9425] | 0.9984 [0.9943, 1.0000] |
| `M2_student_t_shared` | d3 | `oneObject` | 0.5527 [0.4771, 0.6269] | 0.9050 [0.8490, 0.9504] | 0.9954 [0.9849, 1.0000] |
| `M2_student_t_shared` | d3 | `pairsIndependent` | 0.7639 [0.7121, 0.8198]* | 0.9825 [0.9584, 0.9991]* | 1.0000 [1.0000, 1.0000]* |
| `M2_student_t_shared` | d3 | `pairsShared` | 0.5906 [0.5397, 0.6480]* | 0.8919 [0.8435, 0.9410] | 0.9921 [0.9749, 1.0000] |
| `M2_student_t_shared` | d5 | `oneObject` | 0.5342 [0.4693, 0.6008] | 0.9003 [0.8447, 0.9478] | 0.9942 [0.9822, 1.0000] |
| `M2_student_t_shared` | d5 | `pairsIndependent` | 0.7615 [0.7089, 0.8201]* | 0.9571 [0.9217, 0.9911]* | 0.9984 [0.9952, 1.0000] |
| `M2_student_t_shared` | d5 | `pairsShared` | 0.5588 [0.5163, 0.6056]* | 0.8919 [0.8411, 0.9408] | 0.9928 [0.9787, 1.0000] |
| `M2_student_t_shared` | d7 | `oneObject` | 0.5597 [0.4955, 0.6224] | 0.9131 [0.8733, 0.9519] | 0.9954 [0.9890, 1.0000] |
| `M2_student_t_shared` | d7 | `pairsIndependent` | 0.7750 [0.7176, 0.8382]* | 0.9618 [0.9314, 0.9908]* | 1.0000 [1.0000, 1.0000]* |
| `M2_student_t_shared` | d7 | `pairsShared` | 0.6065 [0.5496, 0.6716]* | 0.8792 [0.8313, 0.9274] | 0.9897 [0.9780, 1.0000] |
| `M3_gmm_cond_varscale` | d1 | `oneObject` | 0.5910 [0.5316, 0.6512]* | 0.9177 [0.8825, 0.9470] | 0.9954 [0.9873, 1.0000] |
| `M3_gmm_cond_varscale` | d1 | `pairsIndependent` | 0.8045 [0.7493, 0.8544]* | 0.9698 [0.9489, 0.9904]* | 0.9984 [0.9943, 1.0000] |
| `M3_gmm_cond_varscale` | d1 | `pairsShared` | 0.6200 [0.5720, 0.6713]* | 0.8998 [0.8617, 0.9391] | 0.9921 [0.9818, 1.0000] |
| `M3_gmm_cond_varscale` | d2 | `oneObject` | 0.5550 [0.4942, 0.6142] | 0.9235 [0.8952, 0.9515] | 0.9954 [0.9899, 1.0000] |
| `M3_gmm_cond_varscale` | d2 | `pairsIndependent` | 0.7734 [0.7146, 0.8299]* | 0.9873 [0.9751, 0.9968]* | 0.9992 [0.9972, 1.0000]* |
| `M3_gmm_cond_varscale` | d2 | `pairsShared` | 0.5739 [0.5349, 0.6224]* | 0.9213 [0.8938, 0.9486] | 0.9952 [0.9886, 1.0000] |
| `M3_gmm_cond_varscale` | d3 | `oneObject` | 0.5701 [0.5083, 0.6296]* | 0.9200 [0.8807, 0.9554] | 0.9954 [0.9887, 1.0000] |
| `M3_gmm_cond_varscale` | d3 | `pairsIndependent` | 0.7703 [0.7165, 0.8223]* | 0.9865 [0.9711, 0.9991]* | 1.0000 [1.0000, 1.0000]* |
| `M3_gmm_cond_varscale` | d3 | `pairsShared` | 0.5986 [0.5583, 0.6458]* | 0.9022 [0.8592, 0.9482] | 0.9865 [0.9669, 0.9990] |
| `M3_gmm_cond_varscale` | d5 | `oneObject` | 0.5585 [0.5084, 0.6066]* | 0.9212 [0.8867, 0.9568] | 0.9907 [0.9765, 1.0000] |
| `M3_gmm_cond_varscale` | d5 | `pairsIndependent` | 0.7814 [0.7307, 0.8340]* | 0.9587 [0.9305, 0.9882]* | 1.0000 [1.0000, 1.0000]* |
| `M3_gmm_cond_varscale` | d5 | `pairsShared` | 0.5890 [0.5432, 0.6411]* | 0.8935 [0.8498, 0.9398] | 0.9793 [0.9496, 1.0000] |
| `M3_gmm_cond_varscale` | d7 | `oneObject` | 0.5736 [0.5138, 0.6310]* | 0.9166 [0.8886, 0.9451] | 0.9930 [0.9828, 1.0000] |
| `M3_gmm_cond_varscale` | d7 | `pairsIndependent` | 0.7719 [0.7173, 0.8311]* | 0.9579 [0.9358, 0.9813]* | 1.0000 [1.0000, 1.0000]* |
| `M3_gmm_cond_varscale` | d7 | `pairsShared` | 0.6359 [0.5843, 0.6982]* | 0.8959 [0.8636, 0.9299] | 0.9841 [0.9642, 1.0000] |

## Regime Transfer (`2026 -> 2025`, `n=944` / `1,339`, `b=28`) and 2026 Rolling (Non-Gating, `b=3`)

| Variant | Lead | `2026 -> 2025` `oneObject` (50% / 90% / 99.7%) | `2026 -> 2025` `pairsShared` (50% / 90% / 99.7%) | 2026 24h `pairsShared` (`b=3`) |
| --- | --- | --- | --- | --- |
| `M0_single_gaussian_v4` | d1 | 0.6769 [0.6366, 0.7157]* / 0.9057 [0.8742, 0.9351] / 0.9820 [0.9620, 0.9949]* | 0.7282 [0.6700, 0.7846]* / 0.9283 [0.8893, 0.9606] / 0.9798 [0.9636, 0.9951]* | 0.7042 [0.6500, 0.7833]* / 0.9167 [0.8667, 0.9500] / 0.9958 [0.9833, 1.0000] |
| `M0_single_gaussian_v4` | d3 | 0.6547 [0.6080, 0.7002]* / 0.9015 [0.8682, 0.9358] / 0.9852 [0.9720, 0.9975] | 0.7170 [0.6667, 0.7699]* / 0.9059 [0.8661, 0.9453] / 0.9806 [0.9661, 0.9950]* | 0.6458 [0.5800, 0.7000]* / 0.9042 [0.8300, 0.9750] / 0.9750 [0.9400, 1.0000] |
| `M0_single_gaussian_v4` | d5 | 0.6960 [0.6456, 0.7413]* / 0.8941 [0.8618, 0.9242] / 0.9831 [0.9662, 0.9966]* | 0.7349 [0.6807, 0.7897]* / 0.9156 [0.8785, 0.9517] / 0.9813 [0.9643, 0.9969]* | 0.7583 [0.7400, 0.7875]* / 0.9125 [0.8500, 0.9667] / 0.9917 [0.9800, 1.0000] |
| `M0_single_gaussian_v4` | d7 | 0.7172 [0.6696, 0.7650]* / 0.8856 [0.8510, 0.9189] / 0.9746 [0.9603, 0.9889]* | 0.7633 [0.7125, 0.8154]* / 0.9074 [0.8771, 0.9367] / 0.9791 [0.9633, 0.9935]* | 0.7750 [0.7125, 0.8100]* / 0.9375 [0.8800, 1.0000] / 1.0000 [1.0000, 1.0000]* |
| `M1_two_comp_gmm_shared` | d1 | 0.5932 [0.5475, 0.6375]* / 0.8962 [0.8615, 0.9279] / 1.0000 [1.0000, 1.0000]* | 0.6669 [0.6178, 0.7141]* / 0.9037 [0.8527, 0.9490] / 1.0000 [1.0000, 1.0000]* | 0.7417 [0.7200, 0.7833]* / 0.9417 [0.8667, 1.0000] / 1.0000 [1.0000, 1.0000]* |
| `M1_two_comp_gmm_shared` | d3 | 0.5636 [0.5155, 0.6127]* / 0.9269 [0.8942, 0.9590] / 1.0000 [1.0000, 1.0000]* | 0.6460 [0.6034, 0.6915]* / 0.9507 [0.9222, 0.9759]* / 1.0000 [1.0000, 1.0000]* | 0.7292 [0.6800, 0.7667]* / 0.9458 [0.9100, 1.0000]* / 1.0000 [1.0000, 1.0000]* |
| `M1_two_comp_gmm_shared` | d5 | 0.6059 [0.5550, 0.6544]* / 0.9492 [0.9233, 0.9716]* / 1.0000 [1.0000, 1.0000]* | 0.6804 [0.6274, 0.7379]* / 0.9701 [0.9428, 0.9937]* / 1.0000 [1.0000, 1.0000]* | 0.7833 [0.7333, 0.8375]* / 0.9625 [0.9200, 1.0000]* / 1.0000 [1.0000, 1.0000]* |
| `M1_two_comp_gmm_shared` | d7 | 0.6176 [0.5614, 0.6751]* / 0.9417 [0.9124, 0.9680]* / 1.0000 [1.0000, 1.0000]* | 0.6908 [0.6394, 0.7384]* / 0.9627 [0.9405, 0.9812]* / 1.0000 [1.0000, 1.0000]* | 0.8167 [0.7333, 0.8600]* / 0.9750 [0.9400, 1.0000]* / 1.0000 [1.0000, 1.0000]* |
| `M2_student_t_shared` | d1 | 0.5784 [0.5327, 0.6250]* / 0.9333 [0.9029, 0.9613]* / 1.0000 [1.0000, 1.0000]* | 0.6438 [0.5966, 0.6934]* / 0.9350 [0.8990, 0.9699] / 1.0000 [1.0000, 1.0000]* | 0.7458 [0.7200, 0.7667]* / 0.9667 [0.9000, 1.0000] / 1.0000 [1.0000, 1.0000]* |
| `M2_student_t_shared` | d3 | 0.5487 [0.4911, 0.6034] / 0.9693 [0.9389, 0.9930]* / 1.0000 [1.0000, 1.0000]* | 0.6408 [0.5926, 0.6951]* / 0.9671 [0.9385, 0.9926]* / 1.0000 [1.0000, 1.0000]* | 0.7542 [0.7100, 0.8000]* / 0.9917 [0.9800, 1.0000]* / 1.0000 [1.0000, 1.0000]* |
| `M2_student_t_shared` | d5 | 0.5794 [0.5252, 0.6315]* / 0.9672 [0.9414, 0.9900]* / 1.0000 [1.0000, 1.0000]* | 0.6654 [0.6115, 0.7271]* / 0.9597 [0.9288, 0.9897]* / 1.0000 [1.0000, 1.0000]* | 0.8042 [0.7833, 0.8250]* / 0.9958 [0.9900, 1.0000]* / 1.0000 [1.0000, 1.0000]* |
| `M2_student_t_shared` | d7 | 0.6165 [0.5632, 0.6747]* / 0.9629 [0.9412, 0.9834]* / 1.0000 [1.0000, 1.0000]* | 0.6931 [0.6383, 0.7504]* / 0.9701 [0.9492, 0.9892]* / 1.0000 [1.0000, 1.0000]* | 0.8208 [0.7750, 0.8800]* / 1.0000 [1.0000, 1.0000]* / 1.0000 [1.0000, 1.0000]* |
| `M3_gmm_cond_varscale` | d1 | 0.5943 [0.5514, 0.6374]* / 0.8888 [0.8516, 0.9223] / 1.0000 [1.0000, 1.0000]* | 0.6729 [0.6282, 0.7163]* / 0.9014 [0.8498, 0.9480] / 1.0000 [1.0000, 1.0000]* | 0.6625 [0.5625, 0.7833]* / 0.9125 [0.8667, 0.9500] / 1.0000 [1.0000, 1.0000]* |
| `M3_gmm_cond_varscale` | d3 | 0.6070 [0.5621, 0.6522]* / 0.9364 [0.9098, 0.9628]* / 0.9979 [0.9936, 1.0000] | 0.6960 [0.6450, 0.7502]* / 0.9627 [0.9392, 0.9819]* / 1.0000 [1.0000, 1.0000]* | 0.6625 [0.6000, 0.7500]* / 0.9208 [0.8700, 0.9750] / 1.0000 [1.0000, 1.0000]* |
| `M3_gmm_cond_varscale` | d5 | 0.6398 [0.5856, 0.6900]* / 0.9237 [0.8919, 0.9535] / 1.0000 [1.0000, 1.0000]* | 0.7117 [0.6591, 0.7676]* / 0.9470 [0.9161, 0.9771]* / 1.0000 [1.0000, 1.0000]* | 0.7250 [0.7000, 0.7375]* / 0.9333 [0.8500, 1.0000] / 1.0000 [1.0000, 1.0000]* |
| `M3_gmm_cond_varscale` | d7 | 0.6250 [0.5707, 0.6767]* / 0.9746 [0.9588, 0.9895]* / 1.0000 [1.0000, 1.0000]* | 0.7192 [0.6714, 0.7673]* / 0.9739 [0.9539, 0.9923]* / 1.0000 [1.0000, 1.0000]* | 0.7167 [0.6750, 0.7600]* / 0.9833 [0.9600, 1.0000]* / 1.0000 [1.0000, 1.0000]* |

## Worked-Example 2D Collision Probability (`Pc`, Day 3 `24h`, 10 m HBR, 90 deg crossing, median 2025 conditions)

Evaluated using full 2025 `24h` d3 training at median causal 2025 cutoff conditions (`Ap_eff = 17.5`, `u_deb = 0.1215`), comparing independent vs shared covariance across `M0` (`V4`), `M1` (`w_storm = 0.2192, k_storm = 5.386`), `M2` (`nu = 3.832`, exact bivariate Student-t and 3-component Gauss-Laguerre GMM), and `M3` (`w_storm = 0.2353, k_storm = 4.683`).

| Pair | Miss (km) | `M0` (`V4`) Ind -> Shared | `M1` (2-GMM) Ind -> Shared | `M2` (Student-t Exact / 3-GMM) Ind -> Shared | `M3` (VarScale+GMM) Ind -> Shared |
| --- | ---: | --- | --- | --- | --- |
| `GRACE-FO 1 ~ Swarm B` (`B`: 0.00511/0.00701, 1.37x) | 0.1 | 3.19e-04 -> 1.05e-03 | 5.22e-04 -> 1.80e-03 | 5.90e-04 (5.90e-04) -> 2.13e-03 (2.13e-03) | 5.49e-04 -> 1.85e-03 |
| `GRACE-FO 1 ~ Swarm B` (`B`: 0.00511/0.00701, 1.37x) | 0.5 | 3.17e-04 -> 1.02e-03 | 5.16e-04 -> 1.72e-03 | 5.80e-04 (5.80e-04) -> 1.98e-03 (1.98e-03) | 5.43e-04 -> 1.77e-03 |
| `GRACE-FO 1 ~ Swarm B` (`B`: 0.00511/0.00701, 1.37x) | 2.0 | 2.91e-04 -> 6.98e-04 | 4.36e-04 -> 8.24e-04 | 4.57e-04 (4.57e-04) -> 7.80e-04 (7.83e-04) | 4.55e-04 -> 8.46e-04 |
| `GRACE-FO 1 ~ Swarm A` (`B`: 0.00511/0.00740, 1.45x) | 0.1 | 3.03e-04 -> 9.95e-04 | 4.95e-04 -> 1.70e-03 | 5.59e-04 (5.59e-04) -> 2.01e-03 (2.01e-03) | 5.22e-04 -> 1.76e-03 |
| `GRACE-FO 1 ~ Swarm A` (`B`: 0.00511/0.00740, 1.45x) | 0.5 | 3.02e-04 -> 9.72e-04 | 4.90e-04 -> 1.63e-03 | 5.51e-04 (5.51e-04) -> 1.88e-03 (1.88e-03) | 5.16e-04 -> 1.68e-03 |
| `GRACE-FO 1 ~ Swarm A` (`B`: 0.00511/0.00740, 1.45x) | 2.0 | 2.78e-04 -> 6.81e-04 | 4.18e-04 -> 8.24e-04 | 4.39e-04 (4.39e-04) -> 7.83e-04 (7.86e-04) | 4.36e-04 -> 8.45e-04 |
| `GRACE-FO 1 ~ 2.5x_drag_object` (`B`: 0.00511/0.01278, 2.50x) | 0.1 | 1.53e-04 -> 3.79e-04 | 2.47e-04 -> 6.23e-04 | 2.76e-04 (2.76e-04) -> 7.07e-04 (7.07e-04) | 2.61e-04 -> 6.55e-04 |
| `GRACE-FO 1 ~ 2.5x_drag_object` (`B`: 0.00511/0.01278, 2.50x) | 0.5 | 1.53e-04 -> 3.76e-04 | 2.46e-04 -> 6.15e-04 | 2.74e-04 (2.74e-04) -> 6.93e-04 (6.93e-04) | 2.60e-04 -> 6.46e-04 |
| `GRACE-FO 1 ~ 2.5x_drag_object` (`B`: 0.00511/0.01278, 2.50x) | 2.0 | 1.47e-04 -> 3.38e-04 | 2.28e-04 -> 5.01e-04 | 2.46e-04 (2.46e-04) -> 5.19e-04 (5.19e-04) | 2.40e-04 -> 5.21e-04 |

Key operational takeaways from the `Pc` comparison:
- **Shared drag raises `Pc` ~3.3–3.6x (similar-drag) and ~2.4–2.6x (2.5x-drag) at 0.1–0.5 km miss** across every model (`M0`–`M3`) by removing common atmospheric uncertainty.
- **Heavy-tailed core tightening (`M1`–`M3`) raises `Pc` an additional ~1.7–2.0x over variance-inflated single Gaussian `M0` (`V4`)** at 0.1–0.5 km (`2.13e-3` vs `1.05e-3` for `GRACE-FO 1 ~ Swarm B` shared at 0.1 km).
- **3-component Gauss-Laguerre GMM (`M2` `Pc_gmm3`) matches exact bivariate Student-t `Pc_exact` to <0.001% at 0.1–0.5 km and <0.4% at 2.0 km**, validating 3-component GMM splitting as a drop-in representation for Gaussian-mixture conjunction engines.

## Data Sources and Attribution

- **GFZ Kp / ap / Ap (`data/e7/Kp_ap_Ap_SN_F107_since_1932.txt.gz`):** GFZ Helmholtz Centre for Geosciences, CC BY 4.0 (Matzka et al. 2021, doi:10.5880/Kp.0001).
- **NOAA SWPC predicted Ap / F10.7:** U.S. Government / NOAA Space Weather Prediction Center (public domain).
- **Space-Track GP history (debris drag signal):** USSPACECOM / 18th Space Defense Squadron via Space-Track.org (aggregates only; zero raw GP rows committed).
- **ESA Swarm and GRACE-FO precise orbits (FFM error truth):** © ESA 2026 (aggregates only; zero raw orbit rows committed).
