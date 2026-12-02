/**
 * IllustScope UI Controller
 * Manages upload/drag-drop, screen transitions, analysis execution,
 * DTM visualization, and Saliency Heatmap comparison interactions.
 */
(function () {
  'use strict';

  var ALLOWED_EXT = /\.(png|jpe?g|webp)$/i;
  var ALLOWED_MIME = ['image/png', 'image/jpeg', 'image/webp'];

  var state = {
    file: null,
    objectUrl: null,
    imageEl: null,
    result: null,
    dtmMode: 'map',      // 'map' | 'split'
    hmMode: 'overlay',   // 'overlay' | 'split' | 'side' | 'only'
    splitPct: 50,
    isDraggingSplit: false
  };

  // DOM Elements
  var els = {
    fileInput: document.getElementById('fileInput'),
    uploadScreen: document.getElementById('uploadScreen'),
    workspaceScreen: document.getElementById('workspaceScreen'),
    workspaceActions: document.getElementById('workspaceActions'),
    dropzone: document.getElementById('dropzone'),
    workspaceDropTarget: document.getElementById('workspaceDropTarget'),

    errorBanner: document.getElementById('errorBanner'),
    errorBannerMsg: document.getElementById('errorBannerMsg'),
    closeErrorBtn: document.getElementById('closeErrorBtn'),

    pillFileName: document.getElementById('pillFileName'),
    pillFileMeta: document.getElementById('pillFileMeta'),
    previewImage: document.getElementById('previewImage'),
    previewStage: document.getElementById('previewStage'),
    previewResolution: document.getElementById('previewResolution'),
    toggleCheckerBtn: document.getElementById('toggleCheckerBtn'),

    metaName: document.getElementById('metaName'),
    metaSize: document.getElementById('metaSize'),
    metaType: document.getElementById('metaType'),
    metaAnalysisDim: document.getElementById('metaAnalysisDim'),

    replaceImageBtn: document.getElementById('replaceImageBtn'),
    replaceImageBtn2: document.getElementById('replaceImageBtn2'),
    pasteUploadBtn: document.getElementById('pasteUploadBtn'),
    pasteHeaderBtn: document.getElementById('pasteHeaderBtn'),
    deleteImageBtn: document.getElementById('deleteImageBtn'),
    deleteImageBtn2: document.getElementById('deleteImageBtn2'),

    headerAnalyzeBtn: document.getElementById('headerAnalyzeBtn'),
    headerAnalyzeLabel: document.getElementById('headerAnalyzeLabel'),
    mainAnalyzeBtn: document.getElementById('mainAnalyzeBtn'),
    mainAnalyzeLabel: document.getElementById('mainAnalyzeLabel'),
    ctaAnalyzeBtn: document.getElementById('ctaAnalyzeBtn'),
    reanalyzeBtn: document.getElementById('reanalyzeBtn'),

    preAnalysisBox: document.getElementById('preAnalysisBox'),
    analyzingBox: document.getElementById('analyzingBox'),
    analyzingStepText: document.getElementById('analyzingStepText'),
    impactResultsBox: document.getElementById('impactResultsBox'),
    analysisSections: document.getElementById('analysisSections'),

    // Section 1
    overallGaugeArc: document.getElementById('overallGaugeArc'),
    overallScoreValue: document.getElementById('overallScoreValue'),
    overallGradeBadge: document.getElementById('overallGradeBadge'),
    overallVerdictTitle: document.getElementById('overallVerdictTitle'),
    overallVerdictDesc: document.getElementById('overallVerdictDesc'),
    scoreSat: document.getElementById('scoreSat'),
    scoreVal: document.getElementById('scoreVal'),
    scoreHue: document.getElementById('scoreHue'),
    scoreDen: document.getElementById('scoreDen'),
    barSat: document.getElementById('barSat'),
    barVal: document.getElementById('barVal'),
    barHue: document.getElementById('barHue'),
    barDen: document.getElementById('barDen'),
    measuredSatMini: document.getElementById('measuredSatMini'),
    measuredValMini: document.getElementById('measuredValMini'),
    measuredHueMini: document.getElementById('measuredHueMini'),
    measuredDenMini: document.getElementById('measuredDenMini'),

    // Section 2
    satMean: document.getElementById('satMean'),
    satHigh: document.getElementById('satHigh'),
    satStd: document.getElementById('satStd'),
    satDistBars: document.getElementById('satDistBars'),
    satNote: document.getElementById('satNote'),

    valMean: document.getElementById('valMean'),
    valContrast: document.getElementById('valContrast'),
    valRange: document.getElementById('valRange'),
    valHistCanvas: document.getElementById('valHistCanvas'),
    valTriad: document.getElementById('valTriad'),
    valNote: document.getElementById('valNote'),

    hueEntropy: document.getElementById('hueEntropy'),
    hueChromatic: document.getElementById('hueChromatic'),
    hueTemp: document.getElementById('hueTemp'),
    hueSpectrumCanvas: document.getElementById('hueSpectrumCanvas'),
    paletteSwatches: document.getElementById('paletteSwatches'),
    hueNote: document.getElementById('hueNote'),

    denEdgeRatio: document.getElementById('denEdgeRatio'),
    denGradient: document.getElementById('denGradient'),
    denWhitespace: document.getElementById('denWhitespace'),
    densityGrid3x3: document.getElementById('densityGrid3x3'),
    denNote: document.getElementById('denNote'),

    // Section 3 (DTM)
    dtmStage: document.getElementById('dtmStage'),
    dtmSideOriginal: document.getElementById('dtmSideOriginal'),
    dtmOriginalRef: document.getElementById('dtmOriginalRef'),
    dtmCanvas: document.getElementById('dtmCanvas'),
    dtmStructureSlider: document.getElementById('dtmStructureSlider'),
    dtmStructureVal: document.getElementById('dtmStructureVal'),
    dtmStackedBar: document.getElementById('dtmStackedBar'),
    dtmInlineSummary: document.getElementById('dtmInlineSummary'),
    dtmBreakdownList: document.getElementById('dtmBreakdownList'),
    dtmSpatialInsight: document.getElementById('dtmSpatialInsight'),
    downloadDtmBtn: document.getElementById('downloadDtmBtn'),

    // Section 4 & 5 (Saliency)
    hmCompareBox: document.getElementById('hmCompareBox'),
    hmBaseImage: document.getElementById('hmBaseImage'),
    hmClipLayer: document.getElementById('hmClipLayer'),
    heatmapCanvas: document.getElementById('heatmapCanvas'),
    peaksOverlayCanvas: document.getElementById('peaksOverlayCanvas'),
    splitDivider: document.getElementById('splitDivider'),
    hmSideBox: document.getElementById('hmSideBox'),
    hmSideOriginalImg: document.getElementById('hmSideOriginalImg'),
    heatmapSideCanvas: document.getElementById('heatmapSideCanvas'),
    heatmapOpacitySlider: document.getElementById('heatmapOpacitySlider'),
    heatmapOpacityVal: document.getElementById('heatmapOpacityVal'),
    showPeaksToggle: document.getElementById('showPeaksToggle'),
    downloadHeatmapBtn: document.getElementById('downloadHeatmapBtn'),

    saliencyScore: document.getElementById('saliencyScore'),
    saliencyPattern: document.getElementById('saliencyPattern'),
    saliencySummary: document.getElementById('saliencySummary'),
    saliencyFactorBars: document.getElementById('saliencyFactorBars'),
    focalPeaksList: document.getElementById('focalPeaksList'),
    attentionGrid3x3: document.getElementById('attentionGrid3x3'),
    saliencyAdviceList: document.getElementById('saliencyAdviceList')
  };

  function showError(msg) {
    els.errorBannerMsg.textContent = msg;
    els.errorBanner.hidden = false;
  }

  function hideError() {
    els.errorBanner.hidden = true;
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB';
    return (bytes / (1024 * 1024)).toFixed(2) + ' MB';
  }

  function isSupportedImageFile(file) {
    if (!file) return false;
    var okMime = file.type && ALLOWED_MIME.indexOf(file.type.toLowerCase()) !== -1;
    var okExt = file.name && ALLOWED_EXT.test(file.name);
    return Boolean(okMime || okExt);
  }

  function handleSelectedFile(file) {
    hideError();
    if (!file) return;
    if (!isSupportedImageFile(file)) {
      showError('지원하지 않는 파일 형식입니다. PNG, JPG, JPEG, WEBP 이미지 파일만 업로드할 수 있습니다.');
      return;
    }

    if (state.objectUrl) {
      URL.revokeObjectURL(state.objectUrl);
    }

    var url = URL.createObjectURL(file);
    var img = new Image();
    img.onload = function () {
      state.file = file;
      state.objectUrl = url;
      state.imageEl = img;
      state.result = null;

      enterWorkspaceScreen();
    };
    img.onerror = function () {
      URL.revokeObjectURL(url);
      showError('이미지를 불러오지 못했습니다. 손상되지 않은 PNG, JPG, JPEG, WEBP 파일인지 확인해주세요.');
    };
    img.src = url;
  }

  function enterWorkspaceScreen() {
    var file = state.file;
    var img = state.imageEl;
    var w = img.naturalWidth;
    var h = img.naturalHeight;
    var extLabel = (file.name.split('.').pop() || 'IMG').toUpperCase();

    els.uploadScreen.hidden = true;
    els.workspaceScreen.hidden = false;
    els.workspaceActions.hidden = false;

    els.previewImage.src = state.objectUrl;
    els.dtmOriginalRef.src = state.objectUrl;
    els.hmBaseImage.src = state.objectUrl;
    els.hmSideOriginalImg.src = state.objectUrl;

    els.pillFileName.textContent = file.name;
    els.pillFileMeta.textContent = w + '×' + h + ' · ' + formatBytes(file.size);

    els.previewResolution.textContent = '원본 해상도 ' + w + ' × ' + h + ' px';
    els.metaName.textContent = file.name;
    els.metaName.title = file.name;
    els.metaSize.textContent = w + ' × ' + h + ' px (' + (w / Math.max(1, h)).toFixed(2) + ':1)';
    els.metaType.textContent = extLabel + ' · ' + formatBytes(file.size);
    els.metaAnalysisDim.textContent = '분석 대기 중';

    resetAnalysisPanelsToReady();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function resetAnalysisPanelsToReady() {
    els.preAnalysisBox.hidden = false;
    els.analyzingBox.hidden = true;
    els.impactResultsBox.hidden = true;
    els.analysisSections.hidden = true;

    els.headerAnalyzeLabel.textContent = '분석 시작';
    els.mainAnalyzeLabel.textContent = '분석 시작';
  }

  function deleteCurrentImage() {
    hideError();
    if (state.objectUrl) {
      URL.revokeObjectURL(state.objectUrl);
    }
    state.file = null;
    state.objectUrl = null;
    state.imageEl = null;
    state.result = null;
    els.fileInput.value = '';
    els.previewImage.removeAttribute('src');

    els.workspaceScreen.hidden = true;
    els.workspaceActions.hidden = true;
    els.uploadScreen.hidden = false;
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  function runAnalysis() {
    if (!state.imageEl) return;
    hideError();

    els.preAnalysisBox.hidden = true;
    els.impactResultsBox.hidden = true;
    els.analysisSections.hidden = true;
    els.analyzingBox.hidden = false;
    els.analyzingStepText.textContent = 'RGB/HSV 색공간 변환 및 에지·명암 실측 중...';

    // Allow browser to paint loading state before running synchronous pixel pipeline
    requestAnimationFrame(function () {
      setTimeout(function () {
        try {
          els.analyzingStepText.textContent = 'DTM 영역 분할 및 시선 집중도 다중 대비 연산 중...';
          var result = window.IllustAnalyzer.analyzeImage(state.imageEl);
          state.result = result;
          renderAllResults(result);
        } catch (err) {
          console.error(err);
          resetAnalysisPanelsToReady();
          showError('이미지 픽셀 분석 중 오류가 발생했습니다: ' + (err && err.message ? err.message : '알 수 없는 오류'));
        }
      }, 60);
    });
  }

  function getOverallVerdict(score) {
    if (score >= 85) {
      return {
        grade: 'S',
        color: '#88b3a0',
        title: '매우 강렬한 시각적 임팩트',
        desc: '명암 대비, 색채 에너지, 디테일 밀도와 시선 유도가 모두 탁월하게 균형을 이루는 완성도 높은 화면입니다.'
      };
    }
    if (score >= 72) {
      return {
        grade: 'A',
        color: '#a3b3c9',
        title: '우수한 시각적 전달력',
        desc: '주제 영역의 시선 집중이 분명하며 색채와 명도 구조가 안정적으로 설계되어 있습니다.'
      };
    }
    if (score >= 56) {
      return {
        grade: 'B',
        color: '#89a7bd',
        title: '안정적인 균형형 구성',
        desc: '전체적인 조화가 양호하나, 핵심 포컬 포인트의 명암 대비나 채도 강약을 강화하면 임팩트를 더 높일 수 있습니다.'
      };
    }
    if (score >= 40) {
      return {
        grade: 'C',
        color: '#bfa37a',
        title: '차분하거나 완만한 시각 대비',
        desc: '톤 변화가 절제되어 있습니다. 의도된 파스텔/로키 연출이 아니라면 주역 영역에 명도·채도 포인트를 보강해 보세요.'
      };
    }
    return {
      grade: 'D',
      color: '#bf8089',
      title: '낮은 시각적 대비 및 집중도',
      desc: '화면 전반의 명도·채도·밀도 편차가 작아 시선 고정 지점이 약합니다. 핵심 실루엣의 대비를 높이는 것을 권장합니다.'
    };
  }

  function renderAllResults(res) {
    els.analyzingBox.hidden = true;
    els.impactResultsBox.hidden = false;
    els.analysisSections.hidden = false;

    els.headerAnalyzeLabel.textContent = '다시 분석';
    els.mainAnalyzeLabel.textContent = '다시 분석';
    els.metaAnalysisDim.textContent =
      res.dimensions.width + ' × ' + res.dimensions.height + ' (' + res.dimensions.visiblePixels.toLocaleString() + ' px)';

    renderSection1Scores(res);
    renderSection2Details(res);
    renderSection3Dtm(res);
    renderSection4And5Saliency(res);
  }

  function renderSection1Scores(res) {
    var s = res.scores;
    var m = res.measured;
    var verdict = getOverallVerdict(s.overall);

    var circumference = 2 * Math.PI * 56; // 351.86
    var offset = circumference * (1 - s.overall / 100);
    els.overallGaugeArc.style.strokeDashoffset = offset.toFixed(2);
    els.overallGaugeArc.style.stroke = verdict.color;

    els.overallScoreValue.textContent = s.overall;
    els.overallGradeBadge.textContent = verdict.grade;
    els.overallGradeBadge.style.borderColor = verdict.color;
    els.overallGradeBadge.style.color = verdict.color;
    els.overallVerdictTitle.textContent = verdict.title;
    els.overallVerdictDesc.textContent = verdict.desc;

    els.scoreSat.textContent = s.sat;
    els.scoreVal.textContent = s.val;
    els.scoreHue.textContent = s.hue;
    els.scoreDen.textContent = s.den;

    els.barSat.style.width = s.sat + '%';
    els.barVal.style.width = s.val + '%';
    els.barHue.style.width = s.hue + '%';
    els.barDen.style.width = s.den + '%';

    els.measuredSatMini.textContent = '평균 채도 ' + m.satMeanPct + '%';
    els.measuredValMini.textContent = 'RMS 대비 ' + m.valContrastPct + '%';
    els.measuredHueMini.textContent = '색조 다양성 ' + m.hueEntropyPct + '%';
    els.measuredDenMini.textContent = '에지 비율 ' + m.edgeRatioPct + '%';
  }

  function renderSection2Details(res) {
    var m = res.measured;

    // 1) Saturation
    els.satMean.textContent = m.satMeanPct + '%';
    els.satHigh.textContent = m.satHighPct + '%';
    els.satStd.textContent = m.satStdPct + '%';

    var satLabels = ['저채도 (0–20%)', '중저채도 (20–45%)', '선명 (45–70%)', '고채도 (70%+)'];
    els.satDistBars.innerHTML = m.satDistPcts.map(function (pct, idx) {
      return (
        '<div class="dist-row">' +
          '<span class="dist-row-label">' + satLabels[idx] + '</span>' +
          '<div class="dist-track"><div class="dist-fill" style="width:' + pct + '%"></div></div>' +
          '<span class="dist-pct">' + pct.toFixed(1) + '%</span>' +
        '</div>'
      );
    }).join('');

    els.satNote.textContent = m.satHighPct >= 30
      ? '고채도 픽셀 비중이 높아 생동감과 즉각적인 시선 흡입력이 강한 색채 구성입니다.'
      : m.satMeanPct < 24
        ? '무채색·저채도 기반의 차분한 톤입니다. 핵심 오브젝트에만 채도를 집중하는 전략에 유리합니다.'
        : '중간 채도와 포인트 채도가 고르게 분포하여 눈의 피로도를 낮추면서도 색채 균형을 유지합니다.';

    // 2) Value / Luminance
    els.valMean.textContent = m.valMeanPct + '%';
    els.valContrast.textContent = m.valContrastPct + '%';
    els.valRange.textContent = m.valRangePct + '%';

    drawValueHistogram(els.valHistCanvas, m.valBins);
    els.valTriad.innerHTML =
      '<span class="tone-pill">암부 ' + m.toneTriadPcts[0].toFixed(1) + '%</span>' +
      '<span class="tone-pill">중간톤 ' + m.toneTriadPcts[1].toFixed(1) + '%</span>' +
      '<span class="tone-pill">명부 ' + m.toneTriadPcts[2].toFixed(1) + '%</span>';

    els.valNote.textContent = m.valContrastPct >= 22
      ? '명암 대비(RMS ' + m.valContrastPct + '%)가 뚜렷해 피사체 입체감과 실루엣 가독성이 우수합니다.'
      : '명암 폭이 부드럽고 완만하여 몽환적이거나 평온한 분위기를 형성합니다.';

    // 3) Hue & Palette
    els.hueEntropy.textContent = m.hueEntropyPct + '%';
    els.hueChromatic.textContent = m.hueChromaticPct + '%';
    els.hueTemp.textContent = m.warmCoolPcts[0].toFixed(0) + '% / ' + m.warmCoolPcts[1].toFixed(0) + '%';

    drawHueSpectrum(els.hueSpectrumCanvas, m.hueHist);
    els.paletteSwatches.innerHTML = m.palette.map(function (sw) {
      return (
        '<div class="swatch-chip">' +
          '<span class="swatch-dot" style="background:' + sw.hex + '"></span>' +
          '<div class="swatch-info">' +
            '<span>' + sw.hex + '</span>' +
            '<span class="swatch-pct">' + sw.pct.toFixed(1) + '%</span>' +
          '</div>' +
        '</div>'
      );
    }).join('');

    var tempMsg = m.warmCoolPcts[0] > m.warmCoolPcts[1] + 18
      ? '난색 계열 비중이 높아 따뜻하고 역동적인 인상을 줍니다.'
      : m.warmCoolPcts[1] > m.warmCoolPcts[0] + 18
        ? '한색 계열 비중이 높아 차분하고 깊이감 있는 분위기를 만듭니다.'
        : '난색과 한색이 공존하여 색온도 대비가 자연스럽게 형성됩니다.';
    els.hueNote.textContent = m.hueChromaticPct < 15
      ? '유채색 면적이 낮아 모노톤·수묵·흑백 중심의 명도 주도 일러스트입니다.'
      : tempMsg;

    // 4) Visual Density
    els.denEdgeRatio.textContent = m.edgeRatioPct + '%';
    els.denGradient.textContent = m.meanGradientPct + '%';
    els.denWhitespace.textContent = m.whitespacePct + '%';

    var gridNames = ['좌상', '중상', '우상', '좌중', '중앙', '우중', '좌하', '중하', '우하'];
    els.densityGrid3x3.innerHTML = m.densityGrid.map(function (val, idx) {
      var rel = Math.round((val / m.densityGridMax) * 100);
      var alpha = (0.10 + (rel / 100) * 0.44).toFixed(2);
      return (
        '<div class="grid-cell" style="background:rgba(196, 149, 88, ' + alpha + ')">' +
          '<span class="grid-cell-pos">' + gridNames[idx] + '</span>' +
          '<strong>' + (val * 100).toFixed(1) + '</strong>' +
        '</div>'
      );
    }).join('');

    els.denNote.textContent = m.whitespacePct >= 30
      ? '디테일 집중 영역과 여백(' + m.whitespacePct + '%)이 적절히 공존해 시각적 호흡이 쾌적합니다.'
      : '화면 전체에 선화·질감 밀도가 촘촘하게 채워져 풍부한 정보량을 전달합니다.';
  }

  function drawValueHistogram(canvas, bins) {
    var ctx = canvas.getContext('2d');
    var w = canvas.width;
    var h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    var maxBin = Math.max.apply(null, bins) || 1;
    var barW = w / bins.length;
    for (var i = 0; i < bins.length; i++) {
      var normH = (bins[i] / maxBin) * (h - 14);
      var lumShade = Math.round(72 + (i / 15) * 150);
      ctx.fillStyle = 'rgb(' + lumShade + ',' + (lumShade + 4) + ',' + (lumShade + 10) + ')';
      ctx.fillRect(i * barW + 2, h - normH - 4, Math.max(2, barW - 4), Math.max(2, normH));
    }
  }

  function drawHueSpectrum(canvas, hueHist) {
    var ctx = canvas.getContext('2d');
    var w = canvas.width;
    var h = canvas.height;
    ctx.clearRect(0, 0, w, h);

    var maxVal = Math.max.apply(null, hueHist) || 1;
    var barW = w / hueHist.length;
    for (var i = 0; i < hueHist.length; i++) {
      var deg = i * 15 + 7.5;
      var normH = (hueHist[i] / maxVal) * (h - 12);
      ctx.fillStyle = 'hsl(' + deg + ', 52%, 54%)';
      ctx.fillRect(i * barW + 1.5, h - normH - 4, Math.max(2, barW - 3), Math.max(2, normH));
    }
  }

  function renderSection3Dtm(res) {
    var structureBlend = Number(els.dtmStructureSlider.value);
    window.IllustAnalyzer.renderDtmCanvas(res, els.dtmCanvas, structureBlend);

    var pcts = res.dtm.percentages;
    var meta = res.dtm.meta;

    // Stacked percentage bar (sums to 100.0%)
    els.dtmStackedBar.innerHTML = pcts.map(function (pct, idx) {
      var showLabel = pct >= 10 ? meta[idx].short + ' ' + pct.toFixed(1) + '%' : '';
      return (
        '<div class="stacked-seg" style="width:' + pct + '%;background:' + meta[idx].color + '" title="' +
        meta[idx].name + ': ' + pct.toFixed(1) + '%">' + showLabel + '</div>'
      );
    }).join('');

    var totalCheck = pcts.reduce(function (a, b) { return a + b; }, 0).toFixed(1);
    els.dtmInlineSummary.textContent =
      meta.map(function (m, i) { return m.short + ' ' + pcts[i].toFixed(1) + '%'; }).join(' · ') +
      ' (합계 ' + totalCheck + '%)';

    els.dtmBreakdownList.innerHTML = pcts.map(function (pct, idx) {
      return (
        '<div class="dtm-row">' +
          '<span class="legend-swatch" style="background:' + meta[idx].color + '"></span>' +
          '<div class="dtm-row-info">' +
            '<div class="dtm-row-top"><strong>' + meta[idx].name + '</strong></div>' +
            '<div class="dtm-row-track"><div class="dtm-row-fill" style="width:' + pct + '%;background:' + meta[idx].color + '"></div></div>' +
          '</div>' +
          '<span class="dtm-row-pct">' + pct.toFixed(1) + '%</span>' +
        '</div>'
      );
    }).join('');

    // Determine dominant global & center trait
    var topGlobalIdx = pcts.indexOf(Math.max.apply(null, pcts));
    var centerDomIdx = res.dtm.centerDominantIdx;
    els.dtmSpatialInsight.textContent =
      '전체 화면에서는 "' + meta[topGlobalIdx].name + '"이(가) ' + pcts[topGlobalIdx].toFixed(1) + '%로 가장 넓은 비중을 차지하며, ' +
      '화면 중앙부(주 피사체 구역)는 "' + meta[centerDomIdx].name + '" 특성이 중심 역할을 수행하고 있습니다.';
  }

  function renderSection4And5Saliency(res) {
    // Render canvases for both comparison container & side-by-side container
    var useOverlayAlpha = (state.hmMode === 'overlay');
    window.IllustAnalyzer.renderHeatmapCanvas(res, els.heatmapCanvas, useOverlayAlpha);
    window.IllustAnalyzer.renderHeatmapCanvas(res, els.heatmapSideCanvas, false);

    applyHeatmapViewMode();
    drawPeakMarkers(res);

    // Report Panel
    var salScore = res.scores.saliency;
    els.saliencyScore.textContent = salScore;

    var conc = res.saliency.concentrationPct;
    var patternText = conc >= 40
      ? '단일·고밀도 포컬 포인트형'
      : conc >= 30
        ? '균형 시선 유도형'
        : '분산 다초점 탐색형';
    els.saliencyPattern.textContent = patternText;

    var topPeak = res.saliency.peaks[0];
    els.saliencySummary.textContent = topPeak
      ? '상위 15% 영역에 전체 시선 에너지의 ' + conc + '%가 모이며, 최우선 시선 집중 지점은 ' + topPeak.zone + '(' + topPeak.xPct + '%, ' + topPeak.yPct + '%) 부근입니다.'
      : '시선 에너지가 화면 전반에 고르게 분산되어 있습니다.';

    var factorNames = [
      '명도 대비',
      '색상 대비',
      '채도 대비',
      '에지 밀도',
      '주변 영역 시각 차이'
    ];
    els.saliencyFactorBars.innerHTML = res.saliency.factorPcts.map(function (pct, idx) {
      return (
        '<div class="factor-row">' +
          '<span>' + factorNames[idx] + '</span>' +
          '<div class="factor-track"><div class="factor-fill" style="width:' + pct + '%"></div></div>' +
          '<span class="factor-pct">' + pct.toFixed(1) + '%</span>' +
        '</div>'
      );
    }).join('');

    els.focalPeaksList.innerHTML = res.saliency.peaks.length
      ? res.saliency.peaks.map(function (pk) {
          return (
            '<div class="peak-item">' +
              '<span><span class="peak-rank">' + pk.rank + '</span> ' + pk.zone + '</span>' +
              '<span class="peak-coord">(' + pk.xPct + '%, ' + pk.yPct + '%) · 강도 ' + pk.intensity + '</span>' +
            '</div>'
          );
        }).join('')
      : '<div class="peak-item">뚜렷한 단일 피크 없이 균등 분포</div>';

    var gridNames = ['좌상', '중상', '우상', '좌중', '중앙', '우중', '좌하', '중하', '우하'];
    var maxGridPct = Math.max.apply(null, res.saliency.gridPcts) || 1;
    els.attentionGrid3x3.innerHTML = res.saliency.gridPcts.map(function (pct, idx) {
      var intensity = pct / maxGridPct;
      var alpha = (0.07 + intensity * 0.45).toFixed(2);
      return (
        '<div class="grid-cell" style="background:rgba(198, 128, 88, ' + alpha + ')">' +
          '<span class="grid-cell-pos">' + gridNames[idx] + '</span>' +
          '<strong>' + pct.toFixed(1) + '%</strong>' +
        '</div>'
      );
    }).join('');

    renderSaliencyAdvice(res.saliency.advice || []);
  }

  function renderSaliencyAdvice(adviceList) {
    if (!els.saliencyAdviceList) return;
    els.saliencyAdviceList.innerHTML = adviceList.map(function (item) {
      return (
        '<article class="advice-item advice-' + item.level + '">' +
          '<div class="advice-item-head">' +
            '<span class="advice-tag">' + item.tag + '</span>' +
            '<h4>' + item.title + '</h4>' +
          '</div>' +
          '<p>' + item.detail + '</p>' +
        '</article>'
      );
    }).join('');
  }

  function applyHeatmapViewMode() {
    var mode = state.hmMode;
    var opacity = Number(els.heatmapOpacitySlider.value) / 100;

    if (mode === 'side') {
      els.hmCompareBox.hidden = true;
      els.hmSideBox.hidden = false;
    } else {
      els.hmCompareBox.hidden = false;
      els.hmSideBox.hidden = true;

      if (state.result) {
        // Overlay uses transparent low-attention; Split & Only use dark-ground heatmap for crisp comparison
        var overlayAlpha = (mode === 'overlay');
        window.IllustAnalyzer.renderHeatmapCanvas(state.result, els.heatmapCanvas, overlayAlpha);
      }

      if (mode === 'overlay') {
        els.hmBaseImage.style.opacity = '1';
        els.hmClipLayer.style.opacity = String(opacity);
        els.hmClipLayer.style.clipPath = 'inset(0 0 0 0)';
        els.splitDivider.hidden = true;
      } else if (mode === 'split') {
        els.hmBaseImage.style.opacity = '1';
        els.hmClipLayer.style.opacity = String(Math.max(0.75, opacity));
        els.hmClipLayer.style.clipPath = 'inset(0 0 0 ' + state.splitPct + '%)';
        els.splitDivider.hidden = false;
        els.splitDivider.style.left = state.splitPct + '%';
      } else if (mode === 'only') {
        els.hmBaseImage.style.opacity = '0';
        els.hmClipLayer.style.opacity = '1';
        els.hmClipLayer.style.clipPath = 'inset(0 0 0 0)';
        els.splitDivider.hidden = true;
      }
    }
  }

  function drawPeakMarkers(res) {
    var canvas = els.peaksOverlayCanvas;
    canvas.width = res.dimensions.width;
    canvas.height = res.dimensions.height;
    var ctx = canvas.getContext('2d');
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    if (!els.showPeaksToggle.checked || state.hmMode === 'side') return;

    res.saliency.peaks.forEach(function (pk) {
      var cx = pk.xNorm * canvas.width;
      var cy = pk.yNorm * canvas.height;
      var r = Math.max(10, Math.min(canvas.width, canvas.height) * 0.038);

      ctx.beginPath();
      ctx.arc(cx, cy, r + 3, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(236, 238, 242, 0.9)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(cx, cy, r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(20, 22, 27, 0.88)';
      ctx.fill();

      ctx.fillStyle = '#eceef2';
      ctx.font = 'bold ' + Math.max(10, Math.round(r * 0.95)) + 'px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('#' + pk.rank, cx, cy + 0.5);
    });
  }

  function downloadCanvasPng(canvas, suffix) {
    if (!state.file) return;
    var baseName = state.file.name.replace(/\.[^.]+$/, '');
    var link = document.createElement('a');
    link.download = baseName + '_' + suffix + '.png';
    link.href = canvas.toDataURL('image/png');
    link.click();
  }

  // =========================================================================
  // Event Wiring
  // =========================================================================
  function triggerFilePicker() {
    els.fileInput.click();
  }

  els.fileInput.addEventListener('change', function (e) {
    if (e.target.files && e.target.files[0]) {
      handleSelectedFile(e.target.files[0]);
    }
  });

  els.dropzone.addEventListener('click', triggerFilePicker);
  els.dropzone.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      triggerFilePicker();
    }
  });

  function wireDragDrop(targetEl) {
    ['dragenter', 'dragover'].forEach(function (evtName) {
      targetEl.addEventListener(evtName, function (e) {
        e.preventDefault();
        e.stopPropagation();
        targetEl.classList.add('drag-active');
      });
    });
    ['dragleave', 'drop'].forEach(function (evtName) {
      targetEl.addEventListener(evtName, function (e) {
        e.preventDefault();
        e.stopPropagation();
        targetEl.classList.remove('drag-active');
      });
    });
    targetEl.addEventListener('drop', function (e) {
      var files = e.dataTransfer && e.dataTransfer.files;
      if (files && files[0]) {
        handleSelectedFile(files[0]);
      }
    });
  }

  wireDragDrop(els.dropzone);
  wireDragDrop(els.workspaceDropTarget);

  // Prevent browser from navigating away if user drops slightly outside dropzone
  window.addEventListener('dragover', function (e) { e.preventDefault(); });
  window.addEventListener('drop', function (e) { e.preventDefault(); });

  function normalizePastedFile(blob, mime) {
    if (blob && blob.name && ALLOWED_EXT.test(blob.name)) return blob;
    var ext = 'png';
    if (mime === 'image/jpeg') ext = 'jpg';
    else if (mime === 'image/webp') ext = 'webp';
    var now = new Date();
    var pad = function (n) { return n < 10 ? '0' + n : String(n); };
    var stamp = pad(now.getHours()) + pad(now.getMinutes()) + pad(now.getSeconds());
    var fileName = 'clipboard-' + stamp + '.' + ext;
    try {
      return new File([blob], fileName, { type: mime || 'image/png' });
    } catch (_) {
      blob.name = fileName;
      return blob;
    }
  }

  function handlePasteEvent(e) {
    var cd = e.clipboardData || window.clipboardData;
    if (!cd) return;

    var items = cd.items;
    if (items && items.length) {
      for (var i = 0; i < items.length; i++) {
        var item = items[i];
        if (item.kind === 'file' || (item.type && item.type.indexOf('image/') === 0)) {
          var file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleSelectedFile(normalizePastedFile(file, item.type || file.type));
            return;
          }
        }
      }
    }

    if (cd.files && cd.files.length) {
      var f = cd.files[0];
      e.preventDefault();
      handleSelectedFile(normalizePastedFile(f, f.type));
    }
  }

  async function pasteFromClipboardApi(e) {
    if (e) {
      e.preventDefault();
      e.stopPropagation();
    }
    hideError();
    if (!navigator.clipboard || !navigator.clipboard.read) {
      showError('이 환경에서는 버튼으로 클립보드에 직접 접근할 수 없습니다. 키보드의 Ctrl+V(Mac은 Cmd+V)를 눌러 이미지를 바로 붙여넣어 주세요.');
      return;
    }
    try {
      var clipItems = await navigator.clipboard.read();
      for (var i = 0; i < clipItems.length; i++) {
        var types = clipItems[i].types;
        for (var t = 0; t < types.length; t++) {
          if (types[t].indexOf('image/') === 0) {
            var blob = await clipItems[i].getType(types[t]);
            handleSelectedFile(normalizePastedFile(blob, types[t]));
            return;
          }
        }
      }
      showError('클립보드에 붙여넣을 수 있는 이미지가 없습니다. 이미지를 복사한 뒤 다시 시도하거나 Ctrl+V를 눌러주세요.');
    } catch (_) {
      showError('클립보드 읽기 권한이 허용되지 않았습니다. 화면에서 Ctrl+V를 누르면 바로 첨부됩니다.');
    }
  }

  document.addEventListener('paste', handlePasteEvent);
  if (els.pasteUploadBtn) els.pasteUploadBtn.addEventListener('click', pasteFromClipboardApi);
  if (els.pasteHeaderBtn) els.pasteHeaderBtn.addEventListener('click', pasteFromClipboardApi);

  els.closeErrorBtn.addEventListener('click', hideError);

  els.replaceImageBtn.addEventListener('click', triggerFilePicker);
  els.replaceImageBtn2.addEventListener('click', triggerFilePicker);
  els.deleteImageBtn.addEventListener('click', deleteCurrentImage);
  els.deleteImageBtn2.addEventListener('click', deleteCurrentImage);

  els.toggleCheckerBtn.addEventListener('click', function () {
    els.previewStage.classList.toggle('checker-bg');
  });

  [els.headerAnalyzeBtn, els.mainAnalyzeBtn, els.ctaAnalyzeBtn, els.reanalyzeBtn].forEach(function (btn) {
    btn.addEventListener('click', runAnalysis);
  });

  // DTM Mode & Structure Slider
  document.querySelectorAll('[data-dtm-mode]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('[data-dtm-mode]').forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
      state.dtmMode = btn.getAttribute('data-dtm-mode');
      var isSplit = state.dtmMode === 'split';
      els.dtmSideOriginal.hidden = !isSplit;
      els.dtmStage.classList.toggle('split-view', isSplit);
    });
  });

  els.dtmStructureSlider.addEventListener('input', function () {
    els.dtmStructureVal.textContent = els.dtmStructureSlider.value + '%';
    if (state.result) {
      window.IllustAnalyzer.renderDtmCanvas(state.result, els.dtmCanvas, Number(els.dtmStructureSlider.value));
    }
  });

  els.downloadDtmBtn.addEventListener('click', function () {
    downloadCanvasPng(els.dtmCanvas, 'DTM');
  });

  // Heatmap Comparison Modes & Controls
  document.querySelectorAll('[data-hm-mode]').forEach(function (btn) {
    btn.addEventListener('click', function () {
      document.querySelectorAll('[data-hm-mode]').forEach(function (b) { b.classList.remove('active'); });
      btn.classList.add('active');
      state.hmMode = btn.getAttribute('data-hm-mode');
      applyHeatmapViewMode();
      if (state.result) drawPeakMarkers(state.result);
    });
  });

  els.heatmapOpacitySlider.addEventListener('input', function () {
    els.heatmapOpacityVal.textContent = els.heatmapOpacitySlider.value + '%';
    applyHeatmapViewMode();
  });

  els.showPeaksToggle.addEventListener('change', function () {
    if (state.result) drawPeakMarkers(state.result);
  });

  els.downloadHeatmapBtn.addEventListener('click', function () {
    var canvas = state.hmMode === 'side' ? els.heatmapSideCanvas : els.heatmapCanvas;
    downloadCanvasPng(canvas, 'Saliency_Heatmap');
  });

  // Interactive Split Slider Dragging
  function updateSplitFromPointer(clientX) {
    var rect = els.hmCompareBox.getBoundingClientRect();
    if (!rect.width) return;
    var pct = ((clientX - rect.left) / rect.width) * 100;
    state.splitPct = Math.max(4, Math.min(96, pct));
    applyHeatmapViewMode();
  }

  els.splitDivider.addEventListener('mousedown', function (e) {
    e.preventDefault();
    state.isDraggingSplit = true;
  });
  els.splitDivider.addEventListener('touchstart', function (e) {
    state.isDraggingSplit = true;
    if (e.touches[0]) updateSplitFromPointer(e.touches[0].clientX);
  }, { passive: true });

  els.hmCompareBox.addEventListener('mousedown', function (e) {
    if (state.hmMode === 'split') {
      state.isDraggingSplit = true;
      updateSplitFromPointer(e.clientX);
    }
  });

  window.addEventListener('mousemove', function (e) {
    if (state.isDraggingSplit) updateSplitFromPointer(e.clientX);
  });
  window.addEventListener('touchmove', function (e) {
    if (state.isDraggingSplit && e.touches[0]) updateSplitFromPointer(e.touches[0].clientX);
  }, { passive: true });
  window.addEventListener('mouseup', function () { state.isDraggingSplit = false; });
  window.addEventListener('touchend', function () { state.isDraggingSplit = false; });
})();
