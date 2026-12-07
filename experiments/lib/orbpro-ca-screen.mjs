/**
 * Refurbished OrbPro conjunction-assessment integration + SDN-AP bulk sampler.
 *
 * Mirrors `@orbpro/integration/conjunction-assessment` (OrbPro#263 / #267):
 * - Zero-copy Float64Array FlatBuffer packing (`writeFloat64VectorFast`, `encodeSampledScreeningIndex`)
 * - Resident `prepare_sample_screening_index` + exact 3D spatial-hash sieve (`screen_window`)
 * - Full-slice windows (`maxSliceDays: 1`, `outputStreamCap: 0`) and memory-budgeted batching
 * - Bulk TEME sampling from `propagator/sdn-ap` (`load_epochs_open`/`part`/`close` + `sdnap_epochs_at`)
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

const STATE_STRIDE = 6;
const DEFAULT_STEP_SECONDS = 60;
const DEFAULT_GUARD_BAND_SECONDS = 300;
const DEFAULT_BATCH_BUDGET_BYTES = 64 * 1024 * 1024;
const IS_LITTLE_ENDIAN = new Uint8Array(new Uint16Array([1]).buffer)[0] === 1;

export const sha256Bytes = (bytes) =>
  crypto.createHash("sha256").update(bytes).digest("hex");

export const sha256File = (filePath) =>
  sha256Bytes(fs.readFileSync(filePath));

export const typeRef = (code) => ({
  schemaName: `${code}.fbs`,
  fileIdentifier: `$${code}`,
  rootTypeName: code,
  wireFormat: "flatbuffer",
});

/** Load FlatBuffers, SDS CQR/OMM, and SDK harness from modules or experiments tree. */
export async function loadRuntimeDeps(modulesRoot) {
  const candidates = [
    path.join(modulesRoot, "analysis/conjunction-assessment/package.json"),
    path.join(modulesRoot, "propagator/sdn-ap/package.json"),
    path.resolve(import.meta.dirname, "../../package.json"),
  ].filter((p) => fs.existsSync(p));
  const reqs = candidates.map((p) => createRequire(p));
  const imp = async (spec) => {
    for (const r of reqs) {
      try {
        return await import(pathToFileURL(r.resolve(spec)).href);
      } catch {
        /* try next */
      }
    }
    throw new Error(`Cannot resolve dependency "${spec}" from ${modulesRoot}`);
  };
  const fb = await imp("flatbuffers");
  const sdkBrowser = await imp("space-data-module-sdk/host/browser-module");
  const CQR = await imp("spacedatastandards.org/lib/js/CQR/main.js");
  const OMM = await imp("spacedatastandards.org/lib/js/OMM/main.js");
  return { fb, sdkBrowser, CQR, OMM };
}

/**
 * Write a Float64Array directly into a FlatBuffers Builder vector without
 * boxing into a JavaScript Array. Produces bit-for-bit identical bytes to the
 * generated create*Vector helper on little-endian hosts.
 */
export function writeFloat64VectorFast(builder, values) {
  const count = values.length;
  if (IS_LITTLE_ENDIAN && values instanceof Float64Array && count > 0) {
    builder.startVector(8, count, 8);
    const byteLength = values.byteLength;
    builder.space -= byteLength;
    builder.bb.setPosition(builder.space);
    builder.bb
      .bytes()
      .set(
        new Uint8Array(values.buffer, values.byteOffset, byteLength),
        builder.space,
      );
    return builder.endVector();
  }
  builder.startVector(8, count, 8);
  for (let i = count - 1; i >= 0; i -= 1) {
    builder.addFloat64(values[i]);
  }
  return builder.endVector();
}

function normalizeDeclaredFrame(rawFrame) {
  const key = String(rawFrame ?? "TEME").trim().toUpperCase();
  if (key === "TEME" || key === "TEMEOFDATE") return "TEME";
  if (key === "GCRF" || key === "ICRF" || key === "EME2000" || key === "J2000") {
    return key;
  }
  if (key === "FIXED" || key === "ECEF" || key === "ITRF") return "ECEF";
  throw new Error(`Unsupported reference frame "${rawFrame}".`);
}

