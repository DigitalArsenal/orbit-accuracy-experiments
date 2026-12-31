/* The WebAssembly build's exports: a fixed input and output buffer and a call for n rows. */
#include "calibrator_model.h"
#define ROWS 1000
static double in[ROWS * SDNAP_CAL_INPUTS], out[ROWS * SDNAP_CAL_OUTPUTS];
double *cal_in(void) { return in; }
double *cal_out(void) { return out; }
int cal_run(int n) { int bad = 0; for (int i = 0; i < n && i < ROWS; ++i) bad += sdnap_calibrate(in + i * SDNAP_CAL_INPUTS, out + i * SDNAP_CAL_OUTPUTS) != 0; return bad; }
#ifdef NATIVE
#include <stdio.h>
int main(void) { int n = (int)fread(in, sizeof(double) * SDNAP_CAL_INPUTS, ROWS, stdin); if (cal_run(n)) return 1; return fwrite(out, sizeof(double) * SDNAP_CAL_OUTPUTS, (size_t)n, stdout) == (size_t)n ? 0 : 1; }
#endif
