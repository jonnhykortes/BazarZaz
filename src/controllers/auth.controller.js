const bcrypt = require("bcrypt");
const path = require("path");
const fs = require("fs");
const Usuario = require("../models/Usuario");
const { validateUserData, validatePassword } = require("../middlewares/validators");

const MAX_INTENTOS = 5;
const COOLDOWN_MS = 3000;
const BLOQUEO_MS = 60000;

// ─── VOICE VERIFICATION ENGINE V2 ───
// MFCC(13) + Δ + ΔΔ (39D) per frame + DTW + pitch autocorrelation + energy + combined scoring
// Multi-sample comparison against all stored voiceDescriptors
const VOICE_THRESHOLD_MAIN = 0.55;   // max combined NORMALIZED score [0,1]
const VOICE_THRESHOLD_MEL = 0.75;    // max normalized melAvg [0,1] (generous gate)
const VOICE_THRESHOLD_PITCH = 0.75;  // max normalized pitch [0,1] (generous gate)
const VOICE_THRESHOLD_ENERGY = 0.80; // max normalized energy [0,1]
const NFFT = 512;
const NUM_MEL_BANDS = 24;
const NUM_MFCC = 13;
const FRAME_MS = 25;
const HOP_MS = 10;
const SR = 5333;
const FRAME_LEN = Math.floor(FRAME_MS / 1000 * SR);
const HOP_LEN = Math.floor(HOP_MS / 1000 * SR);

// ─── VOICE STATS COLLECTOR (adaptive min-max normalization) ───
// Tracks running min/max for each distance metric so we can normalize
// all four components to [0,1] before weighted combination.
const voiceDistStats = {
  mfcc: { min: Infinity, max: -Infinity, count: 0 },
  pitch: { min: Infinity, max: -Infinity, count: 0 },
  energy: { min: Infinity, max: -Infinity, count: 0 },
  melAvg: { min: Infinity, max: -Infinity, count: 0 },
};

function updateDistStats(key, value) {
  const s = voiceDistStats[key];
  s.count++;
  if (value < s.min) s.min = value;
  if (value > s.max) s.max = value;
}

function getStatsSummary() {
  const s = {};
  for (const k of Object.keys(voiceDistStats)) {
    const st = voiceDistStats[k];
    s[k] = { min: st.min === Infinity ? 0 : st.min, max: st.max === -Infinity ? 1 : st.max, count: st.count };
  }
  return s;
}

// Default empirical scale factors used before enough real data is collected
const DEFAULT_SCALES = { mfcc: 5, pitch: 30, energy: 1.5, melAvg: 0.5 };
const MIN_SAMPLES_FOR_STATS = 5;

function normalizeDist(key, rawValue) {
  const s = voiceDistStats[key];
  let norm;
  if (s.count < MIN_SAMPLES_FOR_STATS) {
    // Use empirical defaults before we have real data
    norm = Math.min(rawValue / DEFAULT_SCALES[key], 1);
  } else {
    const range = s.max - s.min;
    if (range < 1e-10) {
      norm = 0;
    } else {
      norm = Math.min(Math.max((rawValue - s.min) / range, 0), 1);
    }
  }
  return norm;
}

// Mel filter bank (cached singleton)
function getMelFilterBank() {
  if (getMelFilterBank.cache) return getMelFilterBank.cache;
  const nfft = NFFT, numFilters = NUM_MEL_BANDS;
  const lowMel = 0, highMel = 2595 * Math.log10(1 + (SR / 2) / 700);
  const melPoints = new Array(numFilters + 2);
  for (let i = 0; i < melPoints.length; i++)
    melPoints[i] = 700 * (Math.pow(10, (lowMel + i * (highMel - lowMel) / (numFilters + 1)) / 2595) - 1);
  const bins = melPoints.map(hz => Math.floor((nfft + 1) * hz / SR));
  const filters = [];
  for (let m = 1; m <= numFilters; m++) {
    const filter = new Float64Array(nfft / 2 + 1);
    const left = bins[m - 1], center = bins[m], right = bins[m + 1];
    for (let k = left; k < center; k++) filter[k] = (k - left) / (center - left);
    for (let k = center; k < right; k++) filter[k] = (right - k) / (right - center);
    filters.push(filter);
  }
  getMelFilterBank.cache = filters;
  return filters;
}