function buildRfmTable(builder, CQR, frameName) {
  const normalized = normalizeDeclaredFrame(frameName);
  if (normalized === "ECEF") {
    const wrapper = CQR.CustomFrameWrapper.createCustomFrameWrapper(
      builder,
      CQR.CustomFrame.ECEF,
    );
    CQR.RFM.startRFM(builder);
    CQR.RFM.addReferenceFrameType(builder, CQR.RFMUnion.CustomFrameWrapper);
    CQR.RFM.addReferenceFrame(builder, wrapper);
    return CQR.RFM.endRFM(builder);
  }
  const celestial =
    normalized === "TEME"
      ? CQR.CelestialFrame.TEMEOFDATE
      : CQR.CelestialFrame[normalized];
  const wrapper = CQR.CelestialFrameWrapper.createCelestialFrameWrapper(
    builder,
    celestial,
  );
  CQR.RFM.startRFM(builder);
  CQR.RFM.addReferenceFrameType(builder, CQR.RFMUnion.CelestialFrameWrapper);
  CQR.RFM.addReferenceFrame(builder, wrapper);
  return CQR.RFM.endRFM(builder);
}

function earthEvaluationFrameFor(frameName = "TEME") {
  const normalized = normalizeDeclaredFrame(frameName);
  const axisType = {
    TEME: "TRUE_EQUATOR_MEAN_EQUINOX_OF_DATE",
    GCRF: "ICRF",
    ICRF: "ICRF",
    EME2000: "MEAN_EQUATOR_EQUINOX_J2000",
    J2000: "MEAN_EQUATOR_EQUINOX_J2000",
  }[normalized];
  if (!axisType) {
    throw new Error(`Conjunction evaluation requires an inertial frame; got ${frameName}`);
  }
  return {
    NAME: normalized,
    AXIS_TYPE: axisType,
    ORIGIN: { KIND: "CELESTIAL_BODY", CELESTIAL_BODY_ID: 399 },
  };
}

/**
 * Encode a canonical `$CQR` `INDEX_REQUEST` (`SAMPLED_STATES`, `EXACT_ONLY`).
 * Uses zero-copy `writeFloat64VectorFast` by default (`boxed: false`), or
 * legacy `Array.from` boxing (`boxed: true`) for before/after comparison.
 */
