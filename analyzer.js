/**
 * IllustScope Pixel Analysis Engine (window.IllustAnalyzer)
 * Pure deterministic pixel-level computation using RGB, HSV, CIE Luminance,
 * Opponent Color Channels, Sobel Gradients, Summed Area Tables, DTM, and Multi-Scale Saliency.
 */
(function (global) {
  'use strict';

  var MAX_ANALYSIS_DIM = 400;

  var DTM_COLORS = [
    [201, 106, 120], // 0: 채도 중심 (Muted Rose)
    [105, 157, 194], // 1: 명도 중심 (Steel Blue)
    [95, 160, 135],  // 2: 색조 중심 (Muted Sage)
    [196, 149, 88]   // 3: 밀도 중심 (Warm Ochre)
  ];

  var DTM_META = [
    { key: 'sat', name: '채도 중심 영역', short: '채도', color: '#c96a78' },
    { key: 'val', name: '명도 중심 영역', short: '명도', color: '#699dc2' },
    { key: 'hue', name: '색조 중심 영역', short: '색조', color: '#5fa087' },
    { key: 'den', name: '밀도 중심 영역', short: '밀도', color: '#c49558' }
  ];

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function smoothstep(edge0, edge1, x) {
    var t = clamp((x - edge0) / (edge1 - edge0), 0, 1);
    return t * t * (3 - 2 * t);
  }

  function buildSAT(arr, w, h) {
    var stride = w + 1;
    var sat = new Float64Array(stride * (h + 1));
    for (var y = 0; y < h; y++) {
      var rowSum = 0;
      var srcOff = y * w;
      var dstOff = (y + 1) * stride + 1;
      var prevOff = y * stride + 1;
      for (var x = 0; x < w; x++) {
        rowSum += arr[srcOff + x];
        sat[dstOff + x] = sat[prevOff + x] + rowSum;
      }
    }
    return sat;
  }

  function boxMean(sat, w, h, radius) {
    var out = new Float32Array(w * h);
    var stride = w + 1;
    for (var y = 0; y < h; y++) {
      var y0 = y - radius;
      if (y0 < 0) y0 = 0;
      var y1 = y + radius;
      if (y1 >= h) y1 = h - 1;
      var r0 = y0 * stride;
      var r1 = (y1 + 1) * stride;
      var dy = y1 - y0 + 1;
      var rowOut = y * w;
      for (var x = 0; x < w; x++) {
        var x0 = x - radius;
        if (x0 < 0) x0 = 0;
        var x1 = x + radius;
        if (x1 >= w) x1 = w - 1;
        var area = dy * (x1 - x0 + 1);
        var sum = sat[r1 + x1 + 1] - sat[r0 + x1 + 1] - sat[r1 + x0] + sat[r0 + x0];
        out[rowOut + x] = sum / area;
      }
    }
    return out;
  }

  function boxMeanInPlace(arr, w, h, radius) {
    var sat = buildSAT(arr, w, h);
    return boxMean(sat, w, h, radius);
  }

  /**
   * Hamilton / Largest Remainder rounding to 1 decimal place so total === 100.0%.
   */
  function roundPercentagesTo100(values) {
    var total = 0;
    for (var i = 0; i < values.length; i++) total += Math.max(0, values[i]);
    if (total <= 0) {
      var eq = Math.floor(1000 / values.length);
      var out0 = values.map(function () { return eq; });
      out0[0] += 1000 - eq * values.length;
      return out0.map(function (t) { return t / 10; });
    }
    var exactTenths = values.map(function (v) { return (Math.max(0, v) / total) * 1000; });
    var floored = exactTenths.map(function (v) { return Math.floor(v); });
    var sumFloored = floored.reduce(function (a, b) { return a + b; }, 0);
    var remainder = 1000 - sumFloored;

    var order = exactTenths.map(function (v, idx) {
      return { idx: idx, frac: v - floored[idx] };
    });
    order.sort(function (a, b) { return b.frac - a.frac; });

    for (var k = 0; k < remainder; k++) {
      floored[order[k % order.length].idx] += 1;
    }
    return floored.map(function (t) { return Number((t / 10).toFixed(1)); });
  }

  function percentileFromSorted(sortedArr, p) {
    if (!sortedArr.length) return 0;
    var idx = clamp(Math.floor(p * (sortedArr.length - 1)), 0, sortedArr.length - 1);
    return sortedArr[idx];
  }

  function percentileFloat32(arr, p, mask) {
    var list = [];
    var step = arr.length > 30000 ? 2 : 1;
    for (var i = 0; i < arr.length; i += step) {
      if (!mask || mask[i]) list.push(arr[i]);
    }
    if (!list.length) return 0;
    list.sort(function (a, b) { return a - b; });
    return percentileFromSorted(list, p);
  }

  function rgbToHex(r, g, b) {
    return '#' + [r, g, b].map(function (v) {
      var h = clamp(Math.round(v), 0, 255).toString(16);
      return h.length === 1 ? '0' + h : h;
    }).join('').toUpperCase();
  }

  /**
   * Extract dominant palette colors deterministically via quantized 3D RGB buckets + merging.
   */
  function extractDominantColors(data, mask, visibleCount) {
    if (visibleCount === 0) return [];
    // 5-bit per channel = 32x32x32 = 32768 bins
    var bins = new Map();
    for (var i = 0; i < mask.length; i++) {
      if (!mask[i]) continue;
      var p = i * 4;
      var r = data[p];
      var g = data[p + 1];
      var b = data[p + 2];
      var key = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4); // 12-bit key (16x16x16)
      var entry = bins.get(key);
      if (!entry) {
        bins.set(key, { count: 1, rSum: r, gSum: g, bSum: b });
      } else {
        entry.count++;
        entry.rSum += r;
        entry.gSum += g;
        entry.bSum += b;
      }
    }

    var clusters = [];
    bins.forEach(function (val) {
      clusters.push({
        count: val.count,
        r: val.rSum / val.count,
        g: val.gSum / val.count,
        b: val.bSum / val.count
      });
    });
    clusters.sort(function (a, b) { return b.count - a.count; });

    // Greedily pick up to 6 perceptually distinct clusters, merging close colors
    var selected = [];
    for (var c = 0; c < clusters.length; c++) {
      var cand = clusters[c];
      var merged = false;
      for (var s = 0; s < selected.length; s++) {
        var sel = selected[s];
        var dr = cand.r - sel.r;
        var dg = cand.g - sel.g;
        var db = cand.b - sel.b;
        var dist = Math.sqrt(dr * dr + dg * dg + db * db);
        if (dist < 42) {
          var total = sel.count + cand.count;
          sel.r = (sel.r * sel.count + cand.r * cand.count) / total;
          sel.g = (sel.g * sel.count + cand.g * cand.count) / total;
          sel.b = (sel.b * sel.count + cand.b * cand.count) / total;
          sel.count = total;
          merged = true;
          break;
        }
      }
      if (!merged) {
        if (selected.length < 6) {
          selected.push({ count: cand.count, r: cand.r, g: cand.g, b: cand.b });
        } else {
          // Merge remaining into nearest selected color
          var bestIdx = 0;
          var bestDist = Infinity;
          for (var j = 0; j < selected.length; j++) {
            var d2 = Math.pow(cand.r - selected[j].r, 2) + Math.pow(cand.g - selected[j].g, 2) + Math.pow(cand.b - selected[j].b, 2);
            if (d2 < bestDist) {
              bestDist = d2;
              bestIdx = j;
            }
          }
          var t2 = selected[bestIdx].count + cand.count;
          selected[bestIdx].r = (selected[bestIdx].r * selected[bestIdx].count + cand.r * cand.count) / t2;
          selected[bestIdx].g = (selected[bestIdx].g * selected[bestIdx].count + cand.g * cand.count) / t2;
          selected[bestIdx].b = (selected[bestIdx].b * selected[bestIdx].count + cand.b * cand.count) / t2;
          selected[bestIdx].count = t2;
        }
      }
    }

    selected.sort(function (a, b) { return b.count - a.count; });
    var pcts = roundPercentagesTo100(selected.map(function (c) { return c.count; }));
    return selected.map(function (c, idx) {
      var rr = Math.round(c.r);
      var gg = Math.round(c.g);
      var bb = Math.round(c.b);
      return {
        hex: rgbToHex(rr, gg, bb),
        rgb: [rr, gg, bb],
        pct: pcts[idx]
      };
    });
  }

  /**
   * Thermal Heatmap LUT (0..1 -> [R, G, B, A_overlay])
   * Low values: dark/transparent; High values: vivid magenta -> orange -> bright luminous yellow-white.
   */
  function heatmapColor(t, overlayMode) {
    t = clamp(t, 0, 1);
    var stops = [
      { pos: 0.00, r: 8,   g: 10,  b: 24 },
      { pos: 0.25, r: 76,  g: 29,  b: 149 },
      { pos: 0.50, r: 219, g: 39,  b: 119 },
      { pos: 0.75, r: 249, g: 115, b: 22 },
      { pos: 0.92, r: 253, g: 224, b: 71 },
      { pos: 1.00, r: 255, g: 255, b: 235 }
    ];
    var r = 255, g = 255, b = 235;
    for (var i = 0; i < stops.length - 1; i++) {
      var a = stops[i];
      var c = stops[i + 1];
      if (t >= a.pos && t <= c.pos) {
        var f = (t - a.pos) / (c.pos - a.pos);
        r = Math.round(a.r + (c.r - a.r) * f);
        g = Math.round(a.g + (c.g - a.g) * f);
        b = Math.round(a.b + (c.b - a.b) * f);
        break;
      }
    }
    var alpha = overlayMode
      ? Math.round(clamp(Math.pow(t, 0.92) * 235, 0, 235))
      : 255;
    return [r, g, b, alpha];
  }

  /**
   * Main analysis entry point. Takes a loaded HTMLImageElement.
   */
  function analyzeImage(img) {
    var origW = img.naturalWidth || img.width;
    var origH = img.naturalHeight || img.height;
    var scale = Math.min(1, MAX_ANALYSIS_DIM / Math.max(origW, origH));
    var w = Math.max(32, Math.round(origW * scale));
    var h = Math.max(32, Math.round(origH * scale));
    var n = w * h;

    var offCanvas = document.createElement('canvas');
    offCanvas.width = w;
    offCanvas.height = h;
    var ctx = offCanvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, w, h);
    var imgData = ctx.getImageData(0, 0, w, h);
    var data = imgData.data;

    // Pixel feature arrays
    var mask = new Uint8Array(n);
    var lum = new Float32Array(n);
    var satArr = new Float32Array(n);
    var chromaArr = new Float32Array(n);
    var valArr = new Float32Array(n);
    var hueArr = new Float32Array(n);
    var rgArr = new Float32Array(n);
    var byArr = new Float32Array(n);

    var visibleCount = 0;
    var sumSat = 0;
    var sumLum = 0;
    var highSatCount = 0;
    var satBuckets = [0, 0, 0, 0]; // <20%, 20-45%, 45-70%, >=70%
    var valBins = new Int32Array(16);
    var shadowCount = 0;
    var midCount = 0;
    var highlightCount = 0;

    var hueHist = new Float64Array(24);
    var hueHistWeightSum = 0;
    var chromaticCount = 0;
    var warmWeight = 0;
    var coolWeight = 0;
    var neutralWeight = 0;

    var lumSample = [];

    for (var i = 0; i < n; i++) {
      var p = i * 4;
      var a = data[p + 3];
      var r = data[p] / 255;
      var g = data[p + 1] / 255;
      var b = data[p + 2] / 255;

      var L = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      var max = r > g ? (r > b ? r : b) : (g > b ? g : b);
      var min = r < g ? (r < b ? r : b) : (g < b ? g : b);
      var d = max - min;
      var S = max === 0 ? 0 : d / max;
      var H = 0;
      if (d > 0) {
        if (max === r) H = ((g - b) / d) % 6;
        else if (max === g) H = (b - r) / d + 2;
        else H = (r - g) / d + 4;
        H *= 60;
        if (H < 0) H += 360;
      }

      lum[i] = L;
      satArr[i] = S;
      chromaArr[i] = d;
      valArr[i] = max;
      hueArr[i] = H;
      rgArr[i] = r - g;
      byArr[i] = b - 0.5 * (r + g);

      if (a >= 24) {
        mask[i] = 1;
        visibleCount++;
        sumSat += S;
        sumLum += L;

        if (i % 2 === 0) lumSample.push(L);

        if (S >= 0.55 && max >= 0.12) highSatCount++;
        if (S < 0.20) satBuckets[0]++;
        else if (S < 0.45) satBuckets[1]++;
        else if (S < 0.70) satBuckets[2]++;
        else satBuckets[3]++;

        var vBin = clamp(Math.floor(L * 16), 0, 15);
        valBins[vBin]++;
        if (L < 0.30) shadowCount++;
        else if (L <= 0.70) midCount++;
        else highlightCount++;

        if (d >= 0.07 && max >= 0.08) {
          chromaticCount++;
          var wHue = d * (0.4 + 0.6 * S);
          var hBin = clamp(Math.floor(H / 15), 0, 23);
          hueHist[hBin] += wHue;
          hueHistWeightSum += wHue;

          if (H >= 325 || H <= 68) warmWeight += wHue;
          else if (H >= 135 && H <= 265) coolWeight += wHue;
          else neutralWeight += wHue;
        }
      }
    }

    var safeVis = Math.max(1, visibleCount);
    var meanSat = sumSat / safeVis;
    var meanLum = sumLum / safeVis;

    // Standard deviations (Saturation & Luminance RMS Contrast)
    var satVarSum = 0;
    var lumVarSum = 0;
    for (var j = 0; j < n; j++) {
      if (!mask[j]) continue;
      var ds = satArr[j] - meanSat;
      var dl = lum[j] - meanLum;
      satVarSum += ds * ds;
      lumVarSum += dl * dl;
    }
    var satStd = Math.sqrt(satVarSum / safeVis);
    var rmsContrast = Math.sqrt(lumVarSum / safeVis);

    lumSample.sort(function (a, b) { return a - b; });
    var lumP02 = percentileFromSorted(lumSample, 0.02);
    var lumP98 = percentileFromSorted(lumSample, 0.98);
    var dynamicRange = clamp(lumP98 - lumP02, 0, 1);

    // Hue entropy (normalized 0..1) and global dominant hue
    var hueEntropy = 0;
    var domHueBin = 0;
    var maxHueBinVal = -1;
    if (hueHistWeightSum > 0) {
      for (var hb = 0; hb < 24; hb++) {
        if (hueHist[hb] > maxHueBinVal) {
          maxHueBinVal = hueHist[hb];
          domHueBin = hb;
        }
        var prob = hueHist[hb] / hueHistWeightSum;
        if (prob > 1e-6) {
          hueEntropy -= prob * Math.log(prob);
        }
      }
      hueEntropy /= Math.log(24);
    }
    var domHueDeg = domHueBin * 15 + 7.5;

    // Sobel Gradient Magnitude on Luminance
    var grad = new Float32Array(n);
    var gradSum = 0;
    var edgePixelCount = 0;
    for (var y = 1; y < h - 1; y++) {
      var ym1 = (y - 1) * w;
      var y0 = y * w;
      var yp1 = (y + 1) * w;
      for (var x = 1; x < w - 1; x++) {
        var idx = y0 + x;
        if (!mask[idx]) continue;
        var gx =
          -lum[ym1 + x - 1] + lum[ym1 + x + 1] +
          -2 * lum[y0 + x - 1] + 2 * lum[y0 + x + 1] +
          -lum[yp1 + x - 1] + lum[yp1 + x + 1];
        var gy =
          -lum[ym1 + x - 1] - 2 * lum[ym1 + x] - lum[ym1 + x + 1] +
          lum[yp1 + x - 1] + 2 * lum[yp1 + x] + lum[yp1 + x + 1];
        var mag = clamp(Math.sqrt(gx * gx + gy * gy) / 3.2, 0, 1);
        grad[idx] = mag;
        gradSum += mag;
        if (mag >= 0.12) edgePixelCount++;
      }
    }
    var meanGradient = gradSum / safeVis;
    var edgePixelRatio = edgePixelCount / safeVis;

    // Multi-scale Integral Images (Summed Area Tables)
    var satLum = buildSAT(lum, w, h);
    var satSat = buildSAT(satArr, w, h);
    var satChr = buildSAT(chromaArr, w, h);
    var satRG = buildSAT(rgArr, w, h);
    var satBY = buildSAT(byArr, w, h);
    var satGrad = buildSAT(grad, w, h);

    var lum3 = boxMean(satLum, w, h, 3);
    var lum11 = boxMean(satLum, w, h, 11);
    var lum27 = boxMean(satLum, w, h, 27);

    var sat5 = boxMean(satSat, w, h, 5);
    var chr3 = boxMean(satChr, w, h, 3);
    var chr11 = boxMean(satChr, w, h, 11);
    var chr27 = boxMean(satChr, w, h, 27);

    var rg3 = boxMean(satRG, w, h, 3);
    var rg11 = boxMean(satRG, w, h, 11);
    var rg27 = boxMean(satRG, w, h, 27);

    var by3 = boxMean(satBY, w, h, 3);
    var by11 = boxMean(satBY, w, h, 11);
    var by27 = boxMean(satBY, w, h, 27);

    var grad3 = boxMean(satGrad, w, h, 3);
    var grad5 = boxMean(satGrad, w, h, 5);
    var grad27 = boxMean(satGrad, w, h, 27);

    // Whitespace (low-density breathing room) & 3x3 Visual Density Grid
    var lowDensityCount = 0;
    var densityGridSum = new Float64Array(9);
    var densityGridCnt = new Int32Array(9);

    for (var yi = 0; yi < h; yi++) {
      var gyIdx = clamp(Math.floor((yi / h) * 3), 0, 2);
      for (var xi = 0; xi < w; xi++) {
        var pi = yi * w + xi;
        if (!mask[pi]) continue;
        if (grad5[pi] < 0.045) lowDensityCount++;
        var gxIdx = clamp(Math.floor((xi / w) * 3), 0, 2);
        var cell = gyIdx * 3 + gxIdx;
        densityGridSum[cell] += grad5[pi];
        densityGridCnt[cell]++;
      }
    }
    var whitespaceRatio = lowDensityCount / safeVis;
    var densityGrid = [];
    var densityGridMax = 0.001;
    for (var gc = 0; gc < 9; gc++) {
      var avgCell = densityGridCnt[gc] > 0 ? densityGridSum[gc] / densityGridCnt[gc] : 0;
      densityGrid.push(avgCell);
      if (avgCell > densityGridMax) densityGridMax = avgCell;
    }

    // =========================================================================
    // 1. DTM (Dominant Trait Map) Pixel-Level Feature Computation
    // =========================================================================
    var fSat = new Float32Array(n);
    var fVal = new Float32Array(n);
    var fHue = new Float32Array(n);
    var fDen = new Float32Array(n);

    for (var k = 0; k < n; k++) {
      if (!mask[k]) continue;

      // 1) Saturation trait: pure chroma + local saturation strength (attenuated in near-black)
      var visBoost = smoothstep(0.06, 0.25, valArr[k]);
      fSat[k] = (0.55 * chromaArr[k] + 0.45 * satArr[k] * visBoost) * 0.7 + 0.3 * sat5[k] * visBoost;

      // 2) Value/Luminance trait: strong contrast vs local & global mean + highlight/shadow extremity
      var globalDev = Math.abs(lum[k] - meanLum);
      var localDev = Math.abs(lum[k] - lum11[k]);
      var extremity = Math.max(0, lum[k] - 0.78) + Math.max(0, 0.22 - lum[k]);
      fVal[k] = 0.48 * globalDev + 0.34 * localDev + 0.38 * extremity;

      // 3) Hue trait: chromatic hue uniqueness vs dominant hue + local opponent shift
      var chromGate = smoothstep(0.05, 0.22, chromaArr[k]);
      var hueDiff = Math.abs(hueArr[k] - domHueDeg);
      if (hueDiff > 180) hueDiff = 360 - hueDiff;
      var hueDistinct = hueDiff / 180;
      var localColorShift = Math.sqrt(
        Math.pow(rgArr[k] - rg11[k], 2) + Math.pow(byArr[k] - by11[k], 2)
      );
      fHue[k] = chromGate * (0.55 * hueDistinct + 0.55 * clamp(localColorShift * 1.8, 0, 1));

      // 4) Density trait: Sobel edge energy + high-frequency micro-contrast
      var highFreq = clamp(Math.abs(lum[k] - lum3[k]) * 3.5, 0, 1);
      fDen[k] = 0.60 * grad5[k] + 0.25 * grad[k] + 0.15 * highFreq;
    }

    // Adaptive normalization anchored with physical floors so monochrome images don't fake Hue/Sat
    function normalizeTraitMap(arr, floorP90) {
      var p25 = percentileFloat32(arr, 0.20, mask);
      var p90 = Math.max(floorP90, percentileFloat32(arr, 0.90, mask));
      var span = Math.max(0.04, p90 - p25);
      var out = new Float32Array(n);
      for (var idx = 0; idx < n; idx++) {
        if (!mask[idx]) continue;
        var norm = clamp((arr[idx] - p25) / span, 0, 1.35);
        // Multiply slightly by raw magnitude presence so near-zero traits stay suppressed
        out[idx] = 0.68 * norm + 0.32 * clamp(arr[idx] / floorP90, 0, 1.35);
      }
      return boxMeanInPlace(out, w, h, 2); // Smooth 5x5 coherence while keeping structure
    }

    var tSat = normalizeTraitMap(fSat, 0.28);
    var tVal = normalizeTraitMap(fVal, 0.24);
    var tHue = normalizeTraitMap(fHue, 0.26);
    var tDen = normalizeTraitMap(fDen, 0.14);

    var dtmLabels = new Uint8Array(n); // 0: Sat, 1: Val, 2: Hue, 3: Den
    var dtmCounts = [0, 0, 0, 0];
    var dtmCenterCounts = [0, 0, 0, 0];

    for (var m = 0; m < n; m++) {
      if (!mask[m]) {
        dtmLabels[m] = 255;
        continue;
      }
      // Physical guard against assigning achromatic pixels to Hue
      var sVal = tSat[m];
      var vVal = tVal[m];
      var hVal = chromaArr[m] < 0.055 ? tHue[m] * 0.12 : tHue[m];
      var dVal = tDen[m];

      var best = 0;
      var bestScore = sVal;
      if (vVal > bestScore) { bestScore = vVal; best = 1; }
      if (hVal > bestScore) { bestScore = hVal; best = 2; }
      if (dVal > bestScore) { best = 3; }

      dtmLabels[m] = best;
      dtmCounts[best]++;

      var my = Math.floor(m / w);
      var mx = m - my * w;
      if (mx >= w * 0.25 && mx <= w * 0.75 && my >= h * 0.25 && my <= h * 0.75) {
        dtmCenterCounts[best]++;
      }
    }

    var dtmPcts = roundPercentagesTo100(dtmCounts);

    // =========================================================================
    // 2. Visual Attention / Saliency Heatmap (5-Factor Center-Surround Model)
    // =========================================================================
    var cLum = new Float32Array(n);
    var cColor = new Float32Array(n);
    var cSat = new Float32Array(n);
    var cEdge = new Float32Array(n);
    var cSurround = new Float32Array(n);

    for (var sIdx = 0; sIdx < n; sIdx++) {
      if (!mask[sIdx]) continue;
      // 1) Luminance contrast (center-surround)
      cLum[sIdx] = 0.55 * Math.abs(lum3[sIdx] - lum11[sIdx]) + 0.45 * Math.abs(lum3[sIdx] - lum27[sIdx]);
      // 2) Color contrast (opponent channels RG & BY)
      var dCol1 = Math.sqrt(Math.pow(rg3[sIdx] - rg11[sIdx], 2) + Math.pow(by3[sIdx] - by11[sIdx], 2));
      var dCol2 = Math.sqrt(Math.pow(rg3[sIdx] - rg27[sIdx], 2) + Math.pow(by3[sIdx] - by27[sIdx], 2));
      cColor[sIdx] = 0.55 * dCol1 + 0.45 * dCol2;
      // 3) Saturation contrast
      cSat[sIdx] = 0.55 * Math.abs(chr3[sIdx] - chr11[sIdx]) + 0.45 * Math.abs(chr3[sIdx] - chr27[sIdx]);
      // 4) Edge density & local edge prominence
      cEdge[sIdx] = 0.65 * grad5[sIdx] + 0.35 * Math.max(0, grad3[sIdx] - grad27[sIdx]);
      // 5) Visual difference from broad surrounding region + global outlier
      var globalDiff = Math.abs(lum[sIdx] - meanLum) * 0.6 + Math.abs(satArr[sIdx] - meanSat) * 0.4;
      cSurround[sIdx] = 0.65 * (cLum[sIdx] + cColor[sIdx] * 0.8 + cSat[sIdx] * 0.6) + 0.35 * globalDiff;
    }

    var p98Lum = Math.max(0.05, percentileFloat32(cLum, 0.98, mask));
    var p98Col = Math.max(0.05, percentileFloat32(cColor, 0.98, mask));
    var p98Sat = Math.max(0.05, percentileFloat32(cSat, 0.98, mask));
    var p98Edg = Math.max(0.05, percentileFloat32(cEdge, 0.98, mask));
    var p98Sur = Math.max(0.05, percentileFloat32(cSurround, 0.98, mask));

    var rawSal = new Float32Array(n);
    var halfW = w / 2;
    var halfH = h / 2;

    for (var si = 0; si < n; si++) {
      if (!mask[si]) continue;
      var sy = Math.floor(si / w);
      var sx = si - sy * w;
      var nx = (sx - halfW) / halfW;
      var ny = (sy - halfH) / halfH;
      var centerBias = 0.86 + 0.14 * Math.exp(-(nx * nx + ny * ny) * 1.15);

      var nl = clamp(cLum[si] / p98Lum, 0, 1.2);
      var nc = clamp(cColor[si] / p98Col, 0, 1.2);
      var ns = clamp(cSat[si] / p98Sat, 0, 1.2);
      var ne = clamp(cEdge[si] / p98Edg, 0, 1.2);
      var nu = clamp(cSurround[si] / p98Sur, 0, 1.2);

      rawSal[si] = (0.26 * nl + 0.22 * nc + 0.16 * ns + 0.20 * ne + 0.16 * nu) * centerBias;
    }

    // Two-pass box blur approximates Gaussian gaze fixation spread
    var blurRadius = Math.max(4, Math.round(Math.min(w, h) * 0.032));
    var salSmooth = boxMeanInPlace(rawSal, w, h, blurRadius);
    salSmooth = boxMeanInPlace(salSmooth, w, h, Math.max(3, Math.round(blurRadius * 0.7)));

    var salMax = Math.max(0.001, percentileFloat32(salSmooth, 0.996, mask));
    var salMin = percentileFloat32(salSmooth, 0.08, mask);
    var salSpan = Math.max(0.001, salMax - salMin);

    var saliencyMap = new Float32Array(n);
    var salGridSum = new Float64Array(9);
    var salTotalEnergy = 0;

    for (var qi = 0; qi < n; qi++) {
      if (!mask[qi]) continue;
      var vNorm = clamp((salSmooth[qi] - salMin) / salSpan, 0, 1);
      // Power curve accentuates true peaks and keeps low areas dark/transparent
      var curved = Math.pow(vNorm, 1.35);
      saliencyMap[qi] = curved;
      salTotalEnergy += curved;

      var qy = Math.floor(qi / w);
      var qx = qi - qy * w;
      var qCell = clamp(Math.floor((qy / h) * 3), 0, 2) * 3 + clamp(Math.floor((qx / w) * 3), 0, 2);
      salGridSum[qCell] += curved;
    }

    var salGridPcts = roundPercentagesTo100(Array.prototype.slice.call(salGridSum));

    // Measure actual factor contributions inside Top-20% salient pixels
    var salP80 = percentileFloat32(saliencyMap, 0.80, mask);
    var factorSums = [0, 0, 0, 0, 0];
    var topSalPixels = 0;
    for (var fi = 0; fi < n; fi++) {
      if (!mask[fi] || saliencyMap[fi] < salP80) continue;
      topSalPixels++;
      factorSums[0] += clamp(cLum[fi] / p98Lum, 0, 1.2) * 0.26;
      factorSums[1] += clamp(cColor[fi] / p98Col, 0, 1.2) * 0.22;
      factorSums[2] += clamp(cSat[fi] / p98Sat, 0, 1.2) * 0.16;
      factorSums[3] += clamp(cEdge[fi] / p98Edg, 0, 1.2) * 0.20;
      factorSums[4] += clamp(cSurround[fi] / p98Sur, 0, 1.2) * 0.16;
    }
    var factorPcts = roundPercentagesTo100(factorSums);

    // Find Top 3 distinct Focal Peaks (non-maximum suppression)
    var peakSuppressionRadius = Math.max(20, Math.round(Math.min(w, h) * 0.18));
    var peaks = [];
    var suppressed = new Uint8Array(n);
    var zoneLabels = ['좌상단', '중앙 상단', '우상단', '좌측 중앙', '정중앙', '우측 중앙', '좌하단', '중앙 하단', '우하단'];

    for (var pk = 0; pk < 3; pk++) {
      var bestIdx = -1;
      var bestVal = -1;
      for (var pi2 = 0; pi2 < n; pi2++) {
        if (!mask[pi2] || suppressed[pi2]) continue;
        if (saliencyMap[pi2] > bestVal) {
          bestVal = saliencyMap[pi2];
          bestIdx = pi2;
        }
      }
      if (bestIdx === -1 || bestVal < 0.18) break;
      var py = Math.floor(bestIdx / w);
      var px = bestIdx - py * w;
      var zIdx = clamp(Math.floor((py / h) * 3), 0, 2) * 3 + clamp(Math.floor((px / w) * 3), 0, 2);

      peaks.push({
        rank: pk + 1,
        xNorm: px / w,
        yNorm: py / h,
        xPct: Math.round((px / w) * 100),
        yPct: Math.round((py / h) * 100),
        intensity: Math.round(bestVal * 100),
        zone: zoneLabels[zIdx]
      });

      // Suppress neighborhood around peak
      var r2 = peakSuppressionRadius * peakSuppressionRadius;
      var yMin = Math.max(0, py - peakSuppressionRadius);
      var yMax = Math.min(h - 1, py + peakSuppressionRadius);
      var xMin = Math.max(0, px - peakSuppressionRadius);
      var xMax = Math.min(w - 1, px + peakSuppressionRadius);
      for (var sy2 = yMin; sy2 <= yMax; sy2++) {
        for (var sx2 = xMin; sx2 <= xMax; sx2++) {
          var dx = sx2 - px;
          var dy = sy2 - py;
          if (dx * dx + dy * dy <= r2) {
            suppressed[sy2 * w + sx2] = 1;
          }
        }
      }
    }

    // Focus Concentration Ratio (How tightly energy concentrates in top 15% area vs dispersed)
    var salP85 = percentileFloat32(saliencyMap, 0.85, mask);
    var top15Energy = 0;
    for (var ei = 0; ei < n; ei++) {
      if (mask[ei] && saliencyMap[ei] >= salP85) top15Energy += saliencyMap[ei];
    }
    var concentrationRatio = salTotalEnergy > 0 ? top15Energy / salTotalEnergy : 0; // typically 0.25..0.65

    // =========================================================================
    // 3. Algorithmic Score Estimation (0..100)
    // =========================================================================
    var highSatRatio = highSatCount / safeVis;
    var chromaticRatio = chromaticCount / safeVis;

    // Saturation Score: balances vivid presence, mean saturation, and saturation hierarchy
    var satBalance = 1 - Math.abs(meanSat - 0.44) / 0.56;
    var satScore = Math.round(clamp(
      36 * clamp(satBalance, 0, 1) +
      34 * clamp(satStd / 0.26, 0, 1) +
      30 * clamp(highSatRatio / 0.42, 0, 1),
      8, 99
    ));

    // Value Score: rewards strong dynamic range & RMS contrast
    var contrastScorePart = clamp(rmsContrast / 0.27, 0, 1);
    var rangeScorePart = clamp(dynamicRange / 0.88, 0, 1);
    var tonalSpread = 1 - Math.abs((shadowCount - highlightCount) / safeVis) * 0.45;
    var valScore = Math.round(clamp(
      45 * contrastScorePart +
      38 * rangeScorePart +
      17 * clamp(tonalSpread, 0, 1),
      8, 99
    ));

    // Hue Score: rewards clear chromatic harmony (or intentional warm-cool interplay)
    var warmCoolMin = Math.min(warmWeight, coolWeight);
    var warmCoolMax = Math.max(1e-6, warmWeight + coolWeight);
    var tempContrast = clamp((warmCoolMin / warmCoolMax) * 2.2, 0, 1);
    var idealEntropy = 1 - Math.abs(hueEntropy - 0.52) / 0.55;
    var hueScore = Math.round(clamp(
      35 * clamp(chromaticRatio / 0.72, 0, 1) +
      38 * clamp(idealEntropy, 0.15, 1) +
      27 * tempContrast,
      10, 99
    ));

    // Density Score: rewards clear line/detail presence balanced with breathing room
    var edgePart = clamp(edgePixelRatio / 0.24, 0, 1);
    var gradPart = clamp(meanGradient / 0.11, 0, 1);
    var breathPart = 1 - Math.abs(whitespaceRatio - 0.35) / 0.65;
    var denScore = Math.round(clamp(
      42 * edgePart +
      30 * gradPart +
      28 * clamp(breathPart, 0.1, 1),
      10, 99
    ));

    // Saliency Focus Score
    var saliencyScore = Math.round(clamp(
      55 * clamp((concentrationRatio - 0.18) / 0.38, 0, 1) +
      45 * clamp((peaks[0] ? peaks[0].intensity / 95 : 0.4), 0, 1),
      12, 99
    ));

    var overallScore = Math.round(clamp(
      satScore * 0.24 +
      valScore * 0.28 +
      hueScore * 0.18 +
      denScore * 0.20 +
      saliencyScore * 0.10,
      10, 99
    ));

    var palette = extractDominantColors(data, mask, visibleCount);

    var warmPct = (warmWeight + coolWeight + neutralWeight) > 0
      ? roundPercentagesTo100([warmWeight, coolWeight, neutralWeight])
      : [0, 0, 100];

    var satDistPcts = roundPercentagesTo100(satBuckets);
    var toneTriadPcts = roundPercentagesTo100([shadowCount, midCount, highlightCount]);

    var measuredObj = {
      satMeanPct: Number((meanSat * 100).toFixed(1)),
      satHighPct: Number((highSatRatio * 100).toFixed(1)),
      satStdPct: Number((satStd * 100).toFixed(1)),
      satDistPcts: satDistPcts,

      valMeanPct: Number((meanLum * 100).toFixed(1)),
      valContrastPct: Number((rmsContrast * 100).toFixed(1)),
      valRangePct: Number((dynamicRange * 100).toFixed(1)),
      valBins: Array.prototype.slice.call(valBins),
      toneTriadPcts: toneTriadPcts,

      hueEntropyPct: Number((hueEntropy * 100).toFixed(1)),
      hueChromaticPct: Number((chromaticRatio * 100).toFixed(1)),
      warmCoolPcts: warmPct, // [warm, cool, transition]
      hueHist: Array.prototype.slice.call(hueHist),
      palette: palette,

      edgeRatioPct: Number((edgePixelRatio * 100).toFixed(1)),
      meanGradientPct: Number((meanGradient * 100).toFixed(1)),
      whitespacePct: Number((whitespaceRatio * 100).toFixed(1)),
      densityGrid: densityGrid,
      densityGridMax: densityGridMax
    };

    var concentrationPctVal = Number((concentrationRatio * 100).toFixed(1));
    var advice = buildSaliencyAdvice(measuredObj, {
      saliency: saliencyScore,
      val: valScore,
      sat: satScore,
      hue: hueScore,
      den: denScore
    }, {
      factorPcts: factorPcts,
      peaks: peaks,
      gridPcts: salGridPcts,
      concentrationPct: concentrationPctVal
    });

    return {
      dimensions: { origW: origW, origH: origH, width: w, height: h, visiblePixels: visibleCount },
      scores: {
        overall: overallScore,
        sat: satScore,
        val: valScore,
        hue: hueScore,
        den: denScore,
        saliency: saliencyScore
      },
      measured: measuredObj,
      dtm: {
        labels: dtmLabels,
        percentages: dtmPcts,
        centerDominantIdx: dtmCenterCounts.indexOf(Math.max.apply(null, dtmCenterCounts)),
        meta: DTM_META
      },
      saliency: {
        map: saliencyMap,
        factorPcts: factorPcts, // [lum, color, sat, edge, surround]
        peaks: peaks,
        gridPcts: salGridPcts,
        concentrationPct: concentrationPctVal,
        advice: advice
      },
      rawBuffers: {
        rgba: data,
        lum: lum,
        grad: grad,
        mask: mask
      }
    };
  }

  /**
   * Generates actionable, pixel-data-driven recommendations to strengthen visual focus.
   */
  function buildSaliencyAdvice(m, scores, sal) {
    var items = [];
    var fp = sal.factorPcts; // [0:명도대비, 1:색상대비, 2:채도대비, 3:에지밀도, 4:주변차이]
    var peaks = sal.peaks;
    var topZone = peaks[0] ? peaks[0].zone : '중심 영역';

    // 1. Luminance contrast check
    if (m.valContrastPct < 19 || fp[0] < 21) {
      items.push({
        level: 'priority',
        tag: '명암 대비 강화',
        title: '주 피사체 주변의 명도 차이를 벌려 시선 고정력을 높이세요',
        detail: '현재 RMS 명암 대비는 ' + m.valContrastPct + '%이며 시선 영역 내 명도 대비 기여도는 ' + fp[0].toFixed(1) + '%입니다. ' +
          topZone + ' 부근의 하이라이트나 그림자 경계를 더 또렷하게 분리하면 시선이 즉각적으로 모입니다.'
      });
    } else if (m.valRangePct < 60) {
      items.push({
        level: 'tip',
        tag: '명암 폭 확장',
        title: '핵심 포컬 포인트에 가장 밝거나 가장 어두운 톤을 배치하세요',
        detail: '전체 명암 다이내믹 레인지가 ' + m.valRangePct + '%로 비교적 좁은 편입니다. 주역 부위에 핵심 역광(림 라이트)이나 깊은 폐색 음영(AO)을 추가하면 입체감이 커집니다.'
      });
    }

    // 2. Saturation hierarchy check
    if (m.satMeanPct > 52 && m.satStdPct < 20) {
      items.push({
        level: 'priority',
        tag: '채도 강약 조절',
        title: '배경과 주변부의 채도를 낮춰 주역 색채를 분리하세요',
        detail: '평균 채도가 ' + m.satMeanPct + '%로 전반적으로 높고 채도 편차(' + m.satStdPct + '%)가 작아 색채끼리 시선을 경쟁하고 있습니다. 주변부 채도를 한 단계 낮추면 ' + topZone + '의 포인트 컬러가 선명하게 부각됩니다.'
      });
    } else if (fp[2] < 15 && m.hueChromaticPct >= 20) {
      items.push({
        level: 'tip',
        tag: '채도 포인트 집중',
        title: '초점 부위에 상대적으로 높은 채도 액센트를 집중해 보세요',
        detail: '시선 집중 영역에서 채도 대비 기여도가 ' + fp[2].toFixed(1) + '%로 낮게 측정되었습니다. 주변 톤은 차분하게 유지하고 핵심 디테일에만 선명한 채도를 주면 시선 유도가 강해집니다.'
      });
    }

    // 3. Color temperature / opponent color contrast
    var warm = m.warmCoolPcts[0];
    var cool = m.warmCoolPcts[1];
    if (m.hueChromaticPct >= 20 && (Math.abs(warm - cool) > 65 || fp[1] < 17)) {
      items.push({
        level: 'tip',
        tag: '색상·색온도 대비',
        title: '배경과 피사체 사이에 보색 또는 한난(따뜻함/차가움) 대비를 활용하세요',
        detail: '난색(' + warm.toFixed(0) + '%)·한색(' + cool.toFixed(0) + '%) 중 한쪽에 치우치거나 색상 대비 기여도(' + fp[1].toFixed(1) + '%)가 완만합니다. 주역 부위에 반대 색온도의 작은 포인트를 넣으면 주목도가 상승합니다.'
      });
    }

    // 4. Visual density & whitespace balance
    if (m.whitespacePct < 24 && sal.concentrationPct < 34) {
      items.push({
        level: 'priority',
        tag: '밀도 및 여백 정리',
        title: '비중이 낮은 배경의 선화·텍스처 밀도를 덜어내어 시각적 호흡을 만드세요',
        detail: '여백(저밀도 영역) 비율이 ' + m.whitespacePct + '%로 낮아 화면 전체의 정보 밀도가 팽팽합니다. 외곽이나 배경 디테일을 단순화하면 시선이 핵심 실루엣으로 자연스럽게 수렴합니다.'
      });
    } else if (m.edgeRatioPct < 9 || fp[3] < 12) {
      items.push({
        level: 'tip',
        tag: '윤곽·디테일 집중',
        title: '시선을 고정할 지점의 선명도와 에지 디테일을 보강하세요',
        detail: '전체 에지 비율이 ' + m.edgeRatioPct + '%(에지 기여도 ' + fp[3].toFixed(1) + '%)로 부드러운 편입니다. 눈·얼굴·주요 소품 등 초점 영역에만 날카로운 경계와 미세 디테일을 몰아주면 시선 체류 시간이 길어집니다.'
      });
    }

    // 5. Competing focal points or edge-heavy attention
    if (peaks.length >= 2 && (peaks[0].intensity - peaks[1].intensity) <= 10 && sal.concentrationPct < 36) {
      items.push({
        level: 'priority',
        tag: '시선 분산 완화',
        title: '1순위(' + peaks[0].zone + ')와 2순위(' + peaks[1].zone + ') 초점 간 위계를 분명히 나누세요',
        detail: '1순위 강도(' + peaks[0].intensity + ')와 2순위 강도(' + peaks[1].intensity + ')의 격차가 작아 시선이 양분될 수 있습니다. 부차적 요소의 명암·선명도를 살짝 누르면 주제가 훨씬 강하게 읽힙니다.'
      });
    }

    // Check outer corner attention vs center
    var cornerAttention = sal.gridPcts[0] + sal.gridPcts[2] + sal.gridPcts[6] + sal.gridPcts[8];
    if (cornerAttention > 44) {
      items.push({
        level: 'tip',
        tag: '주변부 비네팅·프레이밍',
        title: '네 모서리 구역의 시선 분산(' + cornerAttention.toFixed(1) + '%)을 안쪽으로 모아주세요',
        detail: '화면 외곽 모서리에 시선 에너지가 다소 흩어져 있습니다. 외곽 톤을 살짝 어둡게 누르거나 시선 유도선(리딩 라인)을 중심부로 향하게 배치하면 집중력이 올라갑니다.'
      });
    }

    // Positive reinforcement if already strong or fewer than 3 items
    if (items.length < 3) {
      var factorNames = ['명도 대비', '색상 대비', '채도 대비', '에지 밀도', '주변 시각 차이'];
      var topFactorIdx = fp.indexOf(Math.max.apply(null, fp));
      items.push({
        level: 'good',
        tag: '현재 강점 유지',
        title: factorNames[topFactorIdx] + ' 중심의 시선 유도 구조가 잘 작동하고 있습니다',
        detail: '상위 15% 집중 영역에 전체 시선 에너지의 ' + sal.concentrationPct + '%가 모이며, 특히 ' +
          factorNames[topFactorIdx] + '(' + fp[topFactorIdx].toFixed(1) + '%)가 ' + topZone + '으로 시선을 효과적으로 끌고 있습니다.'
      });
    }

    return items.slice(0, 4);
  }

  /**
   * Renders the DTM color map onto targetCanvas while preserving original image structure.
   */
  function renderDtmCanvas(result, targetCanvas, structureBlendPct) {
    var w = result.dimensions.width;
    var h = result.dimensions.height;
    targetCanvas.width = w;
    targetCanvas.height = h;
    var ctx = targetCanvas.getContext('2d');
    var out = ctx.createImageData(w, h);
    var dst = out.data;

    var labels = result.dtm.labels;
    var lum = result.rawBuffers.lum;
    var grad = result.rawBuffers.grad;
    var mask = result.rawBuffers.mask;
    var blend = clamp((structureBlendPct == null ? 72 : structureBlendPct) / 100, 0, 1);

    for (var i = 0; i < labels.length; i++) {
      var p = i * 4;
      if (!mask[i]) {
        dst[p] = 10;
        dst[p + 1] = 14;
        dst[p + 2] = 22;
        dst[p + 3] = 0;
        continue;
      }
      var col = DTM_COLORS[labels[i]] || DTM_COLORS[0];
      // Preserve tonal silhouette + crisp edge contours proportionally to blend
      var shade = 1 - blend * 0.62 + blend * 0.68 * lum[i] - blend * 0.28 * grad[i];
      shade = clamp(shade, 0.24, 1.15);

      dst[p] = clamp(Math.round(col[0] * shade), 0, 255);
      dst[p + 1] = clamp(Math.round(col[1] * shade), 0, 255);
      dst[p + 2] = clamp(Math.round(col[2] * shade), 0, 255);
      dst[p + 3] = 255;
    }
    ctx.putImageData(out, 0, 0);
  }

  /**
   * Renders the Saliency Heatmap onto targetCanvas.
   * overlayMode = true -> low attention is transparent; false -> dark background.
   */
  function renderHeatmapCanvas(result, targetCanvas, overlayMode) {
    var w = result.dimensions.width;
    var h = result.dimensions.height;
    targetCanvas.width = w;
    targetCanvas.height = h;
    var ctx = targetCanvas.getContext('2d');
    var out = ctx.createImageData(w, h);
    var dst = out.data;

    var sal = result.saliency.map;
    var mask = result.rawBuffers.mask;

    for (var i = 0; i < sal.length; i++) {
      var p = i * 4;
      if (!mask[i]) {
        dst[p] = 5;
        dst[p + 1] = 7;
        dst[p + 2] = 13;
        dst[p + 3] = overlayMode ? 0 : 255;
        continue;
      }
      var rgba = heatmapColor(sal[i], overlayMode);
      dst[p] = rgba[0];
      dst[p + 1] = rgba[1];
      dst[p + 2] = rgba[2];
      dst[p + 3] = rgba[3];
    }
    ctx.putImageData(out, 0, 0);
  }

  global.IllustAnalyzer = {
    analyzeImage: analyzeImage,
    renderDtmCanvas: renderDtmCanvas,
    renderHeatmapCanvas: renderHeatmapCanvas,
    DTM_META: DTM_META
  };
})(window);