// Radix-2 Cooley-Tukey FFT (in-place)
function fft(re, im) {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [re[i], re[j]] = [re[j], re[i]]; [im[i], im[j]] = [im[j], im[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = 2 * Math.PI / len;
    const wlenRe = Math.cos(ang), wlenIm = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let wRe = 1, wIm = 0;
      for (let j = 0; j < len / 2; j++) {
        const uRe = re[i + j], uIm = im[i + j];
        const vRe = re[i + j + len / 2] * wRe - im[i + j + len / 2] * wIm;
        const vIm = re[i + j + len / 2] * wIm + im[i + j + len / 2] * wRe;
        re[i + j] = uRe + vRe; im[i + j] = uIm + vIm;
        re[i + j + len / 2] = uRe - vRe; im[i + j + len / 2] = uIm - vIm;
        const nwRe = wRe * wlenRe - wIm * wlenIm;
        wIm = wRe * wlenIm + wIm * wlenRe; wRe = nwRe;
      }
    }
  }
}

function hammingWindow(len) {
  const w = new Float64Array(len);
  for (let i = 0; i < len; i++) w[i] = 0.54 - 0.46 * Math.cos(2 * Math.PI * i / (len - 1));
  return w;
}

function preEmphasis(pcm, alpha) {
  if (alpha === undefined) alpha = 0.97;
  const out = new Float64Array(pcm.length);
  out[0] = pcm[0];
  for (let i = 1; i < pcm.length; i++) out[i] = pcm[i] - alpha * pcm[i - 1];
  return out;
}

// Frame-level magnitude spectra array
function frameMagnitudeSpectra(pcm) {
  if (!pcm || pcm.length < FRAME_LEN) return [];
  const numFrames = Math.max(1, Math.floor((pcm.length - FRAME_LEN) / HOP_LEN) + 1);
  const emphasized = preEmphasis(pcm);
  const window = hammingWindow(FRAME_LEN);
  const halfN = NFFT / 2 + 1;
  const spectra = [];
  for (let f = 0; f < numFrames; f++) {
    const offset = f * HOP_LEN;
    const re = new Float64Array(NFFT);
    for (let i = 0; i < FRAME_LEN && offset + i < emphasized.length; i++)
      re[i] = emphasized[offset + i] * window[i];
    const im = new Float64Array(NFFT);
    fft(re, im);
    const mag = new Float64Array(halfN);
    for (let k = 0; k < halfN; k++) mag[k] = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
    spectra.push(mag);
  }
  return spectra;
}

// Extract per-frame MFCC (13 coefficients) from PCM → [numFrames][13]
function extractMFCCPerFrame(pcm) {
  const spectra = frameMagnitudeSpectra(pcm);
  if (spectra.length < 3) return null;
  const filters = getMelFilterBank();
  const halfN = NFFT / 2 + 1;
  // Precompute DCT type-II matrix: 13 × 24
  const dctMat = [];
  for (let n = 0; n < NUM_MFCC; n++) {
    const row = [];
    for (let m = 0; m < NUM_MEL_BANDS; m++)
      row.push(Math.cos(Math.PI / NUM_MEL_BANDS * (m + 0.5) * n));
    dctMat.push(row);
  }
  const mfccs = [];
  for (let f = 0; f < spectra.length; f++) {
    const mag = spectra[f];
    // Mel energies
    const melE = new Float64Array(NUM_MEL_BANDS);
    for (let m = 0; m < NUM_MEL_BANDS; m++) {
      let sum = 0;
      for (let k = 0; k < halfN; k++) sum += mag[k] * filters[m][k];
      melE[m] = Math.log(Math.max(sum, 1e-10));
    }
    // DCT → MFCCs
    const frame = [];
    for (let n = 0; n < NUM_MFCC; n++) {
      let sum = 0;
      for (let m = 0; m < NUM_MEL_BANDS; m++) sum += melE[m] * dctMat[n][m];
      frame.push(sum);
    }
    mfccs.push(frame);
  }
  return mfccs;
}

// Simple delta: first-order frame differences
function computeDeltas(feats) {
  const n = feats.length, d = feats[0].length;
  const deltas = [];
  for (let t = 0; t < n; t++) {
    const row = new Array(d);
    for (let k = 0; k < d; k++) {
      if (t === 0) row[k] = feats[1][k] - feats[0][k];
      else if (t === n - 1) row[k] = feats[n - 1][k] - feats[n - 2][k];
      else row[k] = (feats[t + 1][k] - feats[t - 1][k]) / 2;
    }
    deltas.push(row);
  }
  return deltas;
}

// Concatenate 3 feature views into one 39D vector per frame
function concat39(mfcc, delta, delta2) {
  const n = mfcc.length;
  const out = [];
  for (let t = 0; t < n; t++) {
    out.push(mfcc[t].concat(delta[t]).concat(delta2[t]));
  }
  return out;
}

