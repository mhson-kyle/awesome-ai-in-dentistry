(function () {
  const site = window.AID_DENTISTRY_SITE || {};
  const analyticsLoaded = loadGoogleAnalytics(site);
  const database = window.AID_DENTISTRY_DATABASE;
  if (!database || !Array.isArray(database.records)) {
    document.body.innerHTML = "<main class=\"empty-state\">Database file was not loaded.</main>";
    return;
  }

  const records = database.records;
  const state = {
    search: "",
    category: "all",
    subcategory: "all",
    yearMin: Math.min(...records.map((record) => record.year)),
    yearMax: Math.max(...records.map((record) => record.year)),
    type: "all",
    method: "all",
    modality: "all",
    codeOnly: false,
    sort: "year-desc",
  };

  const elements = {
    metricPapers: document.getElementById("metricPapers"),
    metricDatasets: document.getElementById("metricDatasets"),
    metricCode: document.getElementById("metricCode"),
    metricYears: document.getElementById("metricYears"),
    searchInput: document.getElementById("searchInput"),
    categorySelect: document.getElementById("categorySelect"),
    subcategorySelect: document.getElementById("subcategorySelect"),
    yearMin: document.getElementById("yearMin"),
    yearMax: document.getElementById("yearMax"),
    typeSelect: document.getElementById("typeSelect"),
    methodSelect: document.getElementById("methodSelect"),
    modalitySelect: document.getElementById("modalitySelect"),
    codeOnly: document.getElementById("codeOnly"),
    resetButton: document.getElementById("resetButton"),
    copyButton: document.getElementById("copyButton"),
    sortSelect: document.getElementById("sortSelect"),
    resultCount: document.getElementById("resultCount"),
    yearRangeLabel: document.getElementById("yearRangeLabel"),
    categoryCountLabel: document.getElementById("categoryCountLabel"),
    yearChart: document.getElementById("yearChart"),
    categoryChart: document.getElementById("categoryChart"),
    resultsBody: document.getElementById("resultsBody"),
    rowTemplate: document.getElementById("resultRowTemplate"),
    ownerLink: document.getElementById("ownerLink"),
    profileLink: document.getElementById("profileLink"),
    licenseText: document.getElementById("licenseText"),
    licenseNote: document.getElementById("licenseNote"),
    analyticsStatus: document.getElementById("analyticsStatus"),
  };

  function isLocalhost() {
    return ["", "localhost", "127.0.0.1", "::1"].includes(window.location.hostname);
  }

  function loadGoogleAnalytics(config) {
    const tagId = String(config.googleAnalyticsId || "").trim();
    const validTagId = /^G-[A-Z0-9-]+$/i.test(tagId);
    if (config.analyticsEnabled === false || !validTagId) return false;
    if (config.trackLocalhost !== true && isLocalhost()) return false;

    const script = document.createElement("script");
    script.async = true;
    script.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(tagId)}`;
    document.head.appendChild(script);

    window.dataLayer = window.dataLayer || [];
    window.gtag = function gtag() {
      window.dataLayer.push(arguments);
    };
    window.gtag("js", new Date());
    window.gtag("config", tagId);
    return true;
  }

  function unique(values) {
    return [...new Set(values.filter(Boolean))].sort((a, b) => String(a).localeCompare(String(b)));
  }

  function setOptions(select, options, selected, allLabel) {
    select.innerHTML = "";
    const allOption = new Option(allLabel, "all");
    select.add(allOption);
    options.forEach((option) => select.add(new Option(option, option)));
    select.value = options.includes(selected) ? selected : "all";
  }

  function setYearOptions(select, selected) {
    select.innerHTML = "";
    const years = unique(records.map((record) => record.year)).sort((a, b) => a - b);
    years.forEach((year) => select.add(new Option(year, year)));
    select.value = String(selected);
  }

  function recordMatches(record, options = {}) {
    const omit = options.omit || {};
    const haystack = [
      record.title,
      record.publication,
      record.category,
      record.subcategory,
      record.resource_type,
      record.scale,
      record.modalities.join(" "),
      record.method_tags.join(" "),
    ]
      .join(" ")
      .toLowerCase();
    const query = state.search.trim().toLowerCase();
    return (
      (!query || haystack.includes(query)) &&
      (omit.category || state.category === "all" || record.category === state.category) &&
      (omit.subcategory || state.subcategory === "all" || record.subcategory === state.subcategory) &&
      (omit.year || (record.year >= state.yearMin && record.year <= state.yearMax)) &&
      (state.type === "all" || record.resource_type === state.type) &&
      (state.method === "all" || record.method_tags.includes(state.method)) &&
      (state.modality === "all" || record.modalities.includes(state.modality)) &&
      (!state.codeOnly || record.has_code)
    );
  }

  function sortRecords(list) {
    const sorted = [...list];
    const text = (value) => String(value || "").toLowerCase();
    sorted.sort((a, b) => {
      if (state.sort === "year-asc") return a.year - b.year || text(a.title).localeCompare(text(b.title));
      if (state.sort === "title-asc") return text(a.title).localeCompare(text(b.title));
      if (state.sort === "category-asc") return text(a.category).localeCompare(text(b.category)) || b.year - a.year;
      return b.year - a.year || text(a.title).localeCompare(text(b.title));
    });
    return sorted;
  }

  function countBy(list, keyGetter) {
    return list.reduce((accumulator, record) => {
      const key = keyGetter(record);
      accumulator.set(key, (accumulator.get(key) || 0) + 1);
      return accumulator;
    }, new Map());
  }

  function drawYearChart(list) {
    const counts = countBy(list, (record) => record.year);
    const years = unique(records.map((record) => record.year)).sort((a, b) => a - b);
    const max = Math.max(1, ...years.map((year) => counts.get(year) || 0));
    elements.yearChart.innerHTML = "";
    years.forEach((year) => {
      const value = counts.get(year) || 0;
      const isActive = state.yearMin === year && state.yearMax === year;
      const item = document.createElement("button");
      item.type = "button";
      item.className = `bar-item chart-button ${isActive ? "is-active" : ""}`;
      item.title = `${year}: ${value} records`;
      item.setAttribute("aria-pressed", String(isActive));
      item.innerHTML = `
        <span class="bar-value">${value || ""}</span>
        <span class="bar" style="height:${Math.max(4, (value / max) * 140)}px"></span>
        <span class="bar-label">${year}</span>
      `;
      item.addEventListener("click", () => {
        if (isActive) {
          state.yearMin = database.meta.year_min;
          state.yearMax = database.meta.year_max;
        } else {
          state.yearMin = year;
          state.yearMax = year;
        }
        elements.yearMin.value = String(state.yearMin);
        elements.yearMax.value = String(state.yearMax);
        render();
      });
      elements.yearChart.appendChild(item);
    });
    elements.yearRangeLabel.textContent =
      state.yearMin === state.yearMax ? `${state.yearMin} selected` : `${state.yearMin}-${state.yearMax}`;
  }

  function drawCategoryChart(list) {
    const counts = [...countBy(list, (record) => record.category).entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 8);
    const max = Math.max(1, ...counts.map((entry) => entry[1]));
    elements.categoryChart.innerHTML = "";
    counts.forEach(([category, value]) => {
      const isActive = state.category === category;
      const row = document.createElement("button");
      row.type = "button";
      row.className = `rank-row chart-button ${isActive ? "is-active" : ""}`;
      row.title = `${category}: ${value}`;
      row.setAttribute("aria-pressed", String(isActive));
      row.innerHTML = `
        <span class="rank-name">${category}</span>
        <span class="rank-track"><span class="rank-fill" style="width:${(value / max) * 100}%"></span></span>
        <span>${value}</span>
      `;
      row.addEventListener("click", () => {
        state.category = isActive ? "all" : category;
        state.subcategory = "all";
        elements.categorySelect.value = state.category;
        refreshSubcategoryOptions();
        render();
      });
      elements.categoryChart.appendChild(row);
    });
    if (!counts.length) {
      elements.categoryChart.innerHTML = "<p class=\"empty-state\">No matching categories.</p>";
    }
    elements.categoryCountLabel.textContent = `${counts.length} shown`;
  }

  function makeLink(link) {
    const anchor = document.createElement("a");
    anchor.className = `link-pill ${link.kind === "code" ? "code" : ""}`;
    anchor.href = link.url;
    anchor.target = "_blank";
    anchor.rel = "noreferrer";
    anchor.textContent = link.label;
    anchor.title = link.domain || link.url;
    return anchor;
  }

  function drawRows(list) {
    elements.resultsBody.innerHTML = "";
    if (!list.length) {
      const row = document.createElement("tr");
      row.innerHTML = "<td colspan=\"5\" class=\"empty-state\">No records match the current filters.</td>";
      elements.resultsBody.appendChild(row);
      return;
    }

    list.forEach((record) => {
      const row = elements.rowTemplate.content.firstElementChild.cloneNode(true);
      const title = row.querySelector(".paper-title");
      row.querySelector(".year-cell").textContent = record.year;
      title.textContent = record.title;
      title.href = record.primary_url || "#";
      if (!record.primary_url) title.removeAttribute("target");
      row.querySelector(".category-cell").textContent =
        record.category === record.subcategory ? record.category : `${record.category} / ${record.subcategory}`;
      row.querySelector(".publication-cell").textContent = record.publication || record.resource_type;

      const tags = row.querySelector(".tag-row");
      [record.resource_type, ...record.method_tags.slice(0, 3), ...record.modalities.slice(0, 2)]
        .filter(Boolean)
        .forEach((tag) => {
          const pill = document.createElement("span");
          pill.className = "pill";
          pill.textContent = tag;
          tags.appendChild(pill);
        });

      const links = row.querySelector(".links-list");
      record.links.forEach((link) => links.appendChild(makeLink(link)));
      if (!record.links.length) links.textContent = "None";
      elements.resultsBody.appendChild(row);
    });
  }

  function refreshSubcategoryOptions() {
    const source = state.category === "all" ? records : records.filter((record) => record.category === state.category);
    const subcategories = unique(source.map((record) => record.subcategory));
    setOptions(elements.subcategorySelect, subcategories, state.subcategory, "All subcategories");
    state.subcategory = elements.subcategorySelect.value;
  }

  function render() {
    if (state.yearMin > state.yearMax) {
      const previousMin = state.yearMin;
      state.yearMin = state.yearMax;
      state.yearMax = previousMin;
      elements.yearMin.value = String(state.yearMin);
      elements.yearMax.value = String(state.yearMax);
    }
    const filtered = sortRecords(records.filter(recordMatches));
    const yearChartRecords = records.filter((record) => recordMatches(record, { omit: { year: true } }));
    const categoryChartRecords = records.filter((record) =>
      recordMatches(record, { omit: { category: true, subcategory: true } }),
    );
    elements.resultCount.textContent = filtered.length.toLocaleString();
    drawYearChart(yearChartRecords);
    drawCategoryChart(categoryChartRecords);
    drawRows(filtered);
    window.currentFilteredRecords = filtered;
  }

  function initialize() {
    if (elements.ownerLink) {
      elements.ownerLink.textContent = site.ownerName || "Awesome AI in Dentistry contributors";
      elements.ownerLink.href = site.ownerUrl || "readme.md";
    }
    if (elements.profileLink) {
      elements.profileLink.textContent = site.profileName || "mhson-kyle";
      elements.profileLink.href = site.profileUrl || "https://github.com/mhson-kyle";
    }
    if (elements.licenseText) {
      if (site.licenseUrl) {
        elements.licenseText.textContent = "";
        const licenseLink = document.createElement("a");
        licenseLink.href = site.licenseUrl;
        licenseLink.target = "_blank";
        licenseLink.rel = "noreferrer";
        licenseLink.textContent = site.licenseName || site.licenseUrl;
        elements.licenseText.appendChild(licenseLink);
      } else {
        elements.licenseText.textContent = site.licenseName || "No explicit open-source license selected yet.";
      }
    }
    if (elements.licenseNote) {
      elements.licenseNote.textContent = site.licenseNote || "";
    }
    if (elements.analyticsStatus) {
      elements.analyticsStatus.textContent = analyticsLoaded ? "enabled" : "disabled";
    }

    elements.metricPapers.textContent = database.meta.paper_count.toLocaleString();
    elements.metricDatasets.textContent = database.meta.dataset_count.toLocaleString();
    elements.metricCode.textContent = records.filter((record) => record.has_code).length.toLocaleString();
    elements.metricYears.textContent = `${database.meta.year_min}-${database.meta.year_max}`;

    setOptions(elements.categorySelect, unique(records.map((record) => record.category)), state.category, "All categories");
    refreshSubcategoryOptions();
    setYearOptions(elements.yearMin, state.yearMin);
    setYearOptions(elements.yearMax, state.yearMax);
    setOptions(elements.typeSelect, unique(records.map((record) => record.resource_type)), state.type, "All types");
    setOptions(
      elements.methodSelect,
      unique(records.flatMap((record) => record.method_tags)),
      state.method,
      "All methods",
    );
    setOptions(
      elements.modalitySelect,
      unique(records.flatMap((record) => record.modalities)),
      state.modality,
      "All modalities",
    );

    elements.searchInput.addEventListener("input", (event) => {
      state.search = event.target.value;
      render();
    });
    elements.categorySelect.addEventListener("change", (event) => {
      state.category = event.target.value;
      state.subcategory = "all";
      refreshSubcategoryOptions();
      render();
    });
    elements.subcategorySelect.addEventListener("change", (event) => {
      state.subcategory = event.target.value;
      render();
    });
    elements.yearMin.addEventListener("change", (event) => {
      state.yearMin = Number(event.target.value);
      render();
    });
    elements.yearMax.addEventListener("change", (event) => {
      state.yearMax = Number(event.target.value);
      render();
    });
    elements.typeSelect.addEventListener("change", (event) => {
      state.type = event.target.value;
      render();
    });
    elements.methodSelect.addEventListener("change", (event) => {
      state.method = event.target.value;
      render();
    });
    elements.modalitySelect.addEventListener("change", (event) => {
      state.modality = event.target.value;
      render();
    });
    elements.codeOnly.addEventListener("change", (event) => {
      state.codeOnly = event.target.checked;
      render();
    });
    elements.sortSelect.addEventListener("change", (event) => {
      state.sort = event.target.value;
      render();
    });
    elements.resetButton.addEventListener("click", () => {
      Object.assign(state, {
        search: "",
        category: "all",
        subcategory: "all",
        yearMin: database.meta.year_min,
        yearMax: database.meta.year_max,
        type: "all",
        method: "all",
        modality: "all",
        codeOnly: false,
        sort: "year-desc",
      });
      elements.searchInput.value = "";
      elements.categorySelect.value = "all";
      refreshSubcategoryOptions();
      elements.yearMin.value = String(state.yearMin);
      elements.yearMax.value = String(state.yearMax);
      elements.typeSelect.value = "all";
      elements.methodSelect.value = "all";
      elements.modalitySelect.value = "all";
      elements.codeOnly.checked = false;
      elements.sortSelect.value = "year-desc";
      render();
    });
    elements.copyButton.addEventListener("click", async () => {
      const payload = JSON.stringify(window.currentFilteredRecords || [], null, 2);
      try {
        if (navigator.clipboard) {
          await navigator.clipboard.writeText(payload);
        } else {
          const textarea = document.createElement("textarea");
          textarea.value = payload;
          textarea.setAttribute("readonly", "");
          textarea.style.position = "fixed";
          textarea.style.left = "-9999px";
          document.body.appendChild(textarea);
          textarea.select();
          document.execCommand("copy");
          document.body.removeChild(textarea);
        }
        elements.copyButton.querySelector("span:last-child").textContent = "Copied";
        window.setTimeout(() => {
          elements.copyButton.querySelector("span:last-child").textContent = "Copy JSON";
        }, 1200);
      } catch {
        elements.copyButton.querySelector("span:last-child").textContent = "Copy failed";
      }
    });

    render();
  }

  initialize();
})();
