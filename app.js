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
  const btnReset = $("resetBtn");

  // Helpers
  const toNumber = (v) => {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  };
  const pf = (ratio) =>
    Number.isFinite(ratio) ? (ratio * 100).toFixed(1) + "%" : "-";
  const nf = (n) => (Number.isFinite(n) ? n.toLocaleString("ja-JP") : "-");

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
    debtToEquity: (x) =>
      x <= 1.0
        ? { cls: "good", hint: "1.0以下は安定" }
        : x <= 2.0
        ? { cls: "warn", hint: "1.0〜2.0は注意" }
        : { cls: "danger", hint: "2.0超は高いレバレッジ" },
    fixedLongTermFit: (x) =>
      x <= 1.0
        ? { cls: "good", hint: "100%以下は良好（固定資産を長期資本で賄う）" }
        : x <= 1.2
        ? { cls: "warn", hint: "100%〜120%は注意" }
        : { cls: "danger", hint: "120%超は長期資本不足の可能性" },
    interestDebtRatio: (x) =>
      x <= 0.3
        ? { cls: "good", hint: "30%以下は適度" }
        : x <= 0.5
        ? { cls: "warn", hint: "30%〜50%は注意" }
        : { cls: "danger", hint: "50%超は負担大" },
    netDebtToEquity: (x) =>
      x <= 0.5
        ? { cls: "good", hint: "0.5以下は良好" }
        : x <= 1.0
        ? { cls: "warn", hint: "0.5〜1.0は注意" }
        : { cls: "danger", hint: "1.0超は高いレバレッジ" },
  };

  const renderMetric = (key, label, value, widthBase, hint) => {
    const box = document.createElement("div");
    box.className = "metric";

    const v = Number.isFinite(value) ? value : NaN;
    const assessFn = assess[key];
    const a = assessFn ? assessFn(v) : null;

    if (a) box.classList.add(a.cls === "good" ? "" : a.cls);

    const labelEl = document.createElement("div");
    labelEl.className = "label";
    labelEl.textContent = label;

    const valueEl = document.createElement("div");
    valueEl.className = "value";
    valueEl.textContent = key.endsWith("Ratio") || key.includes("Ratio") || key.includes("To")
      ? pf(v)
      : Number.isFinite(v)
      ? nf(v)
      : "-";

    const bar = document.createElement("div");
    bar.className = "bar";
    const fill = document.createElement("span");
    fill.style.width = `${W(v, widthBase)}%`;
    bar.appendChild(fill);

    const hintEl = document.createElement("div");
    hintEl.className = "hint";
    hintEl.textContent = a ? a.hint : hint || "";

    box.appendChild(labelEl);
    box.appendChild(valueEl);
    box.appendChild(bar);
    box.appendChild(hintEl);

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

    const TA = CA + NCA;
    const TL = CL + NCL;

    const currentRatio = CL === 0 ? NaN : CA / CL;
    const quickRatio = CL === 0 ? NaN : (CA - INV) / CL;
    const equityRatio = TA === 0 ? NaN : EQ / TA;
    const debtRatio = TA === 0 ? NaN : TL / TA;
    const debtToEquity = EQ === 0 ? NaN : TL / EQ;
    const fixedLongTermFit = (EQ + NCL) === 0 ? NaN : NCA / (EQ + NCL);
    const interestDebtRatio = TA === 0 ? NaN : IBD / TA;
    const netDebtToEquity = EQ === 0 ? NaN : (IBD - CASH) / EQ;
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
    renderMetric("currentRatio", "流動比率", currentRatio, 3.0);
    renderMetric("quickRatio", "当座比率", quickRatio, 2.0);
    renderMetric("equityRatio", "自己資本比率", equityRatio, 1.0);
    renderMetric("debtToEquity", "D/Eレシオ（負債/自己資本）", debtToEquity, 3.0);
    renderMetric("fixedLongTermFit", "固定長期適合率", fixedLongTermFit, 2.0);
    if (IBD > 0 || CASH > 0) {
      renderMetric("interestDebtRatio", "有利子負債比率（総資産）", interestDebtRatio, 1.0);
      renderMetric("netDebtToEquity", "ネットD/E（有利子負債−現金）/自己資本", netDebtToEquity, 2.0);
    }

    // Insights
    const insights = [];
    if (Number.isFinite(currentRatio)) {
      if (currentRatio >= 1.5) insights.push("短期支払能力は良好（流動比率 150%以上）");
      else if (currentRatio < 1.0) insights.push("流動比率 100%未満：短期資金繰りに注意");
    }
    if (Number.isFinite(quickRatio) && quickRatio < 0.8)
      insights.push("当座比率が低め：棚卸資産依存や現金化の遅れに留意");
    if (Number.isFinite(equityRatio)) {
      if (equityRatio >= 0.5) insights.push("自己資本比率は堅実（50%以上）");
      else if (equityRatio < 0.2) insights.push("自己資本比率 20%未満：財務レバレッジが高い");
    }
    if (Number.isFinite(debtToEquity) && debtToEquity > 2.0)
      insights.push("D/E>2：負債依存度が高い。金利上昇に要注意");
    if (Number.isFinite(fixedLongTermFit) && fixedLongTermFit > 1.0)
      insights.push("固定資産が長期資本を上回る：資本の長短ミスマッチ");
    if (IBD > 0 && Number.isFinite(interestDebtRatio) && interestDebtRatio > 0.5)
      insights.push("有利子負債比率が高い：利息負担の重さに注意");
    if (Number.isFinite(netDebtToEquity) && netDebtToEquity < 0)
      insights.push("ネットキャッシュ：実質無借金の状態");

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
  btnReset.addEventListener("click", resetAll);

  // Init
  load();
  compute();
})();