// Cepstral mean-variance normalization
function cmvn(feats) {
  const n = feats.length, d = feats[0].length;
  const mean = new Array(d).fill(0);
  for (let t = 0; t < n; t++)
    for (let k = 0; k < d; k++) mean[k] += feats[t][k];
  for (let k = 0; k < d; k++) mean[k] /= n;
  const std = new Array(d).fill(0);
  for (let t = 0; t < n; t++)
    for (let k = 0; k < d; k++) std[k] += (feats[t][k] - mean[k]) ** 2;
  for (let k = 0; k < d; k++) std[k] = Math.sqrt(std[k] / n) || 1;
  const norm = [];
  for (let t = 0; t < n; t++) {
    const row = new Array(d);
    for (let k = 0; k < d; k++) row[k] = (feats[t][k] - mean[k]) / std[k];
    norm.push(row);
  }
  return norm;
}

// Extract full 39D feature sequence from PCM → [numFrames][39]
function extractFullFeatures(pcm) {
  const mfcc = extractMFCCPerFrame(pcm);
  if (!mfcc || mfcc.length < 3) return null;
  const delta = computeDeltas(mfcc);
  const delta2 = computeDeltas(delta);
  return cmvn(concat39(mfcc, delta, delta2));
}

// Extract pitch contour via normalized autocorrelation (70-400 Hz)
function extractPitchPerFrame(pcm) {
  const emphasized = preEmphasis(pcm);
  const numFrames = Math.max(1, Math.floor((pcm.length - FRAME_LEN) / HOP_LEN) + 1);
  const minLag = Math.floor(SR / 400);
  const maxLag = Math.ceil(SR / 70);
  const pitches = [];
  for (let f = 0; f < numFrames; f++) {
    const offset = f * HOP_LEN;
    let energy = 0;
    for (let i = 0; i < FRAME_LEN && offset + i < emphasized.length; i++)
      energy += emphasized[offset + i] ** 2;
    if (energy < 1e-10) { pitches.push(0); continue; }
    let bestLag = 0, bestCorr = 0;
    for (let lag = minLag; lag <= maxLag && lag < FRAME_LEN; lag++) {
      let corr = 0;
      for (let i = 0; i < FRAME_LEN - lag && offset + i + lag < emphasized.length; i++)
        corr += emphasized[offset + i] * emphasized[offset + i + lag];
      corr /= energy;
      if (corr > bestCorr) { bestCorr = corr; bestLag = lag; }
    }
    pitches.push(bestCorr > 0.3 && bestLag > 0 ? SR / bestLag : 0);
  }
  return pitches;
}

// Extract log-energy per frame
function extractEnergyPerFrame(pcm) {
  const numFrames = Math.max(1, Math.floor((pcm.length - FRAME_LEN) / HOP_LEN) + 1);
  const energies = [];
  for (let f = 0; f < numFrames; f++) {
    const offset = f * HOP_LEN;
    let sumSq = 0;
    for (let i = 0; i < FRAME_LEN && offset + i < pcm.length; i++)
      sumSq += pcm[offset + i] * pcm[offset + i];
    energies.push(Math.log(Math.max(sumSq, 1e-10)));
  }
  return energies;
}

// Average mel spectrum (24D) with CMVN — for cosine-distance timbre component
function extractAvgMelSpectrum(pcm) {
  if (!pcm || !Array.isArray(pcm) || pcm.length < 1000) return null;
  const window = hammingWindow(FRAME_LEN);
  const filters = getMelFilterBank();
  const halfN = NFFT / 2 + 1;
  const emphasized = preEmphasis(pcm);
  const numFrames = Math.max(1, Math.floor((emphasized.length - FRAME_LEN) / HOP_LEN) + 1);
  const melSum = new Float64Array(NUM_MEL_BANDS);
  for (let f = 0; f < numFrames; f++) {
    const offset = f * HOP_LEN;
    const re = new Float64Array(NFFT);
    for (let i = 0; i < FRAME_LEN && offset + i < emphasized.length; i++)
      re[i] = emphasized[offset + i] * window[i];
    const im = new Float64Array(NFFT);
    fft(re, im);
    for (let k = 0; k < halfN; k++) {
      const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
      for (let m = 0; m < NUM_MEL_BANDS; m++) melSum[m] += mag * filters[m][k];
    }
  }
  const feats = new Float64Array(NUM_MEL_BANDS);
  for (let m = 0; m < NUM_MEL_BANDS; m++)
    feats[m] = Math.log(Math.max(melSum[m] / numFrames, 1e-10));
  let mean = 0;
  for (let m = 0; m < NUM_MEL_BANDS; m++) mean += feats[m];
  mean /= NUM_MEL_BANDS;
  let variance = 0;
  for (let m = 0; m < NUM_MEL_BANDS; m++) variance += (feats[m] - mean) ** 2;
  variance = Math.sqrt(variance / NUM_MEL_BANDS) || 1;
  for (let m = 0; m < NUM_MEL_BANDS; m++) feats[m] = (feats[m] - mean) / variance;
  return feats;
}