export function encodeSampledScreeningIndex(deps, options = {}) {
  const { fb, CQR } = deps;
  const {
    instance = {},
    sources = [],
    primarySourceHandles = [],
    refinementMode = "EXACT_ONLY",
    indexContent = "SAMPLED_STATES",
    boxed = false,
  } = options;

  let stateBytes = 0;
  for (const src of sources) {
    stateBytes += src.values.byteLength;
  }
  const sizeHint = boxed
    ? 1024
    : stateBytes + sources.length * 512 + primarySourceHandles.length * 8 + 2048;

  const builder = new fb.Builder(sizeHint);
  const centerEarth = builder.createSharedString("EARTH");
  const hermite = builder.createSharedString("HERMITE");
  const sourceOffsets = new Int32Array(sources.length);

  for (let i = 0; i < sources.length; i += 1) {
    const src = sources[i];
    const startTimeOffset = builder.createSharedString(src.startIso);
    const rfmOffset = buildRfmTable(builder, CQR, src.referenceFrame ?? "TEME");
    const dataOffset = boxed
      ? CQR.ephemerisDataBlock.createEphemerisDataVector(
          builder,
          Array.from(src.values),
        )
      : writeFloat64VectorFast(builder, src.values);

    CQR.ephemerisDataBlock.startephemerisDataBlock(builder);
    CQR.ephemerisDataBlock.addCenterName(builder, centerEarth);
    CQR.ephemerisDataBlock.addCenterNaifId(builder, 399);
    CQR.ephemerisDataBlock.addReferenceFrame(builder, rfmOffset);
    CQR.ephemerisDataBlock.addTimeSystem(builder, CQR.timingStandard.UTC);
    CQR.ephemerisDataBlock.addStartTime(builder, startTimeOffset);
    CQR.ephemerisDataBlock.addInterpolation(builder, hermite);
    CQR.ephemerisDataBlock.addInterpolationDegree(builder, 3);
    CQR.ephemerisDataBlock.addStepSize(builder, src.stepSeconds ?? DEFAULT_STEP_SECONDS);
    CQR.ephemerisDataBlock.addStateVectorSize(builder, STATE_STRIDE);
    CQR.ephemerisDataBlock.addEphemerisData(builder, dataOffset);
    const blockOffset = CQR.ephemerisDataBlock.endephemerisDataBlock(builder);

    const blocksOffset = CQR.OEM.createEphemerisDataBlockVector(builder, [blockOffset]);
    CQR.OEM.startOEM(builder);
    CQR.OEM.addEphemerisDataBlock(builder, blocksOffset);
    const oemOffset = CQR.OEM.endOEM(builder);

    const oid = src.objectId ? builder.createString(String(src.objectId)) : 0;
    const onm = src.objectName ? builder.createString(String(src.objectName)) : 0;
    CQR.CQRObjectSource.startCQRObjectSource(builder);
    if (oid) CQR.CQRObjectSource.addObjectId(builder, oid);
    if (onm) CQR.CQRObjectSource.addObjectName(builder, onm);
    CQR.CQRObjectSource.addNoradCatalogId(builder, Number(src.noradCatId ?? 0));
    CQR.CQRObjectSource.addSourceHandle(builder, Number(src.sourceHandle ?? 0));
    CQR.CQRObjectSource.addEphemeris(builder, oemOffset);
    sourceOffsets[i] = CQR.CQRObjectSource.endCQRObjectSource(builder);
  }

  CQR.CQRIndexRequest.startSourcesVector(builder, sourceOffsets.length);
  for (let i = sourceOffsets.length - 1; i >= 0; i -= 1) {
    builder.addOffset(sourceOffsets[i]);
  }
  const sourcesVec = builder.endVector();

  const primaryHandlesOffset =
    primarySourceHandles.length > 0
      ? CQR.CQRIndexRequest.createPrimarySourceHandlesVector(
          builder,
          primarySourceHandles,
        )
      : 0;

  const prwOffset = CQR.PRWInstance.createPRWInstance(
    builder,
    builder.createSharedString(String(instance.MODULE_ID ?? "conjunction-assessment")),
    builder.createSharedString(String(instance.INSTANCE_ID ?? "orbpro-sampled")),
    BigInt(instance.GENERATION ?? 1),
  );

  const contentEnum =
    typeof indexContent === "number"
      ? indexContent
      : CQR.cqrIndexRepresentation[indexContent];
  const refinementEnum =
    typeof refinementMode === "number"
      ? refinementMode
      : CQR.cqrRefinementStrategy[refinementMode];

  CQR.CQRIndexRequest.startCQRIndexRequest(builder);
  CQR.CQRIndexRequest.addInstance(builder, prwOffset);
  CQR.CQRIndexRequest.addIndexContent(builder, contentEnum);
  CQR.CQRIndexRequest.addRefinementMode(builder, refinementEnum);
  if (primaryHandlesOffset) {
    CQR.CQRIndexRequest.addPrimarySourceHandles(builder, primaryHandlesOffset);
  }
  CQR.CQRIndexRequest.addSources(builder, sourcesVec);
  const indexReqOffset = CQR.CQRIndexRequest.endCQRIndexRequest(builder);

  CQR.CQR.startCQR(builder);
  CQR.CQR.addIndexRequest(builder, indexReqOffset);
  CQR.CQR.finishCQRBuffer(builder, CQR.CQR.endCQR(builder));
  return builder.asUint8Array();
}

