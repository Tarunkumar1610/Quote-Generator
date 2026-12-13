(function () {
  const STORAGE_KEY = "quote-generator-prefs-v2";
  const CACHE_KEY = "world-quote-cache-v1";

  const els = {
    langSearch: document.getElementById("langSearch"),
    langList: document.getElementById("langList"),
    selectedStrip: document.getElementById("selectedStrip"),
    langCount: document.getElementById("langCount"),
    cats: document.getElementById("cats"),
    board: document.getElementById("board"),
    authorLine: document.getElementById("authorLine"),
    generateBtn: document.getElementById("generateBtn"),
    copyBtn: document.getElementById("copyBtn"),
    shareBtn: document.getElementById("shareBtn"),
    status: document.getElementById("status"),
    themeBtn: document.getElementById("themeBtn"),
    burst: document.getElementById("burst"),
  };

  const state = loadState();
  let cache = loadCache();
  let recentQuoteIds = [];
  let current = null;
  let filter = "";
  let speaking = false;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    const browser = (navigator.language || "en").slice(0, 2).toLowerCase();
    const match = window.LANGUAGES.find((l) => l.id === browser || l.translate.startsWith(browser));
    const first = match ? match.id : "en";
    return {
      selected: [first],
      category: "all",
      theme: window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light",
    };
  }

  function saveState() {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  function loadCache() {
    try {
      return JSON.parse(localStorage.getItem(CACHE_KEY) || "{}");
    } catch (_) {
      return {};
    }
  }

  function saveCache() {
    try {
      localStorage.setItem(CACHE_KEY, JSON.stringify(cache));
    } catch (_) {}
  }

  function langById(id) {
    return window.LANGUAGES.find((l) => l.id === id) || window.LANGUAGES[0];
  }

  function applyTheme() {
    document.documentElement.dataset.theme = state.theme === "light" ? "light" : "dark";
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderLanguages() {
    const q = filter.trim().toLowerCase();
    const rows = window.LANGUAGES.filter((l) => {
      if (!q) return true;
      return (
        l.name.toLowerCase().includes(q) ||
        l.native.toLowerCase().includes(q) ||
        l.id.toLowerCase().includes(q)
      );
    }).sort((a, b) => {
      const aOn = state.selected.includes(a.id) ? 0 : 1;
      const bOn = state.selected.includes(b.id) ? 0 : 1;
      if (aOn !== bOn) return aOn - bOn;
      return b.speakers - a.speakers;
    });
    els.langList.innerHTML = rows
      .map((l) => {
        const on = state.selected.includes(l.id);
        return `<button type="button" class="lang-item ${on ? "active" : ""}" data-id="${l.id}" role="option" aria-selected="${on}">
          <span class="name">${escapeHtml(l.name)}</span>
          <span class="meta">${escapeHtml(l.native)}</span>
        </button>`;
      })
      .join("");
  }

  function renderSelected() {
    const n = state.selected.length;
    els.langCount.textContent = `${n} selected`;
    if (!n) {
      els.selectedStrip.innerHTML = `<span class="status">Click any language below to add it.</span>`;
      return;
    }
    els.selectedStrip.innerHTML = state.selected
      .map((id) => {
        const l = langById(id);
        return `<button type="button" class="chip" data-unpin="${id}">${escapeHtml(l.native)} · ${escapeHtml(l.name)} ×</button>`;
      })
      .join("");
  }

  function renderCats() {
    els.cats.innerHTML = window.CATEGORIES.map(
      (c) =>
        `<button type="button" class="cat ${state.category === c.id ? "on" : ""}" data-cat="${c.id}">${c.label}</button>`
    ).join("");
  }

  function toggleLanguage(id) {
    if (state.selected.includes(id)) {
      if (state.selected.length === 1) {
        els.status.textContent = "Keep at least one language";
        return;
      }
      state.selected = state.selected.filter((x) => x !== id);
    } else {
      state.selected = [...state.selected, id];
    }
    saveState();
    renderLanguages();
    renderSelected();
    if (current && current.quote) fillBoard(current.quote, false);
  }

  function pickQuote() {
    const pool = window.QUOTES.filter((q) => state.category === "all" || q.category === state.category);
    const unused = pool.filter((q) => !recentQuoteIds.includes(q.id));
    const list = unused.length ? unused : pool;
    const quote = list[Math.floor(Math.random() * list.length)];
    recentQuoteIds = [...recentQuoteIds, quote.id].slice(-12);
    return quote;
  }

  async function translateText(text, lang) {
    if (lang.translate === "en" || lang.id === "en") {
      return { text, via: "source" };
    }
    const key = `${lang.translate}::${text}`;
    if (cache[key]) return { text: cache[key], via: "cache" };

    const url = `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=en|${encodeURIComponent(lang.translate)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error("Translation request failed");
    const data = await res.json();
    const translated = (data.responseData && data.responseData.translatedText) || "";
    const cleaned = translated.replace(/&quot;/g, '"').replace(/&#39;/g, "'").trim();
    if (!cleaned) throw new Error("No translation returned");
    cache[key] = cleaned;
    saveCache();
    return { text: cleaned, via: "api" };
  }

  function cardHtml(lang, payload) {
    const loading = !payload;
    const text = payload ? payload.text : "Translating this quote…";
    const note = payload && payload.note ? `<p class="note">${escapeHtml(payload.note)}</p>` : "";
    return `<article class="quote-card ${loading ? "skeleton" : ""}" data-lang="${lang.id}" style="animation-delay:${state.selected.indexOf(lang.id) * 70}ms">
      <div class="lang-badge">${escapeHtml(lang.name)} · ${escapeHtml(lang.native)}</div>
      <p class="quote-text ${lang.dir === "rtl" ? "rtl" : ""}" dir="${lang.dir}">${escapeHtml(text)}</p>
      <p class="author">${payload ? escapeHtml(payload.author) : ""}</p>
      ${note}
      <div class="card-actions">
        <button class="mini" type="button" data-copy="${lang.id}">Copy</button>
        <button class="mini" type="button" data-speak="${lang.id}">Listen</button>
      </div>
    </article>`;
  }

  async function fillBoard(quote, burst) {
    const langs = state.selected.map(langById);
    els.authorLine.textContent = `${quote.author} · ${quote.category}`;
    els.board.innerHTML = langs.map((lang) => cardHtml(lang, null)).join("");
    els.status.textContent = langs.length > 1 ? `Translating into ${langs.length} languages…` : "Translating…";
    if (burst) burstParticles();

    const versions = [];
    await Promise.all(
      langs.map(async (lang) => {
        let payload;
        try {
          const body = await translateText(quote.text, lang);
          payload = {
            text: body.text,
            author: quote.author,
            note: lang.note || "",
            via: body.via,
            lang,
          };
        } catch (_) {
          payload = {
            text: quote.text,
            author: quote.author,
            note: "Shown in English because translation is unavailable right now.",
            via: "fallback",
            lang,
          };
        }
        versions.push(payload);
        const card = els.board.querySelector(`[data-lang="${lang.id}"]`);
        if (card) {
          const wrap = document.createElement("div");
          wrap.innerHTML = cardHtml(lang, payload);
          card.replaceWith(wrap.firstElementChild);
        }
      })
    );

    current = { quote, versions };
    els.status.textContent = `Showing ${versions.length} language${versions.length === 1 ? "" : "s"}`;
  }

  async function generate() {
    if (!state.selected.length) {
      els.status.textContent = "Select a language first";
      return;
    }
    els.generateBtn.disabled = true;
    try {
      await fillBoard(pickQuote(), true);
    } finally {
      els.generateBtn.disabled = false;
    }
  }

  function versionByLang(id) {
    return current && current.versions.find((v) => v.lang.id === id);
  }

  function copyAll() {
    if (!current) return;
    const text = current.versions
      .map((v) => `(${v.lang.name}) “${v.text}” — ${v.author}`)
      .join("\n\n");
    navigator.clipboard.writeText(text).then(() => {
      els.status.textContent = "Copied all languages";
    });
  }

  function copyOne(id) {
    const v = versionByLang(id);
    if (!v) return;
    navigator.clipboard.writeText(`“${v.text}” — ${v.author} (${v.lang.name})`).then(() => {
      els.status.textContent = `Copied ${v.lang.name}`;
    });
  }

  function speakOne(id) {
    const v = versionByLang(id);
    if (!v || !window.speechSynthesis) return;
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(v.text);
    const voices = window.speechSynthesis.getVoices();
    const wanted = v.lang.tts.toLowerCase();
    const voice =
      voices.find((x) => x.lang.toLowerCase() === wanted) ||
      voices.find((x) => x.lang.toLowerCase().startsWith(wanted.slice(0, 2)));
    if (voice) utter.voice = voice;
    utter.lang = v.lang.tts;
    speaking = true;
    utter.onend = () => {
      speaking = false;
    };
    window.speechSynthesis.speak(utter);
  }

  async function shareAll() {
    if (!current) return;
    const text = current.versions.map((v) => `“${v.text}” (${v.lang.name})`).join("\n") + `\n— ${current.quote.author}`;
    if (navigator.share) {
      try {
        await navigator.share({ title: "Quote Generator", text });
      } catch (_) {}
    } else {
      copyAll();
    }
  }

  function burstParticles() {
    const canvas = els.burst;
    const ctx = canvas.getContext("2d");
    const dpr = window.devicePixelRatio || 1;
    canvas.width = window.innerWidth * dpr;
    canvas.height = window.innerHeight * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const particles = Array.from({ length: 70 }, () => ({
      x: window.innerWidth * 0.72,
      y: 48,
      vx: (Math.random() - 0.65) * 9,
      vy: (Math.random() - 0.2) * 8,
      life: 1,
      size: 2 + Math.random() * 4,
      color: Math.random() > 0.5 ? "#7c5cff" : "#3ee0c5",
    }));
    let frame;
    function tick() {
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
      let alive = false;
      particles.forEach((p) => {
        p.x += p.vx;
        p.y += p.vy;
        p.vy += 0.12;
        p.life -= 0.018;
        if (p.life <= 0) return;
        alive = true;
        ctx.globalAlpha = Math.max(p.life, 0);
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      });
      if (alive) frame = requestAnimationFrame(tick);
      else ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
    }
    cancelAnimationFrame(frame);
    tick();
  }

  els.langList.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-id]");
    if (!btn) return;
    toggleLanguage(btn.dataset.id);
  });

  els.selectedStrip.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-unpin]");
    if (!btn) return;
    toggleLanguage(btn.dataset.unpin);
  });

  els.cats.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-cat]");
    if (!btn) return;
    state.category = btn.dataset.cat;
    saveState();
    renderCats();
  });

  els.board.addEventListener("click", (e) => {
    const copy = e.target.closest("[data-copy]");
    const speak = e.target.closest("[data-speak]");
    if (copy) copyOne(copy.dataset.copy);
    if (speak) speakOne(speak.dataset.speak);
  });

  els.langSearch.addEventListener("input", () => {
    filter = els.langSearch.value;
    renderLanguages();
  });

  els.generateBtn.addEventListener("click", generate);
  els.copyBtn.addEventListener("click", copyAll);
  els.shareBtn.addEventListener("click", shareAll);
  els.themeBtn.addEventListener("click", () => {
    state.theme = state.theme === "light" ? "dark" : "light";
    saveState();
    applyTheme();
  });

  document.addEventListener("keydown", (e) => {
    if (e.code === "Space" && document.activeElement.tagName !== "INPUT") {
      e.preventDefault();
      generate();
    }
  });

  applyTheme();
  renderLanguages();
  renderSelected();
  renderCats();
  generate();
})();