// Cosine distance (0 = identical)
function cosineDistance(a, b) {
  if (!a || !b || a.length !== b.length) return Infinity;
  let dot = 0, na = 0, nb = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    na += a[i] * a[i];
    nb += b[i] * b[i];
  }
  const denom = Math.sqrt(na) * Math.sqrt(nb);
  if (denom === 0) return Infinity;
  return 1 - dot / denom;
}

// DTW distance for vector sequences (39D MFCC) or scalar sequences (pitch, energy)
// Uses Euclidean distance for vectors, absolute difference for scalars
// Normalizes by average path length (n + m)
function dtwDistance(seqA, seqB) {
  const n = seqA.length, m = seqB.length;
  if (n === 0 || m === 0) return Infinity;
  const isScalar = typeof seqA[0] === "number";
  // Full cost + DP matrix in one pass
  const D = [];
  for (let i = 0; i < n; i++) {
    D[i] = new Float64Array(m);
    for (let j = 0; j < m; j++) {
      let d;
      if (isScalar) d = Math.abs(seqA[i] - seqB[j]);
      else { let s = 0; for (let k = 0; k < seqA[i].length; k++) s += (seqA[i][k] - seqB[j][k]) ** 2; d = Math.sqrt(s); }
      if (i === 0 && j === 0) D[i][j] = d;
      else if (i === 0) D[i][j] = D[i][j - 1] + d;
      else if (j === 0) D[i][j] = D[i - 1][j] + d;
      else D[i][j] = d + Math.min(D[i - 1][j], D[i][j - 1], D[i - 1][j - 1]);
    }
  }
  return D[n - 1][m - 1] / (n + m);
}

// Combined scoring: weighted combination of NORMALIZED distances (all in [0,1])
function combinedScore(d) {
  return 0.40 * d.mfccNorm + 0.25 * d.pitchNorm + 0.15 * d.energyNorm + 0.20 * d.melAvgNorm;
}

// Compare incoming PCM against one stored PCM
// Returns both raw and normalized distances + combined score
function compareVoice(incomingPCM, storedPCM) {
  const incMFCC = extractFullFeatures(incomingPCM);
  const stoMFCC = extractFullFeatures(storedPCM);
  if (!incMFCC || !stoMFCC) return null;
  const incPitch = extractPitchPerFrame(incomingPCM);
  const stoPitch = extractPitchPerFrame(storedPCM);
  const incEnergy = extractEnergyPerFrame(incomingPCM);
  const stoEnergy = extractEnergyPerFrame(storedPCM);
  const incMel = extractAvgMelSpectrum(incomingPCM);
  const stoMel = extractAvgMelSpectrum(storedPCM);
  if (!incMel || !stoMel) return null;

  const mfccRaw = dtwDistance(incMFCC, stoMFCC);
  const pitchRaw = dtwDistance(incPitch, stoPitch);
  const energyRaw = dtwDistance(incEnergy, stoEnergy);
  const melAvgRaw = cosineDistance(incMel, stoMel);

  // Feed raw values into stats tracker
  updateDistStats("mfcc", mfccRaw);
  updateDistStats("pitch", pitchRaw);
  updateDistStats("energy", energyRaw);
  updateDistStats("melAvg", melAvgRaw);

  // Normalize each to [0,1]
  const mfccNorm = normalizeDist("mfcc", mfccRaw);
  const pitchNorm = normalizeDist("pitch", pitchRaw);
  const energyNorm = normalizeDist("energy", energyRaw);
  const melAvgNorm = normalizeDist("melAvg", melAvgRaw);

  // Combined score uses NORMALIZED values
  const score = combinedScore({ mfccNorm, pitchNorm, energyNorm, melAvgNorm });

  // Log both raw and normalized
  const stats = getStatsSummary();
  console.log(
    "RAW       | mfcc:", mfccRaw.toFixed(4), "pitch:", pitchRaw.toFixed(4),
    "energy:", energyRaw.toFixed(4), "melAvg:", melAvgRaw.toFixed(4)
  );
  console.log(
    "NORM      | mfcc:", mfccNorm.toFixed(4), "pitch:", pitchNorm.toFixed(4),
    "energy:", energyNorm.toFixed(4), "melAvg:", melAvgNorm.toFixed(4),
    "| score:", score.toFixed(4)
  );
  console.log(
    "STATS     | mfcc[min:", stats.mfcc.min.toFixed(4), "max:", stats.mfcc.max.toFixed(4),
    "] pitch[min:", stats.pitch.min.toFixed(4), "max:", stats.pitch.max.toFixed(4),
    "] energy[min:", stats.energy.min.toFixed(4), "max:", stats.energy.max.toFixed(4),
    "] melAvg[min:", stats.melAvg.min.toFixed(4), "max:", stats.melAvg.max.toFixed(4),
    "] samples:", stats.mfcc.count
  );

  return {
    mfcc: mfccRaw, pitch: pitchRaw, energy: energyRaw, melAvg: melAvgRaw,
    mfccNorm, pitchNorm, energyNorm, melAvgNorm,
    score
  };
}