/** Encode an OMM JSON row (CelesTrak GP/SupGP or synthetic) into `$OMM` bytes. */
export function encodeOmmRow(deps, row, prefixed = true) {
  const { fb, OMM } = deps;
  const epochRaw = String(row.EPOCH || "").replace(" ", "T").replace(/Z$/, "");
  const createdRaw = row.CREATION_DATE
    ? String(row.CREATION_DATE).replace(" ", "T").replace(/Z$/, "")
    : epochRaw;
  const omm = Object.assign(new OMM.OMMT(), {
    CCSDS_OMM_VERS: Number(row.CCSDS_OMM_VERS) || 3,
    CREATION_DATE: createdRaw,
    ORIGINATOR: String(row.ORIGINATOR || (row.DATA_SOURCE ? `CELESTRAK-${row.DATA_SOURCE}` : "CELESTRAK")),
    OBJECT_NAME: String(row.OBJECT_NAME || `SAT-${row.NORAD_CAT_ID}`),
    OBJECT_ID: String(row.OBJECT_ID || String(row.NORAD_CAT_ID)),
    CENTER_NAME: "EARTH",
    EPOCH: epochRaw,
    MEAN_MOTION: Number(row.MEAN_MOTION),
    ECCENTRICITY: Number(row.ECCENTRICITY),
    INCLINATION: Number(row.INCLINATION),
    RA_OF_ASC_NODE: Number(row.RA_OF_ASC_NODE),
    ARG_OF_PERICENTER: Number(row.ARG_OF_PERICENTER),
    MEAN_ANOMALY: Number(row.MEAN_ANOMALY),
    EPHEMERIS_TYPE: Number(row.EPHEMERIS_TYPE) || 0,
    CLASSIFICATION_TYPE: String(row.CLASSIFICATION_TYPE || "U"),
    NORAD_CAT_ID: Number(row.NORAD_CAT_ID) >>> 0,
    ELEMENT_SET_NO: Number(row.ELEMENT_SET_NO) || 999,
    REV_AT_EPOCH: Number(row.REV_AT_EPOCH) || 0,
    BSTAR: Number(row.BSTAR) || 0,
    MEAN_MOTION_DOT: Number(row.MEAN_MOTION_DOT) || 0,
    MEAN_MOTION_DDOT: Number(row.MEAN_MOTION_DDOT) || 0,
  });
  const b = new fb.Builder(1024);
  if (prefixed) b.finishSizePrefixed(omm.pack(b), "$OMM");
  else b.finish(omm.pack(b), "$OMM");
  return Buffer.from(b.asUint8Array());
}

/**
 * Create a conjunction-assessment plugin runtime matching `@orbpro/integration/conjunction-assessment`'s
 * `screenWindow` / `destroyScreeningIndex` / `streamInvoke` surface (`outputStreamCap: 0`).
 */
