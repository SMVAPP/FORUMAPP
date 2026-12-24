(() => {
  const STORAGE_KEY = "spazi_comune_db_v1";
  const FACILITIES = {
    Prenotazioni: { name: "Forum San Martino", short: "Forum", suffix: "/F", cls: "ev-forum", dot: "#10b981" },
    Prenotazioni_CASA: { name: "Centro C.A.S.A. Beverare", short: "C.A.S.A.", suffix: "/C", cls: "ev-casa", dot: "#f59e0b" },
    Prenotazioni_SALA: { name: "Sala Civica Capoluogo", short: "Sala Civica", suffix: "/S", cls: "ev-sala", dot: "#8b5cf6" }
  };

  let db = { Prenotazioni: [], Prenotazioni_CASA: [], Prenotazioni_SALA: [], BlocchiCalendario: [] };
  let mode = "day"; // day | week | month
  let facility = "ALL";
  let cursor = new Date();
  cursor.setHours(0, 0, 0, 0);

  function toIso(d) {
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }
  function toIsoInput(val) {
    if (!val) return "";
    const s = String(val).trim();
    const m1 = s.match(/^(\d{4}-\d{2}-\d{2})/);
    if (m1) return m1[1];
    const m2 = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m2) return `${m2[3]}-${m2[2].padStart(2, "0")}-${m2[1].padStart(2, "0")}`;
    return "";
  }
  function fmtIt(iso) {
    if (!iso) return "—";
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : iso;
  }
  function esc(s) {
    return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  }
  function toast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("hidden");
    clearTimeout(toast._t);
    toast._t = setTimeout(() => el.classList.add("hidden"), 2800);
  }

  function loadInitialDb() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.Prenotazioni) {
          db = parsed;
          return;
        }
      }
    } catch {}
    // Seed dimostrativo minimo se non è ancora stato caricato un JSON
    const today = toIso(new Date());
    db = {
      Prenotazioni: [
        { ID: 1, RICHIEDENTE: "Pro Loco San Martino", ASSOCIAZIONE: "Pro Loco San Martino", RICHIESTA: "Assemblea Soci", DAL: today, AL: today, DAORA: "20:30", AORA: "23:00", NUMAUTORIZZAZIONE: 1, ANNOAUTORIZZAZIONE: new Date().getFullYear(), GRATUITO: true }
      ],
      Prenotazioni_CASA: [],
      Prenotazioni_SALA: [],
      BlocchiCalendario: []
    };
  }

  function itemOccursOnIso(item, iso) {
    if (item.ricorrenza === "DATE_SPECIFICHE" && Array.isArray(item.dateSpecifica)) {
      return item.dateSpecifica.some(s => toIsoInput(s.data) === iso);
    }
    const start = toIsoInput(item.DAL);
    const end = toIsoInput(item.AL || item.DAL);
    if (!start || iso < start || iso > end) return false;
    if (item.ricorrenza === "SETTIMANALE" && Array.isArray(item.giorniSettimana) && item.giorniSettimana.length > 0) {
      const [yy, mm, dd] = iso.split("-").map(Number);
      return item.giorniSettimana.map(Number).includes(new Date(yy, mm - 1, dd).getDay());
    }
    return true;
  }

  function getEventsForIso(iso) {
    const tables = facility === "ALL" ? ["Prenotazioni", "Prenotazioni_CASA", "Prenotazioni_SALA"] : [facility];
    const events = [];

    (db.BlocchiCalendario || []).forEach(b => {
      if (b._deleted) return;
      if (facility !== "ALL" && b.struttura !== facility) return;
      if (!itemOccursOnIso(b, iso)) return;
      const fac = FACILITIES[b.struttura] || { short: "Struttura", dot: "#64748b" };
      const cls = b.tipo === "INDISPONIBILITA" ? "ev-indisp" : b.tipo === "AMMINISTRAZIONE" ? "ev-amm" : "ev-pren";
      const tipoLabel = b.tipo === "INDISPONIBILITA" ? "Indisponibilità" : b.tipo === "AMMINISTRAZIONE" ? "Amministrazione" : "Prenotazione";
      events.push({
        kind: "BLOCK",
        cls,
        dot: b.tipo === "INDISPONIBILITA" ? "#e11d48" : "#4f46e5",
        badge: `${fac.short} · ${tipoLabel}`,
        title: b.titolo || tipoLabel,
        time: `${b.DAORA || "00:00"} - ${b.AORA || "23:59"}`,
        sub: b.note || "",
        raw: b
      });
    });

    tables.forEach(tbl => {
      const fac = FACILITIES[tbl];
      (db[tbl] || []).forEach(r => {
        if (r._deleted || r.ANNULLATO) return;
        if (!itemOccursOnIso(r, iso)) return;
        const who = r.ASSOCIAZIONE || r.RICHIEDENTE || "Prenotazione";
        const num = Number(r.NUMAUTORIZZAZIONE) > 0 ? `Aut. ${r.NUMAUTORIZZAZIONE}${fac.suffix}/${r.ANNOAUTORIZZAZIONE}` : "In istruttoria";
        events.push({
          kind: "PRACTICE",
          table: tbl,
          cls: fac.cls,
          dot: fac.dot,
          badge: `${fac.short} · ${num}`,
          title: who,
          time: `${r.DAORA || "—"} - ${r.AORA || "—"}`,
          sub: r.RICHIESTA || "",
          raw: r
        });
      });
    });

    events.sort((a, b) => String(a.time).localeCompare(String(b.time)));
    return events;
  }

  function startOfWeek(d) {
    const res = new Date(d.getFullYear(), d.getMonth(), d.getDate());
    const diff = (res.getDay() + 6) % 7;
    res.setDate(res.getDate() - diff);
    return res;
  }

  function render() {
    const container = document.getElementById("calendarContainer");
    const periodEl = document.getElementById("periodLabel");
    const todayIso = toIso(new Date());

    if (mode === "day") {
      const iso = toIso(cursor);
      periodEl.textContent = cursor.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
      const evs = getEventsForIso(iso);
      container.innerHTML = `
        <div class="m-day-card ${iso === todayIso ? "is-today" : ""}">
          <div class="m-day-head">
            <span class="m-day-title">${esc(periodEl.textContent)}</span>
            <span class="m-day-count">${evs.length} ${evs.length === 1 ? "impegno" : "impegni"}</span>
          </div>
          ${evs.length ? evs.map((ev, i) => eventHtml(ev, iso, i)).join("") : `<div class="m-empty">Nessuna occupazione registrata in questa giornata.</div>`}
        </div>
      `;
      bindEventClicks(container, { [iso]: evs });
    } else if (mode === "week") {
      const mon = startOfWeek(cursor);
      const sun = new Date(mon);
      sun.setDate(mon.getDate() + 6);
      periodEl.textContent = `${mon.toLocaleDateString("it-IT", { day: "numeric", month: "short" })} – ${sun.toLocaleDateString("it-IT", { day: "numeric", month: "short", year: "numeric" })}`;
      const map = {};
      const cards = [];
      for (let i = 0; i < 7; i++) {
        const d = new Date(mon);
        d.setDate(mon.getDate() + i);
        const iso = toIso(d);
        const evs = getEventsForIso(iso);
        map[iso] = evs;
        cards.push(`
          <div class="m-day-card ${iso === todayIso ? "is-today" : ""}">
            <div class="m-day-head">
              <span class="m-day-title">${esc(d.toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "short" }))}</span>
              <span class="m-day-count">${evs.length}</span>
            </div>
            ${evs.length ? evs.map((ev, idx) => eventHtml(ev, iso, idx)).join("") : `<div class="m-ev-sub">Libero</div>`}
          </div>
        `);
      }
      container.innerHTML = cards.join("");
      bindEventClicks(container, map);
    } else {
      const y = cursor.getFullYear(), m = cursor.getMonth();
      periodEl.textContent = new Date(y, m, 1).toLocaleDateString("it-IT", { month: "long", year: "numeric" });
      const firstDow = (new Date(y, m, 1).getDay() + 6) % 7;
      const daysInMonth = new Date(y, m + 1, 0).getDate();
      const prevDays = new Date(y, m, 0).getDate();
      const total = Math.ceil((firstDow + daysInMonth) / 7) * 7;
      const wds = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];
      const cells = [];

      for (let i = 0; i < total; i++) {
        let cy = y, cm = m, day = i - firstDow + 1, out = false;
        if (day < 1) { out = true; day = prevDays + day; cm--; if (cm < 0) { cm = 11; cy--; } }
        else if (day > daysInMonth) { out = true; day -= daysInMonth; cm++; if (cm > 11) { cm = 0; cy++; } }
        const iso = `${cy}-${String(cm + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
        const evs = getEventsForIso(iso);
        const dots = evs.slice(0, 5).map(e => `<i class="m-mini-dot" style="background:${e.dot}"></i>`).join("");
        const firstLbl = evs[0] ? `<div class="m-cell-label">${esc(evs[0].title)}</div>` : "";
        cells.push(`
          <div class="m-cell ${out ? "outside" : ""} ${iso === todayIso ? "today" : ""}" data-iso="${iso}">
            <div class="m-cell-num"><span>${day}</span><span>${evs.length || ""}</span></div>
            <div class="m-dots">${dots}</div>
            ${firstLbl}
          </div>
        `);
      }

      container.innerHTML = `
        <div class="m-month-grid">
          ${wds.map(w => `<div class="m-wd">${w}</div>`).join("")}
          ${cells.join("")}
        </div>
      `;
      container.querySelectorAll(".m-cell").forEach(cell => {
        cell.addEventListener("click", () => {
          const [yy, mm, dd] = cell.dataset.iso.split("-").map(Number);
          cursor = new Date(yy, mm - 1, dd);
          mode = "day";
          syncSeg();
          render();
        });
      });
    }
  }

  function eventHtml(ev, iso, idx) {
    return `
      <button type="button" class="m-event ${ev.cls}" data-iso="${iso}" data-idx="${idx}">
        <div class="m-ev-top"><span>${esc(ev.badge)}</span><span>${esc(ev.time)}</span></div>
        <div class="m-ev-title">${esc(ev.title)}</div>
        ${ev.sub ? `<div class="m-ev-sub">${esc(ev.sub)}</div>` : ""}
      </button>
    `;
  }

  function bindEventClicks(container, map) {
    container.querySelectorAll(".m-event").forEach(btn => {
      btn.addEventListener("click", () => {
        const ev = (map[btn.dataset.iso] || [])[Number(btn.dataset.idx)];
        if (ev) openDetail(ev);
      });
    });
  }

  function openDetail(ev) {
    const r = ev.raw || {};
    document.getElementById("dBadge").textContent = ev.badge;
    document.getElementById("dTitle").textContent = ev.title;

    if (ev.kind === "BLOCK") {
      document.getElementById("dBody").innerHTML = `
        <div class="m-kv"><span>Periodo</span><strong>${fmtIt(r.DAL)}${r.AL && r.AL !== r.DAL ? " → " + fmtIt(r.AL) : ""}</strong></div>
        <div class="m-kv"><span>Orario</span><strong>${esc(r.DAORA || "—")} - ${esc(r.AORA || "—")}</strong></div>
        <div class="m-kv"><span>Note</span><strong>${esc(r.note || "—")}</strong></div>
      `;
    } else {
      const ref = r.ASSOCIAZIONE && r.RICHIEDENTE ? `<div class="m-kv"><span>Referente</span><strong>${esc(r.RICHIEDENTE)}</strong></div>` : "";
      document.getElementById("dBody").innerHTML = `
        <div class="m-kv"><span>Evento / Attività</span><strong>${esc(r.RICHIESTA || "—")}</strong></div>
        ${ref}
        <div class="m-kv"><span>Periodo</span><strong>${fmtIt(r.DAL)}${r.AL && r.AL !== r.DAL ? " → " + fmtIt(r.AL) : ""}</strong></div>
        <div class="m-kv"><span>Orario</span><strong>${esc(r.DAORA || "—")} - ${esc(r.AORA || "—")}</strong></div>
        <div class="m-kv"><span>Protocollo / Data Domanda</span><strong>${esc(r.PROTDOMANDA || "—")} · ${fmtIt(r.DATADOMANDA)}</strong></div>
        <div class="m-kv"><span>Concessione</span><strong>${r.GRATUITO ? "Gratuito" : (r.PAGATO ? "Pagato" : "Da pagare")}</strong></div>
        ${r.NOTE ? `<div class="m-kv"><span>Note</span><strong>${esc(r.NOTE)}</strong></div>` : ""}
      `;
    }
    document.getElementById("detailModal").classList.remove("hidden");
  }

  function syncSeg() {
    document.querySelectorAll(".m-seg-btn").forEach(b => b.classList.toggle("active", b.dataset.mode === mode));
  }

  function stepCursor(dir) {
    if (mode === "day") cursor.setDate(cursor.getDate() + dir);
    else if (mode === "week") cursor.setDate(cursor.getDate() + dir * 7);
    else cursor.setMonth(cursor.getMonth() + dir);
    render();
  }

  document.addEventListener("DOMContentLoaded", () => {
    loadInitialDb();
    document.getElementById("selFacility").addEventListener("change", e => { facility = e.target.value; render(); });
    document.querySelectorAll(".m-seg-btn").forEach(b => b.addEventListener("click", () => { mode = b.dataset.mode; syncSeg(); render(); }));
    document.getElementById("btnPrev").addEventListener("click", () => stepCursor(-1));
    document.getElementById("btnNext").addEventListener("click", () => stepCursor(1));
    document.getElementById("btnToday").addEventListener("click", () => { cursor = new Date(); cursor.setHours(0,0,0,0); render(); });

    const fileInput = document.getElementById("jsonFileInput");
    document.getElementById("btnLoadJson").addEventListener("click", () => fileInput.click());
    fileInput.addEventListener("change", e => {
      const f = e.target.files[0];
      if (!f) return;
      const reader = new FileReader();
      reader.onload = ev => {
        try {
          const parsed = JSON.parse(ev.target.result);
          if (!parsed || !parsed.Prenotazioni) throw new Error("Formato non valido");
          db = parsed;
          try { localStorage.setItem(STORAGE_KEY, JSON.stringify(db)); } catch {}
          render();
          toast(`Caricato ${f.name}`);
        } catch {
          toast("File JSON non valido");
        }
      };
      reader.readAsText(f);
      e.target.value = "";
    });

    const closeM = () => document.getElementById("detailModal").classList.add("hidden");
    document.getElementById("btnCloseModal").addEventListener("click", closeM);
    document.getElementById("btnCloseModalFoot").addEventListener("click", closeM);
    document.getElementById("detailModal").addEventListener("click", e => { if (e.target.id === "detailModal") closeM(); });

    render();
  });
})();