function getClientIp(req) {
  return req.headers["x-forwarded-for"] || req.socket.remoteAddress || "desconocida";
}

async function verificarBloqueo(user, tipo) {
  const campo = tipo === "facial" ? "bloqueadoFacialHasta" : "bloqueadoVozHasta";
  const intento = tipo === "facial" ? "intentosFacial" : "intentosVoz";
  if (user[campo] && user[campo] > new Date()) {
    const restante = Math.ceil((user[campo] - new Date()) / 1000);
    return { bloqueado: true, mensaje: `Demasiados intentos. Espera ${restante} segundos.` };
  }
  if (user[campo] && user[campo] <= new Date()) {
    user[campo] = null;
    user[intento] = 0;
  }
  return { bloqueado: false };
}

async function registrarIntento(user, tipo, exitoso, ip) {
  const intentoKey = tipo === "facial" ? "intentosFacial" : "intentosVoz";
  const bloqueoKey = tipo === "facial" ? "bloqueadoFacialHasta" : "bloqueadoVozHasta";
  const logEntry = { metodo: tipo, success: exitoso, ip, fecha: new Date() };

  if (!exitoso) {
    // Atomic increment — no save() to avoid Mongoose VersionError
    const updated = await Usuario.findOneAndUpdate(
      { _id: user._id },
      {
        $inc: { [intentoKey]: 1 },
        $push: { accesoLogs: { $each: [logEntry], $slice: -50 } },
      },
      { new: true, projection: { [intentoKey]: 1 } }
    );
    if (updated && updated[intentoKey] >= MAX_INTENTOS) {
      await Usuario.updateOne(
        { _id: user._id },
        { $set: { [bloqueoKey]: new Date(Date.now() + BLOQUEO_MS), [intentoKey]: 0 } }
      );
    }
  } else {
    await Usuario.updateOne(
      { _id: user._id },
      {
        $set: { [intentoKey]: 0, [bloqueoKey]: null },
        $push: { accesoLogs: { $each: [logEntry], $slice: -50 } },
      }
    );
  }
}