export async function createOrbProCaPlugin(deps, { wasmPath, manifestPath, maxThreads = 1 } = {}) {
  const { fb, sdkBrowser, CQR } = deps;
  const wasmBytes = fs.readFileSync(wasmPath);
  const wasmSha256 = sha256Bytes(wasmBytes);
  const manifest = manifestPath && fs.existsSync(manifestPath)
    ? JSON.parse(fs.readFileSync(manifestPath, "utf8"))
    : undefined;
  const harness = await sdkBrowser.createBrowserModuleHarness({
    wasmSource: wasmBytes,
    manifest,
    surface: "direct",
    enableBrowserWasiThreads: maxThreads > 1,
    maxThreads,
  });

  const decodeCqr = (bytes) =>
    CQR.CQR.getRootAsCQR(new fb.ByteBuffer(bytes)).unpack();

  const encodeCqrRequest = (obj) => {
    const b = new fb.Builder(1024);
    const cqr = new CQR.CQRT();
    if (obj.WINDOW_REQUEST) {
      const wr = obj.WINDOW_REQUEST;
      const c = wr.CONTROLS;
      const ef = wr.EVALUATION_FRAME;
      cqr.WINDOW_REQUEST = new CQR.CQRWindowRequestT(
        new CQR.PRWInstanceT(
          wr.INSTANCE.MODULE_ID,
          wr.INSTANCE.INSTANCE_ID,
          BigInt(wr.INSTANCE.GENERATION ?? 1),
        ),
        wr.SCREENING_INDEX_HANDLE,
        new CQR.CQRScreeningControlsT(
          new CQR.TIMInstantT(
            CQR.timingStandard[c.START_EPOCH.TIME_SYSTEM ?? "UTC"],
            CQR.timEpochRepresentation[c.START_EPOCH.EPOCH_FORMAT ?? "JULIAN_DATE"],
            c.START_EPOCH.JULIAN_DATE,
          ),
          c.DURATION_SECONDS,
          c.THRESHOLD_M,
          c.REQUESTED_WORKERS,
          c.COARSE_STEP_SECONDS,
          c.REFINEMENT_TOLERANCE_SECONDS,
          c.COMBINED_RADIUS_M,
          CQR.cqrProbabilityAlgorithm[c.ALGORITHM ?? "FOSTER"],
        ),
        new CQR.RFMCoordinateSystemT(
          ef.NAME,
          CQR.rfmAxisType[ef.AXIS_TYPE],
          new CQR.RFMOriginT(
            CQR.rfmOriginKind[ef.ORIGIN?.KIND ?? "CELESTIAL_BODY"],
            ef.ORIGIN?.CELESTIAL_BODY_ID ?? 399,
          ),
        ),
      );
    } else if (obj.DESTROY_REQUEST) {
      const dr = obj.DESTROY_REQUEST;
      cqr.DESTROY_REQUEST = new CQR.CQRDestroyRequestT(
        new CQR.PRWInstanceT(
          dr.INSTANCE.MODULE_ID,
          dr.INSTANCE.INSTANCE_ID,
          BigInt(dr.INSTANCE.GENERATION ?? 1),
        ),
        dr.SCREENING_INDEX_HANDLE,
      );
    }
    CQR.CQR.finishCQRBuffer(b, cqr.pack(b));
    return b.asUint8Array();
  };

  let frameId = 1n;
  const streamInvoke = (req) => harness.invoke(req);

  const screenWindow = async (request) => {
    const payload = encodeCqrRequest({ WINDOW_REQUEST: request });
    const inputs = [{ portId: "request", payload, typeRef: typeRef("CQR"), frameId: frameId++ }];
    const EVENTS = [];
    let final = null;
    for (;;) {
      const response = await streamInvoke({
        methodId: "screen_window",
        inputs,
        outputStreamCap: 0,
      });
      if (response.statusCode !== 0) {
        throw new Error(response.errorMessage || response.errorCode || "screen_window failed");
      }
      for (const out of response.outputs) {
        if (out.portId !== "result") continue;
        const chunk = decodeCqr(out.payload).CATALOG_RESULT;
        if (!chunk) throw new Error("Missing CATALOG_RESULT chunk from screen_window");
        EVENTS.push(...(chunk.EVENTS ?? []));
        final = chunk;
      }
      if (!response.yielded && Number(response.backlogRemaining ?? 0) === 0) break;
      if (!response.outputs.length) {
        throw new Error("Conjunction continuation made no progress.");
      }
    }
    return { ...(final ?? {}), EVENTS };
  };

  const destroyScreeningIndex = async (request) => {
    const payload = encodeCqrRequest({ DESTROY_REQUEST: request });
    const response = await streamInvoke({
      methodId: "destroy_screening_index",
      inputs: [
        { portId: "request", payload, typeRef: typeRef("CQR"), frameId: frameId++ },
      ],
      outputStreamCap: 0,
    });
    if (response.statusCode !== 0) {
      throw new Error(response.errorMessage || response.errorCode || "destroy_screening_index failed");
    }
  };

  return {
    manifest,
    wasmSha256,
    decodeCqr,
    streamInvoke,
    screenWindow,
    destroyScreeningIndex,
    destroy: () => harness.destroy(),
  };
}

function eventDedupKey(event) {
  const a = String(event?.PRIMARY_ID ?? "");
  const b = String(event?.SECONDARY_ID ?? "");
  const [low, high] = a <= b ? [a, b] : [b, a];
  const tcaMs = Math.round(
    (Number(event?.TCA?.JULIAN_DATE ?? 0) - 2440587.5) * 86400000,
  );
  return `${low}:${high}:${Math.round(tcaMs / 1000)}`;
}

let sampledGeneration = 0;

/**
 * Generalized high-throughput OrbPro sampled-catalog conjunction screener
 * matching `@orbpro/integration/conjunction-assessment` (`screenSampledCatalog`).
 */
