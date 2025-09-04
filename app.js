(() => {
  const $ = (id) => document.getElementById(id);

  // Elements
  const inputs = {
    currentAssets: $("currentAssets"),
    inventory: $("inventory"),
    nonCurrentAssets: $("nonCurrentAssets"),
    currentLiabilities: $("currentLiabilities"),
    nonCurrentLiabilities: $("nonCurrentLiabilities"),
    equity: $("equity"),
    interestDebt: $("interestDebt"),
    cash: $("cash"),
    // PL
    netSales: $("netSales"),
    grossProfit: $("grossProfit"),
    operatingIncome: $("operatingIncome"),
    netIncome: $("netIncome"),
    interestExpense: $("interestExpense"),
    interestIncome: $("interestIncome"),
  };

  const el = {
    totalAssets: $("totalAssets"),
    totalLiabilities: $("totalLiabilities"),
    totalEquity: $("totalEquity"),
    workingCapital: $("workingCapital"),
    balanceCheck: $("balanceCheck"),
    metrics: $("metrics"),
    insightsList: $("insightsList"),
  };

  const btnSample = $("sampleBtn");
  const btnPdf = $("pdfBtn");
  const btnReset = $("resetBtn");
  const inpPdf = $("pdfFile");
  const btnExpandAll = $("expandAll");
  const btnCollapseAll = $("collapseAll");

  // Helpers
  const toNumber = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  const pf = (ratio) =>
    Number.isFinite(ratio) ? (ratio * 100).toFixed(1) + "%" : "-";
  const nf = (n) => (Number.isFinite(n) ? n.toLocaleString("ja-JP") : "-");
  const xf = (x) => {
    if (x === Infinity) return "∞倍";
    return Number.isFinite(x) ? x.toFixed(1) + "倍" : "-";
  };

  const W = (x, max = 2.0) => {
    // Normalize width: 0..max -> 0..100%
    if (!Number.isFinite(x) || x < 0) return 0;
    const pct = Math.min((x / max) * 100, 100);
    return Math.max(pct, 0);
  };

  const load = () => {
    try {
      const raw = localStorage.getItem("fa_bs_v1");
      if (!raw) return;
      const data = JSON.parse(raw);
      Object.keys(inputs).forEach((k) => {
        if (k in data) inputs[k].value = data[k];
      });
    } catch {}
  };

  const save = () => {
    const data = {};
    Object.keys(inputs).forEach((k) => (data[k] = inputs[k].value));
    localStorage.setItem("fa_bs_v1", JSON.stringify(data));
  };

  const sample = () => {
    const s = {
      // 例：製造業（単位：百万円）
      currentAssets: 52000,
      inventory: 12000,
      nonCurrentAssets: 78000,
      currentLiabilities: 38000,
      nonCurrentLiabilities: 30000,
      equity: 62000,
      interestDebt: 28000,
      cash: 10000,
      // PL（同一単位）
      netSales: 120000,
      grossProfit: 36000,
      operatingIncome: 12000,
      netIncome: 8000,
      interestExpense: 1200,
      interestIncome: 200,
    };
    Object.entries(s).forEach(([k, v]) => (inputs[k].value = v));
    save();
    compute();
  };

  const resetAll = () => {
    Object.values(inputs).forEach((i) => (i.value = ""));
    save();
    compute();
  };

  // -------- PDF Import (client-side using PDF.js) --------
  const ensurePdfWorker = () => {
    if (!window.pdfjsLib) return false;
    try {
      const ver = '3.11.174';
      // Use local worker (no internet dependency)
      window.pdfjsLib.GlobalWorkerOptions.workerSrc = `vendor/pdfjs/${ver}/pdf.worker.min.js`;
      return true;
    } catch { return false; }
  };

  const readFileAsArrayBuffer = (file) => new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result);
    fr.onerror = rej;
    fr.readAsArrayBuffer(file);
  });

  // ---------- PDF text extraction (layout-aware) ----------
  const extractPdfLayout = async (arrayBuffer) => {
    const pdf = await window.pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const pages = [];
    for (let p = 1; p <= pdf.numPages; p++) {
      const page = await pdf.getPage(p);
      const tc = await page.getTextContent();
      // Group text items by y (line) and sort by x
      const items = tc.items.map((it) => ({
        t: it.str || '',
        x: Math.round((it.transform?.[4] || 0) * 100) / 100,
        y: Math.round((it.transform?.[5] || 0) * 100) / 100,
      })).filter(it => it.t);

      // Bucket by y with tolerance
      items.sort((a,b) => a.y === b.y ? a.x - b.x : a.y - b.y);
      const lines = [];
      const tol = 2.0; // y tolerance
      for (const it of items) {
        let line = lines.find(ln => Math.abs(ln.y - it.y) <= tol);
        if (!line) { line = { y: it.y, tokens: [] }; lines.push(line); }
        line.tokens.push({ text: it.t, x: it.x });
      }
      for (const ln of lines) ln.tokens.sort((a,b) => a.x - b.x);
      pages.push({ page: p, lines });
    }
    return pages;
  };

  const buildPlainTextFromPages = (pages) => {
    return pages.map(pg => {
      const body = pg.lines.map(ln => ln.tokens.map(t => t.text).join(' ')).join('\n');
      return `\n\n[PAGE ${pg.page}]\n${body}`;
    }).join('');
  };

  const parseNumberToken = (s) => {
    if (!s) return NaN;
    let t = String(s)
      .replace(/[\s,]/g, '')
      .replace(/[▲△−–―－]/g, '-')
      .replace(/[()]/g, (m) => (m === '(' ? '-' : ''));
    const m = t.match(/-?\d+(?:\.\d+)?/);
    return m ? Number(m[0]) : NaN;
  };

  const findLabeledNumber = (text, labels) => {
    for (const lbl of labels) {
      const idx = text.indexOf(lbl);
      if (idx >= 0) {
        const sub = text.slice(idx, idx + 200); // search window
        const m = sub.match(/[-▲△−–―－()\d\s,\.]{1,30}/g);
        if (m) {
          for (const token of m) {
            const val = parseNumberToken(token);
            if (Number.isFinite(val)) return val;
          }
        }
      }
    }
    return NaN;
  };

  const parseFinancialsFromText = (text) => {
    // Try to detect unit like "単位:百万円" etc. If found, keep it only for user info; inputs just need consistent units.
    const unitMatch = text.match(/単位[:：]\s*(兆円|億円|百万円|千円|円)/);
    const unit = unitMatch ? unitMatch[1] : null;

    const data = {};
    data.currentAssets = findLabeledNumber(text, ['流動資産']);
    data.inventory = findLabeledNumber(text, ['棚卸資産', '在庫']);
    data.nonCurrentAssets = findLabeledNumber(text, ['固定資産']);
    data.currentLiabilities = findLabeledNumber(text, ['流動負債']);
    data.nonCurrentLiabilities = findLabeledNumber(text, ['固定負債']);
    data.equity = findLabeledNumber(text, ['純資産', '自己資本']);
    data.interestDebt = findLabeledNumber(text, ['有利子負債']);
    data.cash = findLabeledNumber(text, ['現金及び現金同等物', '現金及び現金同等物等', '現金及び預金']);
    data.netSales = findLabeledNumber(text, ['売上高', '売上収益']);
    data.grossProfit = findLabeledNumber(text, ['売上総利益', '粗利']);
    data.operatingIncome = findLabeledNumber(text, ['営業利益']);
    data.netIncome = findLabeledNumber(text, ['当期純利益', '親会社株主に帰属する当期純利益']);
    data.interestExpense = findLabeledNumber(text, ['支払利息']);
    data.interestIncome = findLabeledNumber(text, ['受取利息・配当金', '受取利息及び配当金', '受取利息']);

    return { data, unit };
  };

  // Find number to the right of a label on the same line (layout-aware)
  const findRightNumberOnLine = (line, labelIndex) => {
    const labelToken = line.tokens[labelIndex];
    const after = line.tokens.slice(labelIndex + 1);
    let best = NaN; let bestDx = Infinity;
    for (const tk of after) {
      const v = parseNumberToken(tk.text);
      if (Number.isFinite(v)) {
        const dx = tk.x - labelToken.x;
        if (dx >= 0 && dx < bestDx) { best = v; bestDx = dx; }
      }
    }
    return best;
  };

  const findLabeledNumberFromLines = (pages, labels) => {
    for (const pg of pages) {
      for (const line of pg.lines) {
        for (let i = 0; i < line.tokens.length; i++) {
          const t = line.tokens[i].text;
          if (labels.some(lbl => t.includes(lbl))) {
            const vSame = findRightNumberOnLine(line, i);
            if (Number.isFinite(vSame)) return vSame;
            // Fallback: next line, first number near same x position
            const idx = pg.lines.indexOf(line);
            const next = pg.lines[idx + 1];
            if (next) {
              const labelX = line.tokens[i].x;
              let best = NaN; let bestDx = Infinity;
              for (const tk of next.tokens) {
                const v = parseNumberToken(tk.text);
                if (Number.isFinite(v)) {
                  const dx = Math.abs(tk.x - labelX);
                  if (dx < bestDx) { bestDx = dx; best = v; }
                }
              }
              if (Number.isFinite(best)) return best;
            }
          }
        }
      }
    }
    return NaN;
  };

  const parseFinancialsFromPages = (pages) => {
    const allText = buildPlainTextFromPages(pages);
    const unitMatch = allText.match(/単位[:：]\s*(兆円|億円|百万円|千円|円)/);
    const unit = unitMatch ? unitMatch[1] : null;
    const data = {};
    const pick = (labels) => findLabeledNumberFromLines(pages, labels);
    data.currentAssets = pick(['流動資産']);
    data.inventory = pick(['棚卸資産', '在庫']);
    data.nonCurrentAssets = pick(['固定資産']);
    data.currentLiabilities = pick(['流動負債']);
    data.nonCurrentLiabilities = pick(['固定負債']);
    data.equity = pick(['純資産', '自己資本']);
    data.interestDebt = pick(['有利子負債']);
    data.cash = pick(['現金及び現金同等物', '現金及び現金同等物等', '現金及び預金']);
    data.netSales = pick(['売上高', '売上収益']);
    data.grossProfit = pick(['売上総利益', '粗利']);
    data.operatingIncome = pick(['営業利益']);
    data.netIncome = pick(['当期純利益', '親会社株主に帰属する当期純利益']);
    data.interestExpense = pick(['支払利息']);
    data.interestIncome = pick(['受取利息・配当金', '受取利息及び配当金', '受取利息']);
    return { data, unit };
  };

  const importFromPdfFile = async (file) => {
    if (!ensurePdfWorker()) {
      alert('PDF.jsの読み込みに失敗しました。インターネット接続をご確認ください。');
      return;
    }
    try {
      const ab = await readFileAsArrayBuffer(file);
      // Layout-aware parse first
      const pages = await extractPdfLayout(ab);
      let { data, unit } = parseFinancialsFromPages(pages);
      // If weak result, fallback to plain text parse
      const foundCount = Object.values(data).filter(v => Number.isFinite(v)).length;
      if (foundCount < 4) {
        const plain = buildPlainTextFromPages(pages);
        ({ data, unit } = parseFinancialsFromText(plain));
      }

      // Preview and apply
      const preview = Object.entries(data).reduce((acc, [k,v]) => {
        if (Number.isFinite(v)) acc[k] = v; return acc;
      }, {});
      const ok = confirm(`以下の値を適用しますか？${unit ? `\n単位: ${unit}` : ''}\n\n` + JSON.stringify(preview, null, 2));
      if (!ok) return;

      let filled = 0;
      Object.keys(inputs).forEach((k) => {
        if (k in data && Number.isFinite(data[k])) { inputs[k].value = data[k]; filled++; }
      });
      save();
      compute();
      alert(`PDFから${filled}項目を読み込みました。${unit ? `（単位: ${unit}）` : ''}`);
    } catch (e) {
      console.error(e);
      alert('PDFの解析に失敗しました。PDFの構造により読み取れない場合があります。');
    }
  };

  // (JSONインポート機能は削除しました)

  const assess = {
    currentRatio: (x) =>
      x >= 1.5
        ? { cls: "good", hint: "150%以上は良好" }
        : x >= 1.0
        ? { cls: "warn", hint: "100%〜150%は標準〜注意" }
        : { cls: "danger", hint: "100%未満は要警戒" },
    quickRatio: (x) =>
      x >= 1.0
        ? { cls: "good", hint: "100%以上は良好" }
        : x >= 0.8
        ? { cls: "warn", hint: "80%〜100%は注意" }
        : { cls: "danger", hint: "80%未満は要警戒" },
    equityRatio: (x) =>
      x >= 0.5
        ? { cls: "good", hint: "50%以上は堅実" }
        : x >= 0.2
        ? { cls: "warn", hint: "20%〜50%は標準〜注意" }
        : { cls: "danger", hint: "20%未満は高リスク" },
    roe: (x) =>
      x >= 0.10
        ? { cls: "good", hint: "10%以上は良好" }
        : x >= 0.05
        ? { cls: "warn", hint: "5%〜10%は注意" }
        : { cls: "danger", hint: "5%未満は低水準" },
    opMargin: (x) =>
      x >= 0.10
        ? { cls: "good", hint: "10%以上は良好" }
        : x >= 0.05
        ? { cls: "warn", hint: "5%〜10%は注意" }
        : { cls: "danger", hint: "5%未満は低水準" },
    grossMargin: (x) =>
      x >= 0.30
        ? { cls: "good", hint: "30%以上は厚め（業種差あり）" }
        : x >= 0.20
        ? { cls: "warn", hint: "20%〜30%は標準" }
        : { cls: "danger", hint: "20%未満は薄め" },
    roa: (x) =>
      x >= 0.05
        ? { cls: "good", hint: "5%以上は良好" }
        : x >= 0.02
        ? { cls: "warn", hint: "2%〜5%は注意" }
        : { cls: "danger", hint: "2%未満は低水準" },
    interestCoverage: (x) =>
      x >= 5
        ? { cls: "good", hint: "5倍以上は安全" }
        : x >= 2
        ? { cls: "warn", hint: "2〜5倍は注意" }
        : { cls: "danger", hint: "2倍未満は脆弱" },
    gearingRatio: (x) =>
      x <= 0.5
        ? { cls: "good", hint: "50%以下は低レバレッジ" }
        : x <= 1.0
        ? { cls: "warn", hint: "50%〜100%は注意" }
        : { cls: "danger", hint: "100%超は高レバレッジ" },
  };

  const renderMetric = ({ key, label, value, format = "percent", widthBase = 1.0, formula, hint }) => {
    const box = document.createElement("div");
    box.className = "metric";

    const v = Number.isFinite(value) ? value : NaN;
    const assessFn = assess[key];
    const a = assessFn ? assessFn(v) : null;

    // Add class only for non-"good" states to avoid empty token errors
    if (a && a.cls && a.cls !== "good") box.classList.add(a.cls);

    const labelEl = document.createElement("div");
    labelEl.className = "label";
    // 項目名
    const labelText = document.createElement("span");
    labelText.textContent = label;
    labelEl.appendChild(labelText);
    // 目安（項目名の横）
    const assessText = a ? a.hint : hint;
    if (assessText) {
      const guideline = document.createElement("span");
      guideline.className = "guideline";
      guideline.textContent = `目安: ${assessText}`;
      labelEl.appendChild(guideline);
    }

    const valueEl = document.createElement("div");
    valueEl.className = "value";
    if (format === "percent") valueEl.textContent = pf(v);
    else if (format === "x") valueEl.textContent = xf(v);
    else valueEl.textContent = Number.isFinite(v) ? nf(v) : "-";

    // 式（項目名の下）
    if (formula) {
      const formulaEl = document.createElement("div");
      formulaEl.className = "formula";
      formulaEl.textContent = `式: ${formula}`;
      box.appendChild(formulaEl);
    }

    const bar = document.createElement("div");
    bar.className = "bar";
    const fill = document.createElement("span");
    fill.style.width = `${W(v, widthBase)}%`;
    bar.appendChild(fill);

    box.appendChild(labelEl);
    box.appendChild(valueEl);
    box.appendChild(bar);

    el.metrics.appendChild(box);
  };

  const compute = () => {
    // Read
    const CA = toNumber(inputs.currentAssets.value);
    const INV = toNumber(inputs.inventory.value);
    const NCA = toNumber(inputs.nonCurrentAssets.value);
    const CL = toNumber(inputs.currentLiabilities.value);
    const NCL = toNumber(inputs.nonCurrentLiabilities.value);
    const EQ = toNumber(inputs.equity.value);
    const IBD = toNumber(inputs.interestDebt.value);
    const CASH = toNumber(inputs.cash.value);
    // PL
    const NS = toNumber(inputs.netSales.value);
    const GP = toNumber(inputs.grossProfit.value);
    const OI = toNumber(inputs.operatingIncome.value);
    const NI = toNumber(inputs.netIncome.value);
    const IE = toNumber(inputs.interestExpense.value);
    const II = toNumber(inputs.interestIncome.value);

    const rawTA = CA + NCA;
    const TL = CL + NCL;
    // 総資産の推定: 資産側入力が空でも、負債＋純資産が入っていればそちらを採用
    const TA = rawTA === 0 && (TL + EQ) > 0 ? (TL + EQ) : rawTA;

    // 指標（KPI）計算式
    // 流動比率 = 流動資産 ÷ 流動負債
    const currentRatio = CL === 0 ? NaN : CA / CL;
    // 当座比率 = (流動資産 − 棚卸資産) ÷ 流動負債
    const quickRatio = CL === 0 ? NaN : (CA - INV) / CL;
    // 自己資本比率 = 自己資本 ÷ 総資産
    const equityRatio = TA === 0 ? NaN : EQ / TA;
    const debtRatio = TA === 0 ? NaN : TL / TA; // 参考：負債比率 = 負債 ÷ 総資産
    // ROE（自己資本利益率）= 当期純利益 ÷ 自己資本
    const roe = EQ === 0 ? NaN : NI / EQ;
    // 売上高営業利益率 = 営業利益 ÷ 売上高
    const opMargin = NS === 0 ? NaN : OI / NS;
    // 売上高総利益率 = 売上総利益 ÷ 売上高
    const grossMargin = NS === 0 ? NaN : GP / NS;
    // ROA（総資産利益率）= 当期純利益 ÷ 総資産
    const roa = TA === 0 ? NaN : NI / TA;
    // インタレストカバレッジレシオ = (営業利益 + 受取利息・配当金) ÷ 支払利息
    const interestCoverage = IE === 0
      ? (OI + II) > 0 ? Infinity : NaN
      : (OI + II) / IE;
    // ギアリング比率 = 有利子負債 ÷ 自己資本
    const gearingRatio = EQ === 0 ? NaN : IBD / EQ;
    const workingCapital = CA - CL;

    // Totals
    el.totalAssets.textContent = nf(TA);
    el.totalLiabilities.textContent = nf(TL);
    el.totalEquity.textContent = nf(EQ);
    el.workingCapital.textContent = nf(workingCapital);

    // Balance check
    const diff = TA - (TL + EQ);
    const diffAbs = Math.abs(diff);
    const tol = Math.max(1, TA * 0.005); // 0.5% or >= 1 unit
    el.balanceCheck.className = "balance-check";
    if (TA === 0 && TL === 0 && EQ === 0) {
      el.balanceCheck.textContent = "入力を開始してください。";
    } else if (diffAbs <= tol) {
      el.balanceCheck.classList.add("good");
      el.balanceCheck.textContent = "バランスOK（総資産 ≒ 負債＋純資産）";
    } else if (diffAbs <= TA * 0.02) {
      el.balanceCheck.classList.add("warn");
      el.balanceCheck.textContent = `バランス差異: ${nf(diff)}（概ね一致）`;
    } else {
      el.balanceCheck.classList.add("bad");
      el.balanceCheck.textContent = `バランス差異が大きい: ${nf(diff)}（総資産 − (負債＋純資産)）`;
    }

    // Metrics render
    el.metrics.innerHTML = "";
    // 1) 流動比率（流動資産 ÷ 流動負債）
    renderMetric({ key: "currentRatio", label: "流動比率", value: currentRatio, format: "percent", widthBase: 3.0, formula: "流動資産 ÷ 流動負債 × 100" });
    // 2) 当座比率（(流動資産 − 棚卸資産) ÷ 流動負債）
    renderMetric({ key: "quickRatio", label: "当座比率", value: quickRatio, format: "percent", widthBase: 2.0, formula: "(流動資産 − 棚卸資産) ÷ 流動負債 × 100" });
    // 3) 自己資本比率（自己資本 ÷ 総資産）
    renderMetric({ key: "equityRatio", label: "自己資本比率", value: equityRatio, format: "percent", widthBase: 1.0, formula: "自己資本 ÷ 総資産 × 100" });
    // 4) ROE（当期純利益 ÷ 自己資本）
    renderMetric({ key: "roe", label: "ROE（自己資本利益率）", value: roe, format: "percent", widthBase: 0.3, formula: "当期純利益 ÷ 自己資本 × 100" });
    // 5) 売上高営業利益率（営業利益 ÷ 売上高）
    renderMetric({ key: "opMargin", label: "売上高営業利益率", value: opMargin, format: "percent", widthBase: 0.3, formula: "営業利益 ÷ 売上高 × 100" });
    // 6) 売上高総利益率（売上総利益 ÷ 売上高）
    renderMetric({ key: "grossMargin", label: "売上高総利益率", value: grossMargin, format: "percent", widthBase: 0.6, formula: "売上総利益 ÷ 売上高 × 100" });
    // 7) ROA（当期純利益 ÷ 総資産）
    renderMetric({ key: "roa", label: "ROA（総資産利益率）", value: roa, format: "percent", widthBase: 0.2, formula: "当期純利益 ÷ 総資産 × 100" });
    // 8) インタレストカバレッジレシオ（営業利益＋受取利息・配当金 ÷ 支払利息）
    renderMetric({ key: "interestCoverage", label: "インタレストカバレッジレシオ", value: interestCoverage, format: "x", widthBase: 10, formula: "(営業利益＋受取利息・配当金) ÷ 支払利息" });
    // 9) ギアリング比率（有利子負債 ÷ 自己資本）
    renderMetric({ key: "gearingRatio", label: "ギアリング比率（有利子負債/自己資本）", value: gearingRatio, format: "percent", widthBase: 2.0, formula: "有利子負債 ÷ 自己資本 × 100" });

    // Insights
    const insights = [];
    // 流動性
    if (Number.isFinite(currentRatio)) {
      if (currentRatio >= 1.5) insights.push("短期支払能力は良好（流動比率 150%以上）");
      else if (currentRatio < 1.0) insights.push("流動比率 100%未満：短期資金繰りに注意");
    }
    if (Number.isFinite(quickRatio)) {
      if (quickRatio < 0.8) insights.push("当座比率が低め：棚卸資産依存や現金化の遅れに留意");
      else if (quickRatio >= 1.0) insights.push("当座比率は良好（100%以上）");
    }
    // 安全性
    if (Number.isFinite(equityRatio)) {
      if (equityRatio >= 0.5) insights.push("自己資本比率は堅実（50%以上）");
      else if (equityRatio < 0.2) insights.push("自己資本比率 20%未満：財務レバレッジが高い");
    }
    if (Number.isFinite(gearingRatio)) {
      if (gearingRatio > 1.0) insights.push("ギアリングが高い：有利子負債依存度が高い");
      else if (gearingRatio <= 0.5) insights.push("ギアリングは低め（50%以下）");
    }
    if (Number.isFinite(interestCoverage)) {
      if (interestCoverage < 2) insights.push("インタレストカバレッジが低い：利払い余力に注意");
      else if (interestCoverage >= 5) insights.push("利払い余力は十分（5倍以上）");
    }
    // 収益性
    if (Number.isFinite(roe)) {
      if (roe < 0.05) insights.push("ROEが低水準：資本効率の改善余地");
      else if (roe >= 0.10) insights.push("ROEは高水準（10%以上）");
    }
    if (Number.isFinite(opMargin)) {
      if (opMargin < 0.05) insights.push("営業利益率が低め：コスト構造や価格戦略を再検討");
      else if (opMargin >= 0.10) insights.push("営業利益率は10%以上で健全");
    }

    if (insights.length === 0) {
      insights.push("特筆すべき注意点はありません。各指標の目安を参照してください。");
    }

    el.insightsList.innerHTML = insights.map((t) => `<li>${t}</li>`).join("");
  };

  // Bindings
  Object.values(inputs).forEach((i) => {
    i.addEventListener("input", () => {
      save();
      compute();
    });
  });
  btnSample.addEventListener("click", sample);
  btnPdf.addEventListener("click", () => inpPdf.click());
  inpPdf.addEventListener("change", () => {
    const f = inpPdf.files && inpPdf.files[0];
    if (f) importFromPdfFile(f);
  });
  btnReset.addEventListener("click", resetAll);

  // Init
  load();
  compute();

  // Chunked UI interactions
  document.querySelectorAll('.chunk-nav .pill').forEach((b) => {
    b.addEventListener('click', () => {
      const id = b.getAttribute('data-jump');
      const sec = document.getElementById(id);
      if (sec) {
        sec.open = true;
        sec.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  });
  if (btnExpandAll) btnExpandAll.addEventListener('click', () => {
    document.querySelectorAll('details.chunk').forEach(d => d.open = true);
  });
  if (btnCollapseAll) btnCollapseAll.addEventListener('click', () => {
    document.querySelectorAll('details.chunk').forEach(d => d.open = false);
  });
})();