const authController = {
  showLogin: (req, res) => {
    res.render("auth/login", { mensaje: null });
  },

  showRegister: (req, res) => {
    res.render("auth/register", { mensaje: null });
  },

  register: async (req, res) => {
    try {
      const body = req.body;
      const { username, nombre, email, edad, password, confirmPassword, fotoPerfil, faceDescriptor, voiceDescriptor, voiceDescriptors, vozPhrase } = body;

      const userErrors = validateUserData(body);
      if (userErrors.length > 0) {
        return res.render("auth/register", { mensaje: userErrors[0] });
      }

      const passErrors = validatePassword(password, confirmPassword);
      if (passErrors.length > 0) {
        return res.render("auth/register", { mensaje: passErrors[0] });
      }

      const existe = await Usuario.findOne({ email: email.toLowerCase() });
      if (existe) {
        return res.render("auth/register", {
          mensaje: { type: "error", text: "El email ya está registrado" },
        });
      }

      const salt = await bcrypt.genSalt(10);
      const hashed = await bcrypt.hash(password, salt);

      let fotoPerfilPath = undefined;
      let descriptorArr = undefined;

      if (fotoPerfil && fotoPerfil.startsWith("data:image")) {
        const base64Data = fotoPerfil.replace(/^data:image\/png;base64,/, "");
        const fileName = `registro-${Date.now()}-${Math.random().toString(36).slice(2, 8)}.png`;
        const filePath = path.join(__dirname, "../../public/uploads", fileName);
        fs.writeFileSync(filePath, base64Data, "base64");
        fotoPerfilPath = "/uploads/" + fileName;
      }

      if (faceDescriptor) {
        try {
          descriptorArr = JSON.parse(faceDescriptor);
          if (!Array.isArray(descriptorArr)) descriptorArr = undefined;
        } catch { descriptorArr = undefined; }
      }

      // Support both voiceDescriptors (new, array of arrays) and voiceDescriptor (legacy, single PCM)
      let voiceDescriptorsArr = undefined;
      let voiceLegacyArr = undefined;
      if (voiceDescriptors) {
        try {
          const parsed = JSON.parse(voiceDescriptors);
          if (Array.isArray(parsed)) {
            voiceDescriptorsArr = [];
            for (const entry of parsed) {
              if (Array.isArray(entry) && entry.length >= 8000) voiceDescriptorsArr.push(entry);
            }
            if (voiceDescriptorsArr.length === 0) voiceDescriptorsArr = undefined;
          }
        } catch { voiceDescriptorsArr = undefined; }
      }
      if (!voiceDescriptorsArr && voiceDescriptor) {
        try {
          voiceLegacyArr = JSON.parse(voiceDescriptor);
          if (!Array.isArray(voiceLegacyArr)) voiceLegacyArr = undefined;
        } catch { voiceLegacyArr = undefined; }
      }

      const user = new Usuario({
        username: username ? username.trim() : undefined,
        nombre: nombre.trim(),
        email: email.toLowerCase().trim(),
        edad: parseInt(edad, 10),
        password: hashed,
        fotoPerfil: fotoPerfilPath,
        faceDescriptor: descriptorArr,
        voiceDescriptor: voiceLegacyArr,
        voiceDescriptors: voiceDescriptorsArr,
        vozPhrase: vozPhrase ? vozPhrase.trim() : undefined,
      });

      await user.save();

      res.render("auth/login", {
        mensaje: { type: "success", text: "Registro exitoso. Inicia sesión" },
      });
    } catch (error) {
      console.error("Error en registro:", error);
      res.render("auth/register", {
        mensaje: { type: "error", text: "Error al registrarse. Intenta de nuevo" },
      });
    }
  },

  login: async (req, res) => {
    try {
      const { email, password } = req.body;

      if (!email || !password) {
        return res.status(400).json({ success: false, message: "Email y password son obligatorios" });
      }

      const user = await Usuario.findOne({ email: email.toLowerCase() });
      if (!user) {
        return res.status(401).json({ success: false, message: "Credenciales inválidas" });
      }

      const match = await bcrypt.compare(password, user.password);
      if (!match) {
        return res.status(401).json({ success: false, message: "Credenciales inválidas" });
      }

      req.session.usuario = {
        id: user._id,
        nombre: user.nombre,
        email: user.email,
        role: user.role,
        fotoPerfil: user.fotoPerfil || null,
      };

      const redirect = user.role === "admin" ? "/admin" : "/productos";
      res.json({ success: true, redirect });
    } catch (error) {
      console.error("Error en login:", error);
      res.status(500).json({ success: false, message: "Error al iniciar sesión" });
    }
  },

  getVozPhrase: async (req, res) => {
    try {
      const { email } = req.query;
      if (!email) return res.json({ success: false, phrase: null });
      const user = await Usuario.findOne({ email: email.toLowerCase().trim() });
      if (!user || !user.vozPhrase) return res.json({ success: false, phrase: null });
      res.json({ success: true, phrase: user.vozPhrase });
    } catch (error) {
      res.json({ success: false, phrase: null });
    }
  },

  loginVoz: async (req, res) => {
    try {
      const { email, descriptor, transcript } = req.body;
      const ip = getClientIp(req);
      if (!email || !descriptor || !Array.isArray(descriptor)) {
        return res.json({ success: false, message: "Correo o descriptor de voz inválido" });
      }

      const user = await Usuario.findOne({ email: email.toLowerCase().trim() });
      if (!user) {
        return res.json({ success: false, message: "Usuario no encontrado" });
      }

      // Phrase enforcement — use the user's stored phrase
      const expectedPhrase = user.vozPhrase ? user.vozPhrase.toLowerCase().trim() : null;
      if (expectedPhrase) {
        if (!transcript || transcript.toLowerCase().trim() !== expectedPhrase) {
          return res.json({ success: false, message: "La frase no coincide. Di exactamente: \"" + user.vozPhrase + "\"" });
        }
      }

      const bloqueo = await verificarBloqueo(user, "voz");
      if (bloqueo.bloqueado) return res.json({ success: false, message: bloqueo.mensaje, bloqueado: true });

      if (!user.vozActivado) {
        return res.json({ success: false, message: "El inicio por voz no está activado para este usuario" });
      }

      // Collect stored voice samples (new voiceDescriptors array or legacy single voiceDescriptor)
      const storedDescriptors = [];
      if (user.voiceDescriptors && Array.isArray(user.voiceDescriptors) && user.voiceDescriptors.length > 0) {
        for (const sd of user.voiceDescriptors) {
          if (Array.isArray(sd) && sd.length >= 1000) storedDescriptors.push(sd);
        }
      }
      if (storedDescriptors.length === 0 && user.voiceDescriptor && Array.isArray(user.voiceDescriptor) && user.voiceDescriptor.length >= 1000) {
        storedDescriptors.push(user.voiceDescriptor);
      }
      if (storedDescriptors.length === 0) {
        return res.json({ success: false, message: "Este usuario no tiene voz registrada" });
      }

      // Compare incoming PCM against all stored samples, keep best (lowest) score
      let bestResult = null;
      for (const stored of storedDescriptors) {
        try {
          const result = compareVoice(descriptor, stored);
          if (result && (!bestResult || result.score < bestResult.score)) bestResult = result;
        } catch (e) {
          console.error("Voice comparison error on a sample:", e.message);
        }
      }

      if (!bestResult) {
        return res.json({ success: false, message: "Error al procesar datos de voz. Re-registra tu voz. (Stats: " + JSON.stringify(getStatsSummary()) + ")" });
      }

      const stats = getStatsSummary();
      console.log(
        "Voice login — scoreFinal(NORM):", bestResult.score.toFixed(4),
        "| raw: mfcc:", bestResult.mfcc.toFixed(4), "pitch:", bestResult.pitch.toFixed(4),
        "energy:", bestResult.energy.toFixed(4), "melAvg:", bestResult.melAvg.toFixed(4),
        "| norm: mfcc:", (bestResult.mfccNorm || 0).toFixed(4), "pitch:", (bestResult.pitchNorm || 0).toFixed(4),
        "energy:", (bestResult.energyNorm || 0).toFixed(4), "melAvg:", (bestResult.melAvgNorm || 0).toFixed(4),
        "| threshold:", VOICE_THRESHOLD_MAIN,
        "| stats samples:", stats.mfcc.count
      );

      // Component-level checks (using NORMALIZED values, all in [0,1])
      if (bestResult.melAvgNorm !== undefined && bestResult.melAvgNorm > VOICE_THRESHOLD_MEL) {
        await registrarIntento(user, "voz", false, ip);
        return res.json({ success: false, message: "Timbre de voz no coincide (normalizado: " + bestResult.melAvgNorm.toFixed(4) + ")", distancia: bestResult.melAvg, scoreFinal: bestResult.score, mfccDist: bestResult.mfcc, pitchDist: bestResult.pitch, energyDist: bestResult.energy, melAvgDist: bestResult.melAvg, mfccNorm: bestResult.mfccNorm, pitchNorm: bestResult.pitchNorm, energyNorm: bestResult.energyNorm, melAvgNorm: bestResult.melAvgNorm });
      }
      if (bestResult.pitchNorm !== undefined && bestResult.pitchNorm > VOICE_THRESHOLD_PITCH) {
        await registrarIntento(user, "voz", false, ip);
        return res.json({ success: false, message: "Tono de voz no coincide (normalizado: " + bestResult.pitchNorm.toFixed(4) + ")", distancia: bestResult.pitch, scoreFinal: bestResult.score, mfccDist: bestResult.mfcc, pitchDist: bestResult.pitch, energyDist: bestResult.energy, melAvgDist: bestResult.melAvg, mfccNorm: bestResult.mfccNorm, pitchNorm: bestResult.pitchNorm, energyNorm: bestResult.energyNorm, melAvgNorm: bestResult.melAvgNorm });
      }
      if (bestResult.energyNorm !== undefined && bestResult.energyNorm > VOICE_THRESHOLD_ENERGY) {
        await registrarIntento(user, "voz", false, ip);
        return res.json({ success: false, message: "Energía de voz no coincide (normalizada: " + bestResult.energyNorm.toFixed(4) + ")", distancia: bestResult.energy, scoreFinal: bestResult.score, mfccDist: bestResult.mfcc, pitchDist: bestResult.pitch, energyDist: bestResult.energy, melAvgDist: bestResult.melAvg, mfccNorm: bestResult.mfccNorm, pitchNorm: bestResult.pitchNorm, energyNorm: bestResult.energyNorm, melAvgNorm: bestResult.melAvgNorm });
      }
      if (bestResult.score > VOICE_THRESHOLD_MAIN) {
        await registrarIntento(user, "voz", false, ip);
        return res.json({ success: false, message: "Voz no coincide. Score normalizado: " + bestResult.score.toFixed(4) + " (máx: " + VOICE_THRESHOLD_MAIN + ")", distancia: bestResult.mfcc, scoreFinal: bestResult.score, mfccDist: bestResult.mfcc, pitchDist: bestResult.pitch, energyDist: bestResult.energy, melAvgDist: bestResult.melAvg, mfccNorm: bestResult.mfccNorm, pitchNorm: bestResult.pitchNorm, energyNorm: bestResult.energyNorm, melAvgNorm: bestResult.melAvgNorm });
      }

      await registrarIntento(user, "voz", true, ip);
      req.session.usuario = {
        id: user._id,
        nombre: user.nombre,
        email: user.email,
        role: user.role,
        fotoPerfil: user.fotoPerfil || null,
      };

      const redirect = user.role === "admin" ? "/admin" : "/productos";
      res.json({ success: true, nombre: user.nombre, redirect, distancia: bestResult.mfcc, scoreFinal: bestResult.score, mfccDist: bestResult.mfcc, pitchDist: bestResult.pitch, energyDist: bestResult.energy, melAvgDist: bestResult.melAvg, mfccNorm: bestResult.mfccNorm, pitchNorm: bestResult.pitchNorm, energyNorm: bestResult.energyNorm, melAvgNorm: bestResult.melAvgNorm });
    } catch (error) {
      console.error("Error en login por voz:", error);
      res.json({ success: false, message: "Error al procesar reconocimiento de voz" });
    }
  },

  loginFacial: async (req, res) => {
    try {
      const { descriptor } = req.body;
      const ip = getClientIp(req);
      if (!descriptor || !Array.isArray(descriptor) || descriptor.length !== 128) {
        return res.json({ success: false, message: "Descriptor facial inválido" });
      }

      // find all users with facial login activated
      const users = await Usuario.find({ facialActivado: true, faceDescriptor: { $exists: true, $ne: [] } });
      if (users.length === 0) {
        return res.json({ success: false, message: "No hay usuarios registrados con datos faciales" });
      }

      // Euclidean distance — lower is better match
      let bestMatch = null;
      let bestDistance = Infinity;
      const threshold = 0.55;

      for (const user of users) {
        const bloqueo = await verificarBloqueo(user, "facial");
        if (bloqueo.bloqueado) continue;
        if (!user.faceDescriptor || user.faceDescriptor.length !== 128) continue;
        let sumSq = 0;
        for (let i = 0; i < 128; i++) {
          const diff = descriptor[i] - user.faceDescriptor[i];
          sumSq += diff * diff;
        }
        const dist = Math.sqrt(sumSq);
        if (dist < bestDistance) {
          bestDistance = dist;
          bestMatch = user;
        }
      }

      if (!bestMatch || bestDistance > threshold) {
        // try to find the best match regardless of block to register failed attempt
        let fallbackUser = null;
        let fallbackDist = Infinity;
        for (const user of users) {
          if (!user.faceDescriptor || user.faceDescriptor.length !== 128) continue;
          let sumSq = 0;
          for (let i = 0; i < 128; i++) {
            const diff = descriptor[i] - user.faceDescriptor[i];
            sumSq += diff * diff;
          }
          const dist = Math.sqrt(sumSq);
          if (dist < fallbackDist) { fallbackDist = dist; fallbackUser = user; }
        }
        if (fallbackUser) await registrarIntento(fallbackUser, "facial", false, ip);
        return res.json({
          success: false,
          message: "No se reconoció tu rostro. Distancia: " + (bestDistance === Infinity ? "N/A" : bestDistance.toFixed(4)),
          distancia: bestDistance,
        });
      }

      await registrarIntento(bestMatch, "facial", true, ip);
      req.session.usuario = {
        id: bestMatch._id,
        nombre: bestMatch.nombre,
        email: bestMatch.email,
        role: bestMatch.role,
        fotoPerfil: bestMatch.fotoPerfil || null,
      };

      const redirect = bestMatch.role === "admin" ? "/admin" : "/productos";
      res.json({
        success: true,
        nombre: bestMatch.nombre,
        redirect,
        distancia: bestDistance,
      });
    } catch (error) {
      console.error("Error en login facial:", error);
      res.json({ success: false, message: "Error al procesar reconocimiento facial" });
    }
  },

  logout: (req, res) => {
    req.session.destroy(() => {
      res.redirect("/");
    });
  },
};

module.exports = authController;