export async function screenSampledCatalog(deps, plugin, options = {}) {
  const {
    sources = [],
    primarySourceHandles = [],
    startJd,
    durationDays,
    thresholdKm = 5,
    coarseStepSec = DEFAULT_STEP_SECONDS,
    fineTolSec = 0.001,
    combinedRadiusM = 10,
    workerCount = 1,
    maxSliceDays = 1,
    batchBudgetBytes = DEFAULT_BATCH_BUDGET_BYTES,
    boxed = false,
    instance,
  } = options;

  const started = performance.now();
  const evalFrame = earthEvaluationFrameFor(sources[0]?.referenceFrame ?? "TEME");
  const sliceDays = Math.max(1 / 48, Number(maxSliceDays) || 1);
  const overlapDays = coarseStepSec / 86400;
  const totalEndJd = startJd + durationDays;
  const timeSlices = [];
  if (durationDays <= sliceDays) {
    timeSlices.push({ startJd, durationDays });
  } else {
    for (let cursor = startJd; cursor < totalEndJd - 1e-12; cursor += sliceDays) {
      const nominalEnd = Math.min(totalEndJd, cursor + sliceDays);
      const sliceEnd =
        nominalEnd < totalEndJd
          ? Math.min(totalEndJd, nominalEnd + overlapDays)
          : nominalEnd;
      timeSlices.push({ startJd: cursor, durationDays: sliceEnd - cursor });
    }
  }

  const primarySet = new Set(primarySourceHandles.map(Number));
  const primaries = primarySet.size > 0
    ? sources.filter((s) => primarySet.has(s.sourceHandle))
    : [];
  const secondaries = primarySet.size > 0
    ? sources.filter((s) => !primarySet.has(s.sourceHandle))
    : sources;
  const avgBytesPerSource = Math.max(
    1024,
    sources.reduce((acc, s) => acc + s.values.byteLength + 1024, 0) / Math.max(1, sources.length),
  );
  const maxBatchSources = Math.max(
    2,
    Math.floor(Math.max(1024 * 1024, batchBudgetBytes) / avgBytesPerSource),
  );

  const batches = [];
  if (primaries.length > 0) {
    const pCap = Math.max(1, Math.floor(maxBatchSources / 2));
    const sCap = Math.max(1, maxBatchSources - Math.min(primaries.length, pCap));
    for (let p = 0; p < primaries.length; p += pCap) {
      const pSlice = primaries.slice(p, p + pCap);
      const pHandles = pSlice.map((s) => s.sourceHandle);
      for (let s = 0; s < secondaries.length; s += sCap) {
        batches.push({ sources: [...pSlice, ...secondaries.slice(s, s + sCap)], primaryHandles: pHandles });
      }
      if (secondaries.length === 0 && pSlice.length >= 2) {
        batches.push({ sources: pSlice, primaryHandles: pHandles });
      }
    }
  } else if (sources.length <= maxBatchSources) {
    batches.push({ sources, primaryHandles: [] });
  } else {
    const pCap = Math.max(1, Math.floor(maxBatchSources / 2));
    const sCap = Math.max(1, maxBatchSources - pCap);
    for (let p = 0; p < sources.length; p += pCap) {
      const pSlice = sources.slice(p, p + pCap);
      const pHandles = pSlice.map((s) => s.sourceHandle);
      const rest = sources.slice(p + pCap);
      if (rest.length === 0) {
        if (pSlice.length >= 2) batches.push({ sources: pSlice, primaryHandles: [] });
        continue;
      }
      for (let s = 0; s < rest.length; s += sCap) {
        batches.push({ sources: [...pSlice, ...rest.slice(s, s + sCap)], primaryHandles: pHandles });
      }
    }
  }

  const deduped = new Map();
  const stats = {
    TOTAL_OBJECTS: sources.length,
    PAIRS_SCREENED: 0,
    PAIRS_PREFILTERED: 0,
    KD_TREE_CANDIDATES: 0,
    TCA_REFINED: 0,
    CONJUNCTIONS_FOUND: 0,
    PROPAGATIONS: 0,
    FAILED_PAIRS: 0,
  };
  let encodeMs = 0;
  let prepareMs = 0;
  let screenMs = 0;
  let destroyMs = 0;

  for (const batch of batches) {
    const prwInstance = {
      MODULE_ID: instance?.MODULE_ID ?? "conjunction-assessment",
      INSTANCE_ID: instance?.INSTANCE_ID ?? "orbpro-sampled",
      GENERATION: BigInt(++sampledGeneration),
    };
    const tEnc0 = performance.now();
    const indexBytes = encodeSampledScreeningIndex(deps, {
      instance: prwInstance,
      sources: batch.sources,
      primarySourceHandles: batch.primaryHandles,
      boxed,
    });
    const tEnc1 = performance.now();
    encodeMs += tEnc1 - tEnc0;

    const tPrep0 = performance.now();
    const prepResponse = await plugin.streamInvoke({
      methodId: "prepare_sample_screening_index",
      inputs: [
        {
          portId: "request",
          payload: indexBytes,
          typeRef: typeRef("CQR"),
          frameId: BigInt(sampledGeneration),
        },
      ],
      outputStreamCap: 1,
    });
    const tPrep1 = performance.now();
    prepareMs += tPrep1 - tPrep0;

    if (prepResponse.statusCode !== 0) {
      throw new Error(
        prepResponse.errorMessage ||
          prepResponse.errorCode ||
          "prepare_sample_screening_index failed",
      );
    }
    const prepared = plugin.decodeCqr(prepResponse.outputs[0].payload).INDEX_RESULT;
    const handle = Number(prepared?.SCREENING_INDEX_HANDLE ?? 0);
    if (!(handle > 0)) {
      throw new Error("prepare_sample_screening_index returned no handle");
    }

    try {
      const tScr0 = performance.now();
      for (let sliceIndex = 0; sliceIndex < timeSlices.length; sliceIndex += 1) {
        const slice = timeSlices[sliceIndex];
        const windowResult = await plugin.screenWindow({
          INSTANCE: prwInstance,
          SCREENING_INDEX_HANDLE: handle,
          CONTROLS: {
            START_EPOCH: {
              TIME_SYSTEM: "UTC",
              EPOCH_FORMAT: "JULIAN_DATE",
              JULIAN_DATE: slice.startJd,
            },
            DURATION_SECONDS: slice.durationDays * 86400,
            THRESHOLD_M: thresholdKm * 1000,
            REQUESTED_WORKERS: workerCount,
            COARSE_STEP_SECONDS: coarseStepSec,
            REFINEMENT_TOLERANCE_SECONDS: fineTolSec,
            COMBINED_RADIUS_M: combinedRadiusM,
            ALGORITHM: "FOSTER",
          },
          EVALUATION_FRAME: evalFrame,
        });
        if (sliceIndex === 0) {
          stats.PAIRS_SCREENED += Number(windowResult.STATISTICS?.PAIRS_SCREENED ?? 0);
        }
        stats.PAIRS_PREFILTERED += Number(windowResult.STATISTICS?.PAIRS_PREFILTERED ?? 0);
        stats.KD_TREE_CANDIDATES += Number(windowResult.STATISTICS?.KD_TREE_CANDIDATES ?? 0);
        stats.TCA_REFINED += Number(windowResult.STATISTICS?.TCA_REFINED ?? 0);
        stats.PROPAGATIONS += Number(windowResult.STATISTICS?.PROPAGATIONS ?? 0);
        stats.FAILED_PAIRS += Number(windowResult.STATISTICS?.FAILED_PAIRS ?? 0);
        for (const event of windowResult.EVENTS ?? []) {
          const key = eventDedupKey(event);
          const prev = deduped.get(key);
          if (!prev || Number(event.MISS_DISTANCE_M) < Number(prev.MISS_DISTANCE_M)) {
            deduped.set(key, event);
          }
        }
      }
      screenMs += performance.now() - tScr0;
    } finally {
      const tDst0 = performance.now();
      await plugin.destroyScreeningIndex({
        INSTANCE: prwInstance,
        SCREENING_INDEX_HANDLE: handle,
      });
      destroyMs += performance.now() - tDst0;
    }
  }

  const events = [...deduped.values()].sort(
    (a, b) => Number(a.TCA?.JULIAN_DATE ?? 0) - Number(b.TCA?.JULIAN_DATE ?? 0),
  );
  stats.CONJUNCTIONS_FOUND = events.length;
  return {
    EVENTS: events,
    STATISTICS: stats,
    sliceCount: timeSlices.length,
    batchCount: batches.length,
    timings: { encodeMs, prepareMs, screenMs, destroyMs },
    elapsedMs: performance.now() - started,
  };
}

/**
 * Propagate and sample a catalog of `$OMM` rows through `propagator/sdn-ap`
 * (`ingest_omm` -> `load_epochs_open`/`part`/`close` -> `sdnap_epochs_at`)
 * into padded uniform-grid `Float64Array` tracks in TEME km and km/s.
 */
export async function sampleSdnApCatalog(deps, options) {
  const {
    apWasmPath,
    rows,
    startMs,
    durationDays,
    stepSeconds = DEFAULT_STEP_SECONDS,
    guardBandSeconds = DEFAULT_GUARD_BAND_SECONDS,
  } = options;
  const { sdkBrowser } = deps;
  const apWasm = fs.readFileSync(apWasmPath);
  const apWasmSha256 = sha256Bytes(apWasm);
  const padStartMs = Math.floor((startMs - guardBandSeconds * 1000) / 1000) * 1000;
  const paddedDurationSec = (durationDays + (2 * guardBandSeconds) / 86400) * 86400;
  const count = Math.ceil((paddedDurationSec + 1) / stepSeconds) + 1;
  const startIso = new Date(padStartMs).toISOString();

  const frames = rows.map((r) => encodeOmmRow(deps, r, true));
  const t0 = performance.now();
  const apH = await sdkBrowser.createBrowserModuleHarness({
    wasmSource: apWasm,
    surface: "direct",
    enableBrowserWasiThreads: false,
  });

  const ocms = [];
  for (let i = 0; i < frames.length; i += 500) {
    const ing = await apH.invoke({
      methodId: "ingest_omm",
      inputs: [
        {
          portId: "omm",
          typeRef: typeRef("OMM"),
          payload: new Uint8Array(Buffer.concat(frames.slice(i, i + 500))),
        },
      ],
    });
    if (ing.statusCode !== 0) throw new Error(`ingest_omm failed: ${ing.errorMessage}`);
    for (const out of ing.outputs) {
      const buf = Buffer.from(out.payload);
      const prefixed = buf.length >= 8 && buf.readUInt32LE(0) + 4 === buf.length;
      if (prefixed) {
        ocms.push(buf);
      } else {
        const len = Buffer.allocUnsafe(4);
        len.writeUInt32LE(buf.length, 0);
        ocms.push(Buffer.concat([len, buf]));
      }
    }
  }

  await apH.invoke({ methodId: "load_epochs_open", inputs: [] });
  for (let i = 0; i < ocms.length; i += 128) {
    const part = await apH.invoke({
      methodId: "load_epochs_part",
      inputs: [
        {
          portId: "ocm",
          typeRef: typeRef("OCM"),
          payload: new Uint8Array(Buffer.concat(ocms.slice(i, i + 128))),
        },
      ],
    });
    if (part.statusCode !== 0) throw new Error(`load_epochs_part failed: ${part.errorMessage}`);
  }
  await apH.invoke({ methodId: "load_epochs_close", inputs: [] });

  const x = apH.instance.exports;
  const nObj = x.sdnap_epochs_count();
  const outPtr = x.sdnap_alloc(6 * nObj * 8);
  const stPtr = x.sdnap_alloc(nObj * 4);
  const tracks = Array.from({ length: nObj }, () => new Float64Array(count * 6));
  const valid = new Uint8Array(nObj).fill(1);

  for (let s = 0; s < count; s += 1) {
    const jd = (padStartMs + s * stepSeconds * 1000) / 86400000 + 2440587.5;
    const jw = Math.floor(jd);
    const jf = jd - jw;
    const rc = x.sdnap_epochs_at(jw, jf, 0, nObj, 0, outPtr, stPtr, 0);
    if (rc !== 0) throw new Error(`sdnap_epochs_at rc=${rc}`);
    const st = new Int32Array(apH.memory.buffer, stPtr, nObj);
    const sv = new Float64Array(apH.memory.buffer, outPtr, 6 * nObj);
    for (let i = 0; i < nObj; i += 1) {
      if (!valid[i]) continue;
      if (st[i] !== 0) {
        valid[i] = 0;
        continue;
      }
      const dst = tracks[i];
      const base = s * 6;
      dst[base] = sv[i];
      dst[base + 1] = sv[nObj + i];
      dst[base + 2] = sv[2 * nObj + i];
      dst[base + 3] = sv[3 * nObj + i];
      dst[base + 4] = sv[4 * nObj + i];
      dst[base + 5] = sv[5 * nObj + i];
    }
  }
  await apH.destroy();
  const propMs = performance.now() - t0;

  const sources = [];
  for (let i = 0; i < nObj; i += 1) {
    if (!valid[i]) continue;
    const r = rows[i];
    sources.push({
      objectId: String(r.OBJECT_ID || r.NORAD_CAT_ID),
      objectName: String(r.OBJECT_NAME || ""),
      noradCatId: Number(r.NORAD_CAT_ID),
      sourceHandle: i + 1,
      startIso,
      stepSeconds,
      values: tracks[i],
      referenceFrame: "TEME",
    });
  }

  return {
    sources,
    validCount: sources.length,
    totalCount: nObj,
    propMs,
    apWasmSha256,
  };
}
