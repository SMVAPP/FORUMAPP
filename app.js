/* SPAZI COMUNE — Logica applicativa Web App (Comune di San Martino di Venezze) */
(() => {
  const STORAGE_KEY = "spazi_comune_db_v1";
  const OPERATOR_KEY = "spazi_comune_operator";

  const FACILITIES = {
    Prenotazioni: {
      key: "Prenotazioni",
      view: "forum",
      name: "Forum San Martino",
      shortName: "Forum",
      codeSuffix: "/F",
      tariffName: "Forum",
      annualReset: true,
      causalePagoPA: "UTILIZZO STRUTTURE PUBBLICHE: FORUM SAN MARTINO."
    },
    Prenotazioni_CASA: {
      key: "Prenotazioni_CASA",
      view: "casa",
      name: "Centro C.A.S.A. Beverare",
      shortName: "Centro Casa",
      codeSuffix: "/C",
      tariffName: "Centro Casa",
      annualReset: true,
      causalePagoPA: "UTILIZZO STRUTTURE PUBBLICHE: CENTRO C.A.S.A. BEVERARE."
    },
    Prenotazioni_SALA: {
      key: "Prenotazioni_SALA",
      view: "sala",
      name: "Sala Civica Capoluogo",
      shortName: "Sala civica",
      codeSuffix: "/S",
      tariffName: "Sala civica",
      annualReset: false, // Numerazione progressiva continua come in Forum.cs
      causalePagoPA: "UTILIZZO STRUTTURE PUBBLICHE: SALA CIVICA CAPOLUOGO."
    }
  };

  let state = {
    currentView: "dashboard",
    filters: {
      search: "",
      year: "ALL",
      status: "ALL",
      calYear: new Date().getFullYear(),
      calMonth: new Date().getMonth(),
      calFacility: "ALL",
      paySubject: "",
      payYear: "ALL",
      payFacility: "ALL",
      payState: "ALL"
    },
    db: null
  };

  // --- INIZIALIZZAZIONE ARCHIVIO ---
  function loadDatabase() {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (raw) {
      try {
        const parsed = JSON.parse(raw);
        if (parsed && parsed.Prenotazioni && parsed.Tariffari) {
          if (!Array.isArray(parsed.BlocchiCalendario)) parsed.BlocchiCalendario = [];
          return parsed;
        }
      } catch (e) {
        console.error("Errore lettura archivio:", e);
      }
    }
    return {
      meta: {
        ente: "Comune di San Martino di Venezze",
        updatedAt: new Date().toISOString(),
        updatedBy: "Sistema"
      },
      Prenotazioni: [],
      Prenotazioni_CASA: [],
      Prenotazioni_SALA: [],
      Anagrafica: [],
      Associazioni: [],
      BlocchiCalendario: [],
      Tariffari: JSON.parse(JSON.stringify(window.SPAZI_SEED.tariffari))
    };
  }

  function saveDatabase(reason = "", markDirty = true) {
    const op = document.getElementById("operatorName").value.trim() || "Operatore";
    state.db.meta.updatedAt = new Date().toISOString();
    state.db.meta.updatedBy = op;
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state.db));
    if (markDirty) {
      fsState.hasUnsavedChanges = true;
    }
    updateSidebarBadges();
    updateArchiveBanner();
    const statusEl = document.getElementById("storageStatusText");
    if (statusEl) {
      const time = new Date().toLocaleTimeString("it-IT", { hour: "2-digit", minute: "2-digit" });
      statusEl.textContent = `Salvato alle ${time}${reason ? " · " + reason : ""}`;
    }
  }

  // --- HELPERS FORMATTAZIONE ---
  const eurFmt = new Intl.NumberFormat("it-IT", { style: "currency", currency: "EUR" });
  function fmtEur(v) {
    return eurFmt.format(Number(v) || 0);
  }
  function toIsoDateInput(val) {
    if (!val) return "";
    const s = String(val).trim();
    const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/);
    if (isoMatch) return isoMatch[1];
    const itMatch = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (itMatch) return `${itMatch[3]}-${itMatch[2].padStart(2, "0")}-${itMatch[1].padStart(2, "0")}`;
    return "";
  }

  function fmtDateIt(iso) {
    if (!iso) return "—";
    const m = String(iso).match(/^(\d{4})-(\d{2})-(\d{2})/);
    if (m) return `${m[3]}/${m[2]}/${m[1]}`;
    const d = new Date(iso);
    if (isNaN(d.getTime())) return iso;
    return d.toLocaleDateString("it-IT");
  }
  function esc(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }
  function toast(msg) {
    const c = document.getElementById("toastContainer");
    const t = document.createElement("div");
    t.className = "toast";
    t.textContent = msg;
    c.appendChild(t);
    setTimeout(() => t.remove(), 3600);
  }
  function nextId(list, key = "ID") {
    const seqMax = list.reduce((max, item) => Math.max(max, Number(item[key]) || 0), 0);
    const stampId = Number(String(Date.now()).slice(-9));
    return Math.max(seqMax + 1, stampId);
  }
  function bindClick(id, fn) {
    const el = document.getElementById(id);
    if (el) el.addEventListener("click", fn);
  }


  // --- MOTORE TARIFFARIO (Porting fedelissimo di Tariffe.cs e Decisioni.cs) ---
  function selectTariffPlan(facilityName, row) {
    const useDateStr = row.DAL || row.DATADOMANDA || new Date().toISOString().slice(0, 10);
    const useDate = new Date(useDateStr);
    const plans = (state.db.Tariffari || []).filter(p => p.Struttura === facilityName);

    const matching = plans.filter(p => {
      let refDate = useDate;
      if (p.Criterio === "Anno di utilizzo") {
        if (Number(p.Anno) !== useDate.getFullYear()) return false;
      } else if (p.Criterio === "Data domanda" && row.DATADOMANDA) {
        refDate = new Date(row.DATADOMANDA);
      } else if (p.Criterio === "Data autorizzazione" && row.DATAAUTORIZZAZIONE) {
        refDate = new Date(row.DATAAUTORIZZAZIONE);
      }
      const dStart = new Date(p.ValidaDal);
      const dEnd = new Date(p.ValidaAl);
      return refDate >= dStart && refDate <= dEnd;
    });

    if (matching.length === 0) {
      // Fallback sul tariffario più recente della struttura o sul seed 2026
      if (plans.length > 0) {
        return plans.slice().sort((a, b) => Number(b.Anno) - Number(a.Anno))[0];
      }
      const seedPlans = (window.SPAZI_SEED && window.SPAZI_SEED.tariffari || []).filter(p => p.Struttura === facilityName);
      if (seedPlans.length > 0) return seedPlans[0];
      return { Struttura: facilityName, Anno: new Date().getFullYear(), Delibera: "", Note: "", Righe: [] };
    }
    matching.sort((a, b) => new Date(b.ValidaDal) - new Date(a.ValidaDal));
    return matching[0];
  }

  function computeBaseRate(line, local, shortUse, days, uses, heat) {
    if (days < 1 || uses < 1) throw new Error("Giorni e numero utilizzi devono essere almeno 1.");
    if (line.Unita === "coppia utilizzi") {
      // 10 euro per 2 utilizzi = 5 euro a utilizzo anche dispari
      return (Number(line.OrdinariaBreve) * uses) / 2;
    }
    if (line.Unita === "giorno riscaldamento") {
      return (heat ? Number(line.OrdinariaGiorno) : Number(line.OrdinariaBreve)) * days * uses;
    }
    const firstDays = local ? Number(line.PrimiGiorniAgevolata) : Number(line.PrimiGiorniOrdinaria);
    if (firstDays > 0) {
      const maxG = Number(line.MassimoGiorni) || 0;
      if (maxG > 0 && days > maxG) {
        throw new Error(`La tariffa prevede al massimo ${maxG} giorni consecutivi.`);
      }
      const rateFirst = local ? Number(line.AgevolataGiorno) : Number(line.OrdinariaGiorno);
      const rateNext = local ? Number(line.GiorniSuccessiviAgevolata) : Number(line.GiorniSuccessiviOrdinaria);
      return (Math.min(days, firstDays) * rateFirst + Math.max(0, days - firstDays) * rateNext) * uses;
    }
    const unitRate = local
      ? (shortUse ? Number(line.AgevolataBreve) : Number(line.AgevolataGiorno))
      : (shortUse ? Number(line.OrdinariaBreve) : Number(line.OrdinariaGiorno));
    return unitRate * days * uses;
  }

  function finalizeAmounts(row) {
    const components = ["COSTOSALA", "COSTOPULIZIA", "COSTOCUCINA", "COSTOPULIZIACUCINA", "COSTOAUDIO", "COSTOCAUZIONE"];
    const computed = components.reduce((sum, k) => sum + (Number(row[k]) || 0), 0);
    let approved = computed;
    if (row.RETTIFICAGIUNTA) {
      approved = Number(row.IMPORTODELIBERATO) || 0;
    }
    row.COSTOCALCOLATO = Math.round(computed * 100) / 100;
    row.TARIFFATOT = Math.round(approved * 100) / 100;
    const isFreeOrCancelled = Boolean(row.GRATUITO) || Boolean(row.ANNULLATO);
    const payable = isFreeOrCancelled ? 0 : row.TARIFFATOT;
    row.IMPONIBILE = Math.round((payable * 100 / 122) * 100) / 100;
    row.IVA = Math.round((payable - row.IMPONIBILE) * 100) / 100;
    row.DAPAGARE = payable;
    return row;
  }

  // --- NAVIGAZIONE E VISTE ---
  function setView(viewName) {
    state.currentView = viewName;
    state.filters.search = "";
    state.filters.year = "ALL";
    state.filters.status = "ALL";

    document.querySelectorAll(".nav-item").forEach(btn => {
      btn.classList.toggle("active", btn.dataset.view === viewName);
    });
    document.getElementById("sidebar").classList.remove("open");

    const titles = {
      dashboard: ["Dashboard & Statistiche", "Quadro sintetico delle autorizzazioni, delle domande e degli incassi"],
      calendario: ["Calendario Prenotazioni", "Vista mensile delle occupazioni e delle autorizzazioni distinte per struttura"],
      forum: ["Forum San Martino", "Gestione domande, autorizzazioni annuali (/F) e tariffazioni"],
      casa: ["Centro C.A.S.A. Beverare", "Gestione domande, autorizzazioni annuali (/C) e tariffazioni"],
      sala: ["Sala Civica Capoluogo", "Gestione domande, autorizzazioni progressive (/S) e riscaldamento"],
      pagamenti: ["Pagamenti & Solleciti", "Monitoraggio autorizzazioni, somme richieste, incassi registrati e solleciti"],
      stampe: ["Stampe & Report Ufficiali", "Stampa panoramica singolo utilizzatore, riepilogo solleciti e registri"],
      persone: ["Anagrafica Persone Fisiche", "Rubrica richiedenti privati e verifica residenza nel Comune"],
      associazioni: ["Anagrafica Associazioni ed Enti", "Rubrica associazioni, comitati, scuole ed enti del terzo settore"],
      tariffari: ["Tariffari Annuali (Delibere G.C.)", "Aggiornamento tariffe, decorrenze e criteri in base alle delibere di Giunta"],
      impostazioni: ["Impostazioni Cartella & File Condiviso", "Configura la cartella predefinita e il file unico archivio-spazi.json per l'ufficio"]
    };
    const [t, sub] = titles[viewName] || ["Spazi Comune", ""];
    document.getElementById("pageTitle").textContent = t;
    document.getElementById("pageSubtitle").textContent = sub;

    document.body.className = "view-" + viewName;
    const topbar = document.querySelector(".main-area .topbar");
    if (topbar) {
      topbar.className = "topbar theme-" + viewName;
    }

    renderCurrentView();
  }

  function renderCurrentView() {
    const v = state.currentView;
    const container = document.getElementById("viewContainer");
    if (v === "dashboard") return renderDashboard(container);
    if (v === "calendario") return renderCalendarView(container);
    if (v === "forum") return renderFacilityView(container, "Prenotazioni");
    if (v === "casa") return renderFacilityView(container, "Prenotazioni_CASA");
    if (v === "sala") return renderFacilityView(container, "Prenotazioni_SALA");
    if (v === "pagamenti") return renderPaymentsView(container);
    if (v === "stampe") return renderPrintsSectionView(container);
    if (v === "persone") return renderRegistryView(container, "Anagrafica");
    if (v === "associazioni") return renderRegistryView(container, "Associazioni");
    if (v === "tariffari") return renderTariffsView(container);
    if (v === "impostazioni" || v === "sync") return renderSettingsView(container);
  }

  function updateSidebarBadges() {
    const countActive = tbl => (state.db[tbl] || []).filter(r => !r._deleted).length;
    document.getElementById("nav-count-forum").textContent = countActive("Prenotazioni");
    document.getElementById("nav-count-casa").textContent = countActive("Prenotazioni_CASA");
    document.getElementById("nav-count-sala").textContent = countActive("Prenotazioni_SALA");
  }


  function getOverdueUnpaidAuths() {
    const todayIso = new Date().toISOString().slice(0, 10);
    return ["Prenotazioni", "Prenotazioni_CASA", "Prenotazioni_SALA"].flatMap(tbl =>
      (state.db[tbl] || [])
        .filter(r => !r._deleted && !r.ANNULLATO && Number(r.NUMAUTORIZZAZIONE) > 0 && !r.GRATUITO && !r.PAGATO && (Number(r.DAPAGARE) || 0) > 0)
        .map(r => ({ ...r, _table: tbl }))
        .filter(r => {
          const endIso = toIsoDateInput(r.AL || r.DAL);
          return endIso && endIso < todayIso;
        })
    );
  }


  function inspectDraftAnomalies(r) {
    const anomalies = [];
    const who = String(r.ASSOCIAZIONE || r.RICHIEDENTE || "").trim();
    if (!who) anomalies.push("Manca sia il richiedente sia l'associazione");
    if (!toIsoDateInput(r.DATADOMANDA)) anomalies.push("Data domanda mancante");
    if (!String(r.PROTDOMANDA || "").trim()) anomalies.push("Protocollo domanda mancante");
    if (!String(r.RICHIESTA || "").trim()) anomalies.push("Evento / attività non indicata");
    const d1 = toIsoDateInput(r.DAL);
    const d2 = toIsoDateInput(r.AL || r.DAL);
    if (!d1) anomalies.push("Data di utilizzo ('Dal giorno') mancante");
    if (d1 && d2 && d2 < d1) anomalies.push("Data 'Al giorno' precedente a 'Dal giorno'");
    if ((Number(r.COSTOCALCOLATO) || 0) > 0 && !r.GRATUITO) {
      anomalies.push(`Importo calcolato (${fmtEur(r.COSTOCALCOLATO)}) senza autorizzazione rilasciata`);
    }
    if (!anomalies.length) anomalies.push("Campi minimi compilati · in attesa di rilascio atto");
    return anomalies;
  }

  function openDraftsAuditModal() {
    const tables = ["Prenotazioni", "Prenotazioni_CASA", "Prenotazioni_SALA"];
    const drafts = tables.flatMap(tbl =>
      (state.db[tbl] || [])
        .filter(r => !r._deleted && !(Number(r.NUMAUTORIZZAZIONE) > 0) && !r.ANNULLATO)
        .map(r => ({ ...r, _table: tbl }))
    );

    const bodyEl = document.getElementById("draftsAuditBody");
    const sumEl = document.getElementById("draftsAuditSummary");
    if (!bodyEl) return;

    if (sumEl) {
      sumEl.textContent = `Totale domande in istruttoria: ${drafts.length}`;
    }

    if (!drafts.length) {
      bodyEl.innerHTML = `<p class="text-muted">Non ci sono domande in istruttoria da verificare.</p>`;
      document.getElementById("draftsAuditModal").classList.remove("hidden");
      return;
    }

    bodyEl.innerHTML = `
      <p class="text-sm text-muted" style="margin:0 0 12px;">
        Elenco delle domande non ancora numerate con segnalazione automatica di eventuali campi mancanti o anomalie di inserimento dell'operatore:
      </p>
      <div class="table-wrap">
        <table class="data-table">
          <thead>
            <tr>
              <th>ID / Struttura</th>
              <th>Richiedente / Associazione</th>
              <th>Domanda / Periodo</th>
              <th>Segnalazioni / Anomalie</th>
              <th>Azioni</th>
            </tr>
          </thead>
          <tbody>
            ${drafts.map(d => {
              const fac = FACILITIES[d._table];
              const issues = inspectDraftAnomalies(d);
              const isIncomplete = !String(d.ASSOCIAZIONE || d.RICHIEDENTE || "").trim() || !toIsoDateInput(d.DAL) || !String(d.RICHIESTA || "").trim();
              return `
                <tr class="${isIncomplete ? "row-cancelled" : ""}">
                  <td class="mono"><strong>#${d.ID}</strong><br><span class="text-xs text-muted">${esc(fac.shortName)}</span></td>
                  <td>
                    <strong>${esc(d.ASSOCIAZIONE || d.RICHIEDENTE || "— Soggetto mancante —")}</strong>
                    ${d.ASSOCIAZIONE && d.RICHIEDENTE ? `<br><span class="text-xs text-muted">Ref: ${esc(d.RICHIEDENTE)}</span>` : ""}
                  </td>
                  <td>
                    <span class="text-xs">Dom: ${fmtDateIt(d.DATADOMANDA)} · Prot: ${esc(d.PROTDOMANDA || "—")}</span><br>
                    <span class="text-xs text-muted">Uso: ${fmtDateIt(d.DAL)}${d.AL && d.AL !== d.DAL ? " → " + fmtDateIt(d.AL) : ""} · ${esc(d.RICHIESTA || "Evento mancante")}</span>
                  </td>
                  <td>
                    <ul class="text-xs" style="margin:0; padding-left:16px;">
                      ${issues.map(it => `<li>${esc(it)}</li>`).join("")}
                    </ul>
                  </td>
                  <td>
                    <div style="display:flex; gap:5px; flex-wrap:wrap;">
                      <button type="button" class="btn btn-sm btn-secondary" data-audit-edit-table="${d._table}" data-audit-edit-id="${d.ID}">Apri / Completa</button>
                      <button type="button" class="btn btn-sm btn-danger" data-audit-del-table="${d._table}" data-audit-del-id="${d.ID}">Elimina</button>
                    </div>
                  </td>
                </tr>
              `;
            }).join("")}
          </tbody>
        </table>
      </div>
    `;

    bodyEl.querySelectorAll("button[data-audit-edit-table]").forEach(btn => {
      btn.addEventListener("click", () => {
        document.getElementById("draftsAuditModal").classList.add("hidden");
        openPracticeModal(btn.dataset.auditEditTable, Number(btn.dataset.auditEditId));
      });
    });

    bodyEl.querySelectorAll("button[data-audit-del-table]").forEach(btn => {
      btn.addEventListener("click", () => {
        const t = btn.dataset.auditDelTable;
        const id = Number(btn.dataset.auditDelId);
        deletePractice(t, id, false);
        openDraftsAuditModal();
      });
    });

    document.getElementById("draftsAuditModal").classList.remove("hidden");
  }


  const DOW_FULL_NAMES = ["Domenica", "Lunedì", "Martedì", "Mercoledì", "Giovedì", "Venerdì", "Sabato"];
  const DOW_SHORT_NAMES = ["Dom", "Lun", "Mar", "Mer", "Gio", "Ven", "Sab"];

  function getSpecificSessions(item) {
    if (item && item.ricorrenza === "DATE_SPECIFICHE" && Array.isArray(item.dateSpecifica)) {
      return item.dateSpecifica.filter(s => s && toIsoDateInput(s.data));
    }
    return [];
  }

  function getItemTimesOnIso(item, iso) {
    const specs = getSpecificSessions(item);
    if (specs.length > 0) {
      const matches = specs.filter(s => toIsoDateInput(s.data) === iso);
      if (matches.length > 0) {
        return { daOra: matches[0].daOra || item.DAORA || "", aOra: matches[0].aOra || item.AORA || "" };
      }
    }
    return { daOra: item.DAORA || "", aOra: item.AORA || "" };
  }

  function itemOccursOnIso(item, iso) {
    const specs = getSpecificSessions(item);
    if (specs.length > 0) {
      return specs.some(s => toIsoDateInput(s.data) === iso);
    }
    const start = toIsoDateInput(item.DAL);
    const end = toIsoDateInput(item.AL || item.DAL);
    if (!start || iso < start || iso > end) return false;
    if (item.ricorrenza === "SETTIMANALE" && Array.isArray(item.giorniSettimana) && item.giorniSettimana.length > 0) {
      const [yy, mm, dd] = iso.split("-").map(Number);
      const dow = new Date(yy, mm - 1, dd).getDay();
      return item.giorniSettimana.map(Number).includes(dow);
    }
    return true;
  }

  function expandItemDatesWithTimes(item) {
    const specs = getSpecificSessions(item);
    if (specs.length > 0) {
      return specs.map(s => ({
        iso: toIsoDateInput(s.data),
        daOra: s.daOra || item.DAORA || "",
        aOra: s.aOra || item.AORA || ""
      }));
    }
    const start = toIsoDateInput(item.DAL);
    const end = toIsoDateInput(item.AL || item.DAL);
    if (!start) return [];
    const [sy, sm, sd] = start.split("-").map(Number);
    const [ey, em, ed] = (end || start).split("-").map(Number);
    let cur = new Date(sy, sm - 1, sd);
    const last = new Date(ey, em - 1, ed);
    const isWeekly = item.ricorrenza === "SETTIMANALE" && Array.isArray(item.giorniSettimana) && item.giorniSettimana.length > 0;
    const allowed = isWeekly ? new Set(item.giorniSettimana.map(Number)) : null;
    const out = [];
    let guard = 0;
    while (cur <= last && guard < 4000) {
      if (!allowed || allowed.has(cur.getDay())) {
        const iso = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`;
        out.push({ iso, daOra: item.DAORA || "", aOra: item.AORA || "" });
      }
      cur.setDate(cur.getDate() + 1);
      guard++;
    }
    return out;
  }

  function itemsScheduleOverlap(itemA, itemB) {
    const listA = expandItemDatesWithTimes(itemA);
    const listB = expandItemDatesWithTimes(itemB);
    if (!listA.length || !listB.length) return false;

    const toMins = t => {
      if (!t || !String(t).includes(":")) return null;
      const [hh, mm] = String(t).split(":").map(Number);
      return hh * 60 + (mm || 0);
    };

    const byDateB = new Map();
    listB.forEach(b => {
      if (!byDateB.has(b.iso)) byDateB.set(b.iso, []);
      byDateB.get(b.iso).push(b);
    });

    for (const a of listA) {
      const matches = byDateB.get(a.iso);
      if (!matches) continue;
      const s1m = toMins(a.daOra);
      const e1m = toMins(a.aOra);
      for (const b of matches) {
        if (s1m == null || e1m == null) return true;
        const s2m = toMins(b.daOra);
        const e2m = toMins(b.aOra);
        if (s2m == null || e2m == null) return true;
        if (s1m < e2m && e1m > s2m) return true;
      }
    }
    return false;
  }

  function formatRecurrenceBadgeText(item) {
    const specs = getSpecificSessions(item);
    if (specs.length > 0) {
      const sortedDates = specs.map(s => toIsoDateInput(s.data)).filter(Boolean).sort();
      const dows = Array.from(new Set(sortedDates.map(iso => {
        const [yy, mm, dd] = iso.split("-").map(Number);
        return new Date(yy, mm - 1, dd).getDay();
      })));
      const order = [1, 2, 3, 4, 5, 6, 0];
      dows.sort((a, b) => order.indexOf(a) - order.indexOf(b));
      const daysLabel = dows.length > 0 && dows.length <= 4
        ? " (" + dows.map(d => DOW_SHORT_NAMES[d]).join(", ") + ")"
        : "";
      const span = sortedDates.length > 1
        ? ` dal ${fmtDateIt(sortedDates[0])} al ${fmtDateIt(sortedDates[sortedDates.length - 1])}`
        : sortedDates.length === 1 ? ` del ${fmtDateIt(sortedDates[0])}` : "";
      return `${specs.length} utilizzi${daysLabel}${span}`;
    }
    if (item.ricorrenza === "SETTIMANALE" && Array.isArray(item.giorniSettimana) && item.giorniSettimana.length > 0) {
      const order = [1, 2, 3, 4, 5, 6, 0];
      const sorted = item.giorniSettimana.map(Number).sort((a, b) => order.indexOf(a) - order.indexOf(b));
      const uses = Number(item.PLURIUTILIZZO) > 1 ? ` (${item.PLURIUTILIZZO} utilizzi)` : "";
      return "ogni " + sorted.map(d => DOW_FULL_NAMES[d] || "").join(", ") + uses;
    }
    if (Number(item.PLURIUTILIZZO) > 1) {
      return `${item.PLURIUTILIZZO} utilizzi nel periodo`;
    }
    return "";
  }

  // --- VISTA 1: DASHBOARD & STATISTICHE ---
  function renderDashboard(container) {
    updateSidebarBadges();
    const allTables = ["Prenotazioni", "Prenotazioni_CASA", "Prenotazioni_SALA"];
    const allRows = allTables.flatMap(t => (state.db[t] || []).filter(r => !r._deleted).map(r => ({ ...r, _table: t })));

    const years = Array.from(new Set(allRows.map(r => String(r.ANNOAUTORIZZAZIONE || new Date().getFullYear())))).sort((a, b) => b - a);
    const selYear = state.filters.year !== "ALL" ? state.filters.year : "ALL";
    const rows = selYear === "ALL" ? allRows : allRows.filter(r => String(r.ANNOAUTORIZZAZIONE) === selYear);

    const issued = rows.filter(r => Number(r.NUMAUTORIZZAZIONE) > 0 && !r.ANNULLATO);
    const drafts = rows.filter(r => !(Number(r.NUMAUTORIZZAZIONE) > 0) && !r.ANNULLATO);
    const cancelled = rows.filter(r => Boolean(r.ANNULLATO));
    const totalDue = issued.reduce((s, r) => s + (Number(r.DAPAGARE) || 0), 0);
    const totalPaid = issued.filter(r => r.PAGATO).reduce((s, r) => s + (Number(r.IMPORTOPAGATO) || Number(r.DAPAGARE) || 0), 0);
    const paidPct = totalDue > 0 ? Math.min(100, Math.round((totalPaid / totalDue) * 100)) : 0;
    const freeCount = issued.filter(r => r.GRATUITO).length;

    const byFacility = allTables.map(t => {
      const fIssued = issued.filter(r => r._table === t);
      const fAmount = fIssued.reduce((s, r) => s + (Number(r.DAPAGARE) || 0), 0);
      return {
        table: t,
        view: FACILITIES[t].view,
        label: FACILITIES[t].name,
        count: fIssued.length,
        amount: fAmount,
        colorClass: t === "Prenotazioni" ? "fill-emerald" : t === "Prenotazioni_CASA" ? "fill-amber" : "fill-violet"
      };
    });
    const maxCount = Math.max(1, ...byFacility.map(x => x.count));

    const privCount = issued.filter(r => r.PRIVATO).length;
    const assocCount = issued.filter(r => !r.PRIVATO).length;
    const totalSubj = Math.max(1, privCount + assocCount);

    container.innerHTML = `
      <div class="filter-bar">
        <select id="dashYearFilter">
          <option value="ALL">Tutti gli anni in archivio</option>
          ${years.map(y => `<option value="${y}" ${selYear === y ? "selected" : ""}>Anno ${y}</option>`).join("")}
        </select>
        <span class="text-sm text-muted">Pagato rispetto al richiesto: <strong>${paidPct}%</strong> (${fmtEur(totalPaid)} su ${fmtEur(totalDue)})</span>
      </div>

      ${(() => {
        const overdue = getOverdueUnpaidAuths();
        if (!overdue.length) return "";
        const totOver = overdue.reduce((s, r) => s + (Number(r.DAPAGARE) || 0), 0);
        return `
          <div class="overdue-alert-bar">
            <div>
              <strong>⚠ Avviso Pagamenti Scaduti: ${overdue.length} autorizzazioni risultano non ancora pagate dopo la data dell'evento</strong>
              <div class="text-xs text-muted">Importo complessivo da riscuotere su eventi già svolti: <strong>${fmtEur(totOver)}</strong></div>
            </div>
            <button type="button" class="btn btn-sm btn-secondary" id="dashGoOverdueBtn">Verifica e Sollecita →</button>
          </div>
        `;
      })()}

      <div class="kpi-grid">
        <div class="kpi-card kpi-emerald dash-clickable" data-go-view="forum" title="Vai a Forum San Martino">
          <div class="kpi-label">Autorizzazioni Rilasciate</div>
          <div class="kpi-value">${issued.length}</div>
          <div class="kpi-meta">${freeCount} con concessione gratuita · ${cancelled.length} annullate</div>
        </div>
        <div class="kpi-card kpi-amber">
          <div class="kpi-label">Domande in Istruttoria</div>
          <div class="kpi-value">${drafts.length}</div>
          <div class="kpi-meta" style="display:flex; align-items:center; justify-content:space-between; gap:6px; flex-wrap:wrap; margin-top:4px;">
            <span>In attesa di numerazione</span>
            <button type="button" class="btn btn-sm btn-secondary" id="btnOpenDraftsAudit">🔍 Verifica (${drafts.length})</button>
          </div>
        </div>
        <div class="kpi-card dash-clickable" data-go-view="pagamenti" title="Vai a Pagamenti & Solleciti">
          <div class="kpi-label">Importi Richiesti</div>
          <div class="kpi-value">${fmtEur(totalDue)}</div>
          <div class="kpi-meta">Pagato: ${fmtEur(totalPaid)} (<strong>${paidPct}%</strong> del richiesto)</div>
        </div>
        <div class="kpi-card kpi-violet dash-clickable" data-go-view="associazioni" title="Vai ad Anagrafica Associazioni">
          <div class="kpi-label">Anagrafiche Censite</div>
          <div class="kpi-value">${state.db.Anagrafica.length + state.db.Associazioni.length}</div>
          <div class="kpi-meta">${state.db.Anagrafica.length} privati · ${state.db.Associazioni.length} associazioni</div>
        </div>
      </div>

      <div class="stats-split">
        <div class="panel-card">
          <div class="panel-header">
            <h3 class="panel-title">Distribuzione Autorizzazioni per Struttura</h3>
          </div>
          ${byFacility.map(f => `
            <div class="bar-row dash-clickable" data-go-view="${f.view}" title="Apri ${esc(f.label)}">
              <div class="bar-meta">
                <span>${f.label}</span>
                <span>${f.count} atti · ${fmtEur(f.amount)}</span>
              </div>
              <div class="bar-track">
                <div class="bar-fill ${f.colorClass}" style="width: ${Math.round((f.count / maxCount) * 100)}%"></div>
              </div>
            </div>
          `).join("")}
        </div>

        <div class="panel-card">
          <div class="panel-header">
            <h3 class="panel-title">Tipologia Utilizzatori &amp; Ripartizione</h3>
          </div>
          <div class="bar-row dash-clickable" data-go-view="associazioni" title="Apri Anagrafica Associazioni">
            <div class="bar-meta">
              <span>Associazioni, Enti e Scuole</span>
              <span>${assocCount} (${Math.round((assocCount / totalSubj) * 100)}%)</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill" style="width: ${Math.round((assocCount / totalSubj) * 100)}%"></div>
            </div>
          </div>
          <div class="bar-row dash-clickable" data-go-view="persone" title="Apri Anagrafica Persone Fisiche">
            <div class="bar-meta">
              <span>Cittadini Privati / Famiglie</span>
              <span>${privCount} (${Math.round((privCount / totalSubj) * 100)}%)</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill fill-violet" style="width: ${Math.round((privCount / totalSubj) * 100)}%"></div>
            </div>
          </div>
          <div class="bar-row mt-12">
            <div class="bar-meta">
              <span>Incassato rispetto al richiesto</span>
              <span>${paidPct}% (${fmtEur(totalPaid)} / ${fmtEur(totalDue)})</span>
            </div>
            <div class="bar-track">
              <div class="bar-fill fill-emerald" style="width: ${paidPct}%"></div>
            </div>
          </div>
        </div>
      </div>

      <div class="panel-card">
        <div class="panel-header">
          <h3 class="panel-title">Ultime Pratiche ed Autorizzazioni</h3>
          <button class="btn btn-sm btn-secondary" id="dashNewPractice">+ Nuova Domanda</button>
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Struttura</th>
                <th>N. Atto</th>
                <th>Richiedente / Associazione</th>
                <th>Periodo</th>
                <th>Da Pagare</th>
                <th>Stato</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
              ${allRows.slice().sort((a, b) => String(b.DATADOMANDA || "").localeCompare(String(a.DATADOMANDA || ""))).slice(0, 10).map(r => {
                const fac = FACILITIES[r._table];
                const who = r.ASSOCIAZIONE ? `${esc(r.ASSOCIAZIONE)} (${esc(r.RICHIEDENTE)})` : esc(r.RICHIEDENTE || "—");
                const numLabel = Number(r.NUMAUTORIZZAZIONE) > 0 ? `${r.NUMAUTORIZZAZIONE}${fac.codeSuffix}/${r.ANNOAUTORIZZAZIONE}` : "Bozza";
                const statusBadge = r.ANNULLATO
                  ? `<span class="badge badge-cancelled">Annullata</span>`
                  : Number(r.NUMAUTORIZZAZIONE) > 0
                    ? `<span class="badge badge-issued">Rilasciata</span>`
                    : `<span class="badge badge-draft">In istruttoria</span>`;
                return `
                  <tr>
                    <td><strong>${fac.shortName}</strong></td>
                    <td class="mono">${numLabel}</td>
                    <td>${who}</td>
                    <td>${fmtDateIt(r.DAL)} ${r.AL && r.AL !== r.DAL ? "→ " + fmtDateIt(r.AL) : ""}</td>
                    <td class="mono">${r.GRATUITO ? "Gratuito" : fmtEur(r.DAPAGARE)}</td>
                    <td>${statusBadge}</td>
                    <td>
                      <div style="display:flex; gap:5px; flex-wrap:wrap;">
                        <button type="button" class="btn btn-sm btn-ghost" data-action="edit" data-table="${r._table}" data-id="${r.ID}" onclick="window.SpaziApp.editPractice(\'${r._table}\', ${r.ID})">Modifica</button>
                        ${Number(r.NUMAUTORIZZAZIONE) > 0 ? `<button type="button" class="btn btn-sm btn-secondary" onclick="window.SpaziApp.printAuthorization('${r._table}', ${r.ID})">Stampa</button>` : ""}
                        <button type="button" class="btn btn-sm btn-danger" onclick="window.SpaziApp.deletePractice('${r._table}', ${r.ID})">Elimina</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join("") || `<tr><td colspan="7" class="text-muted">Nessuna pratica presente. Clicca su "Nuova Domanda / Autorizzazione" per iniziare.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("dashYearFilter").addEventListener("change", e => {
      state.filters.year = e.target.value;
      renderDashboard(container);
    });
    container.querySelectorAll("[data-go-view]").forEach(el => {
      el.addEventListener("click", () => {
        const targetView = el.getAttribute("data-go-view");
        if (targetView) setView(targetView);
      });
    });
    bindClick("dashNewPractice", () => openPracticeModal("Prenotazioni", null));
    bindClick("btnOpenDraftsAudit", openDraftsAuditModal);
    bindClick("dashGoOverdueBtn", () => { state.filters.payState = "OVERDUE"; setView("pagamenti"); });
  }


  // --- VISTA CALENDARIO MENSILE PRENOTAZIONI ---
  function renderCalendarView(container) {
    updateSidebarBadges();
    const year = Number(state.filters.calYear);
    const month = Number(state.filters.calMonth); // 0..11
    const facFilter = state.filters.calFacility || "ALL";

    const monthDate = new Date(year, month, 1);
    const monthLabel = monthDate.toLocaleDateString("it-IT", { month: "long", year: "numeric" });

    // Monday-first grid (0 = Monday, 6 = Sunday)
    const firstDow = (monthDate.getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    const tables = facFilter === "ALL"
      ? ["Prenotazioni", "Prenotazioni_CASA", "Prenotazioni_SALA"]
      : [facFilter];

    const practiceEvents = tables.flatMap(tbl =>
      (state.db[tbl] || [])
        .filter(r => !r._deleted && !r.ANNULLATO && r.DAL)
        .map(r => ({
          ...r,
          _kind: "PRACTICE",
          _table: tbl,
          _startIso: toIsoDateInput(r.DAL),
          _endIso: toIsoDateInput(r.AL || r.DAL)
        }))
    );

    const blockEvents = (state.db.BlocchiCalendario || [])
      .filter(b => !b._deleted && b.DAL && (facFilter === "ALL" || b.struttura === facFilter))
      .map(b => ({
        ...b,
        _kind: "BLOCK",
        _table: b.struttura,
        _startIso: toIsoDateInput(b.DAL),
        _endIso: toIsoDateInput(b.AL || b.DAL)
      }));

    const allEvents = [...blockEvents, ...practiceEvents];

    const todayIso = new Date().toISOString().slice(0, 10);
    const totalCells = Math.ceil((firstDow + daysInMonth) / 7) * 7;
    const cells = [];

    for (let i = 0; i < totalCells; i++) {
      let cellYear = year;
      let cellMonth = month;
      let dayNum = i - firstDow + 1;
      let outside = false;

      if (dayNum < 1) {
        outside = true;
        dayNum = prevMonthDays + dayNum;
        cellMonth = month - 1;
        if (cellMonth < 0) { cellMonth = 11; cellYear--; }
      } else if (dayNum > daysInMonth) {
        outside = true;
        dayNum = dayNum - daysInMonth;
        cellMonth = month + 1;
        if (cellMonth > 11) { cellMonth = 0; cellYear++; }
      }

      const iso = `${cellYear}-${String(cellMonth + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
      const dayEvents = allEvents.filter(ev => itemOccursOnIso(ev, iso));
      cells.push({ iso, dayNum, outside, isToday: iso === todayIso, dayEvents });
    }

    const weekdays = ["Lun", "Mar", "Mer", "Gio", "Ven", "Sab", "Dom"];

    const overdueAll = getOverdueUnpaidAuths();
    const overdueBannerHtml = overdueAll.length > 0
      ? `<div class="overdue-alert-bar">
          <div>
            <strong>⚠ ${overdueAll.length} autorizzazioni scadute e non ancora pagate</strong>
            <div class="text-xs text-muted">Eventi già conclusi con versamento ancora mancante (${fmtEur(overdueAll.reduce((s, x) => s + (Number(x.DAPAGARE) || 0), 0))}).</div>
          </div>
          <button type="button" class="btn btn-sm btn-secondary" id="calGoOverdueBtn">Apri Pagamenti →</button>
        </div>`
      : "";

    container.innerHTML = `
      ${overdueBannerHtml}
      <div class="panel-card">
        <div class="cal-toolbar">
          <div class="cal-nav-group">
            <button type="button" class="btn btn-ghost" id="calPrevMonth">◀ Mese prec.</button>
            <div class="cal-month-label">${esc(monthLabel)}</div>
            <button type="button" class="btn btn-ghost" id="calNextMonth">Mese succ. ▶</button>
            <button type="button" class="btn btn-sm btn-secondary" id="calTodayBtn">Oggi</button>
          </div>

          <div style="display:flex; gap:12px; align-items:center; flex-wrap:wrap;">
            <div class="cal-legend">
              <span class="cal-legend-item"><span class="cal-swatch swatch-forum"></span> Forum</span>
              <span class="cal-legend-item"><span class="cal-swatch swatch-casa"></span> C.A.S.A.</span>
              <span class="cal-legend-item"><span class="cal-swatch swatch-sala"></span> Sala Civica</span>
              <span class="cal-legend-item"><span class="cal-swatch swatch-indisp"></span> Indisponibile</span>
              <span class="cal-legend-item"><span class="cal-swatch swatch-amm"></span> Amministrazione</span>
              <span class="cal-legend-item"><span class="cal-swatch swatch-pren"></span> Prenotazione</span>
            </div>
            <select id="calFacilitySelect" style="padding:7px 10px; border:1px solid var(--border); border-radius:8px; font-size:13px;">
              <option value="ALL" ${facFilter === "ALL" ? "selected" : ""}>Tutte le strutture</option>
              <option value="Prenotazioni" ${facFilter === "Prenotazioni" ? "selected" : ""}>Solo Forum San Martino</option>
              <option value="Prenotazioni_CASA" ${facFilter === "Prenotazioni_CASA" ? "selected" : ""}>Solo Centro C.A.S.A.</option>
              <option value="Prenotazioni_SALA" ${facFilter === "Prenotazioni_SALA" ? "selected" : ""}>Solo Sala Civica</option>
            </select>
            <button type="button" class="btn btn-sm btn-primary" id="btnNewCalBlock">+ Segna Indisponibilità / Prenotazione</button>
          </div>
        </div>

        <div class="cal-grid">
          ${weekdays.map(w => `<div class="cal-weekday">${w}</div>`).join("")}
          ${cells.map(c => `
            <div class="cal-day-cell ${c.outside ? "cal-outside" : ""} ${c.isToday ? "cal-today" : ""}">
              <div class="cal-day-num">
                <span>${c.dayNum}</span>
                ${c.dayEvents.length > 0 ? `<span class="text-xs text-muted">${c.dayEvents.length}</span>` : ""}
              </div>
              <div class="cal-events-stack">
                ${c.dayEvents.map(ev => {
                  if (ev._kind === "BLOCK") {
                    const bCls = ev.tipo === "INDISPONIBILITA"
                      ? "cal-pill-block-indisp"
                      : ev.tipo === "AMMINISTRAZIONE"
                        ? "cal-pill-block-amm"
                        : "cal-pill-block-pren";
                    const recTag = ev.ricorrenza === "SETTIMANALE" ? "🔁 " : "";
                    const prefix = (ev.tipo === "INDISPONIBILITA" ? "🚫 " : ev.tipo === "AMMINISTRAZIONE" ? "🏛 " : "📌 ") + recTag;
                    const facShort = FACILITIES[ev.struttura]?.shortName || "";
                    return `
                      <button type="button"
                        class="cal-event-pill ${bCls}"
                        data-block-id="${ev.ID}"
                        title="${esc(facShort)} · ${esc(ev.titolo || "")}${ev.note ? " — " + esc(ev.note) : ""}">
                        ${esc(prefix + (facShort ? "[" + facShort + "] " : "") + (ev.titolo || ""))}
                      </button>
                    `;
                  }
                  const pillCls = ev._table === "Prenotazioni"
                    ? "cal-pill-forum"
                    : ev._table === "Prenotazioni_CASA"
                      ? "cal-pill-casa"
                      : "cal-pill-sala";
                  const isIssued = Number(ev.NUMAUTORIZZAZIONE) > 0;
                  const who = ev.ASSOCIAZIONE || ev.RICHIEDENTE || "Prenotazione";
                  const dayTimes = getItemTimesOnIso(ev, c.iso);
                  const timeStr = dayTimes.daOra ? `${dayTimes.daOra} ` : "";
                  const recPrefix = (ev.ricorrenza === "SETTIMANALE" || ev.ricorrenza === "DATE_SPECIFICHE") ? "🗓 " : "";
                  const recDesc = formatRecurrenceBadgeText(ev);
                  return `
                    <button type="button"
                      class="cal-event-pill ${pillCls} ${isIssued ? "" : "cal-pill-draft"}"
                      data-cal-table="${ev._table}"
                      data-cal-id="${ev.ID}"
                      title="${esc(FACILITIES[ev._table].shortName)} · ${esc(who)}${recDesc ? " (" + esc(recDesc) + ")" : ""}${ev.RICHIESTA ? " — " + esc(ev.RICHIESTA) : ""}">
                      ${esc(recPrefix + timeStr + who)}
                    </button>
                  `;
                }).join("")}
              </div>
            </div>
          `).join("")}
        </div>
      </div>
    `;

    bindClick("calPrevMonth", () => {
      let m = state.filters.calMonth - 1;
      let y = state.filters.calYear;
      if (m < 0) { m = 11; y--; }
      state.filters.calMonth = m;
      state.filters.calYear = y;
      renderCalendarView(container);
    });
    bindClick("calNextMonth", () => {
      let m = state.filters.calMonth + 1;
      let y = state.filters.calYear;
      if (m > 11) { m = 0; y++; }
      state.filters.calMonth = m;
      state.filters.calYear = y;
      renderCalendarView(container);
    });
    bindClick("calTodayBtn", () => {
      const now = new Date();
      state.filters.calYear = now.getFullYear();
      state.filters.calMonth = now.getMonth();
      renderCalendarView(container);
    });
    document.getElementById("calFacilitySelect").addEventListener("change", e => {
      state.filters.calFacility = e.target.value;
      renderCalendarView(container);
    });
    bindClick("btnNewCalBlock", () => openCalBlockModal(null));
    bindClick("calGoOverdueBtn", () => { state.filters.payState = "OVERDUE"; setView("pagamenti"); });
    container.querySelectorAll("button[data-block-id]").forEach(btn => {
      btn.addEventListener("click", ev => {
        ev.stopPropagation();
        openCalBlockModal(Number(btn.dataset.blockId));
      });
    });
    container.querySelectorAll("button[data-cal-table]").forEach(btn => {
      btn.addEventListener("click", ev => {
        ev.stopPropagation();
        openCalendarBookingDetail(btn.dataset.calTable, Number(btn.dataset.calId));
      });
    });
  }

  let activeCalendarPractice = null;

  function openCalendarBookingDetail(tableName, rowId) {
    const fac = FACILITIES[tableName];
    const list = state.db[tableName] || [];
    const r = list.find(x => Number(x.ID) === Number(rowId));
    if (!r || !fac) return toast("Prenotazione non trovata.");

    activeCalendarPractice = { table: tableName, id: Number(r.ID) };
    const isIssued = Number(r.NUMAUTORIZZAZIONE) > 0;
    const who = r.ASSOCIAZIONE ? `${r.ASSOCIAZIONE} (Ref. ${r.RICHIEDENTE || "—"})` : (r.RICHIEDENTE || "—");

    document.getElementById("calModalBadge").textContent = fac.name.toUpperCase();
    document.getElementById("calModalTitle").textContent = isIssued
      ? `Autorizzazione n. ${r.NUMAUTORIZZAZIONE}${fac.codeSuffix} / ${r.ANNOAUTORIZZAZIONE}`
      : `Domanda in Istruttoria #${r.ID}`;

    const services = [
      r.SALA ? "Sala" : null,
      r.CUCINA ? "Cucina" : null,
      r.PULIZIASALA ? "Pulizia sala" : null,
      r.PULIZIACUCINA ? "Pulizia cucina" : null,
      r.AUDIO ? "Audio/Video" : null,
      r.CAUZIONE ? "Cauzione" : null,
      r.RISCALDAMENTO ? "Riscaldamento" : null
    ].filter(Boolean).join(", ") || "Utilizzo sala";

    document.getElementById("calModalBody").innerHTML = `
      <div class="detail-kv-grid">
        <div class="kv-item span-2"><span>Richiedente / Associazione</span><strong>${esc(who)}</strong></div>
        <div class="kv-item"><span>Stato Pratica</span><strong>${isIssued ? "Autorizzazione Rilasciata" : "In Istruttoria (Bozza)"}</strong></div>
        <div class="kv-item span-2"><span>Evento / Attività</span><strong>${esc(r.RICHIESTA || "—")}</strong></div>
        <div class="kv-item"><span>Protocollo / Data Dom.</span><strong>${esc(r.PROTDOMANDA || "—")} · ${fmtDateIt(r.DATADOMANDA)}</strong></div>
        <div class="kv-item"><span>Periodo</span><strong>${fmtDateIt(r.DAL)} ${r.AL && r.AL !== r.DAL ? "→ " + fmtDateIt(r.AL) : ""} ${formatRecurrenceBadgeText(r) ? "(" + esc(formatRecurrenceBadgeText(r)) + " · " + (r.PLURIUTILIZZO || 1) + " utilizzi)" : "(" + (r.GIORNI || 1) + " gg)"}</strong></div>
        <div class="kv-item"><span>Orario</span><strong>${esc(r.DAORA || "—")} - ${esc(r.AORA || "—")}</strong></div>
        <div class="kv-item"><span>Importo da Pagare</span><strong class="mono">${r.GRATUITO ? "Gratuito" : fmtEur(r.DAPAGARE)} (${r.PAGATO ? "Pagato" : "Da pagare"})</strong></div>
        <div class="kv-item span-3"><span>Servizi e Dotazioni</span><strong>${esc(services)}</strong></div>
        ${(() => {
          const specs = getSpecificSessions(r);
          if (!specs.length) return "";
          const listTxt = specs.map(s => {
            const [yy, mm, dd] = toIsoDateInput(s.data).split("-").map(Number);
            const dw = DOW_SHORT_NAMES[new Date(yy, mm - 1, dd).getDay()] || "";
            return `${dw} ${fmtDateIt(s.data)} (${s.daOra || "—"}-${s.aOra || "—"})`;
          }).join(" · ");
          return `<div class="kv-item span-3"><span>Calendario Date Specifiche (${specs.length})</span><strong>${esc(listTxt)}</strong></div>`;
        })()}
        ${r.NOTE ? `<div class="kv-item span-3"><span>Note Particolari</span><strong>${esc(r.NOTE)}</strong></div>` : ""}
      </div>
    `;

    const btnPrint = document.getElementById("btnCalPrintAuth");
    if (btnPrint) btnPrint.classList.toggle("hidden", !isIssued);

    document.getElementById("calendarBookingModal").classList.remove("hidden");
  }



  function blockOccursOnIso(b, iso) {
    const start = toIsoDateInput(b.DAL);
    const end = toIsoDateInput(b.AL || b.DAL);
    if (!start || iso < start || iso > end) return false;
    if (b.ricorrenza === "SETTIMANALE" && Array.isArray(b.giorniSettimana) && b.giorniSettimana.length > 0) {
      const [yy, mm, dd] = iso.split("-").map(Number);
      const dow = new Date(yy, mm - 1, dd).getDay();
      return b.giorniSettimana.map(Number).includes(dow);
    }
    return true;
  }

  function blockOverlapsRange(b, start1, end1) {
    const start2 = toIsoDateInput(b.DAL);
    const end2 = toIsoDateInput(b.AL || b.DAL);
    if (!start2 || start1 > end2 || end1 < start2) return false;
    if (b.ricorrenza === "SETTIMANALE" && Array.isArray(b.giorniSettimana) && b.giorniSettimana.length > 0) {
      const s = start1 > start2 ? start1 : start2;
      const e = end1 < end2 ? end1 : end2;
      const [sy, sm, sd] = s.split("-").map(Number);
      const [ey, em, ed] = e.split("-").map(Number);
      let cur = new Date(sy, sm - 1, sd);
      const last = new Date(ey, em - 1, ed);
      const allowed = new Set(b.giorniSettimana.map(Number));
      let guard = 0;
      while (cur <= last && guard < 4000) {
        if (allowed.has(cur.getDay())) return true;
        cur.setDate(cur.getDate() + 1);
        guard++;
      }
      return false;
    }
    return true;
  }

  function updateCalBlockRecurrenceUI() {
    const recMode = document.getElementById("cb_ricorrenza").value;
    const box = document.getElementById("cb_weekdays_box");
    if (!box) return;
    box.classList.toggle("hidden", recMode !== "SETTIMANALE");
    if (recMode !== "SETTIMANALE") return;

    const dal = document.getElementById("cb_dal").value;
    const al = document.getElementById("cb_al").value || dal;
    const dows = Array.from(document.querySelectorAll('input[name="cb_dow"]:checked')).map(cb => Number(cb.value));
    const prevEl = document.getElementById("cb_recurrence_preview");
    if (!prevEl) return;

    if (!dal || !al || al < dal || !dows.length) {
      prevEl.textContent = "Seleziona almeno un giorno della settimana e l'intervallo Dal → Al.";
      return;
    }
    const [sy, sm, sd] = dal.split("-").map(Number);
    const [ey, em, ed] = al.split("-").map(Number);
    let cur = new Date(sy, sm - 1, sd);
    const last = new Date(ey, em - 1, ed);
    const allowed = new Set(dows);
    let count = 0;
    let guard = 0;
    while (cur <= last && guard < 4000) {
      if (allowed.has(cur.getDay())) count++;
      cur.setDate(cur.getDate() + 1);
      guard++;
    }
    prevEl.innerHTML = `Verranno evidenziate <strong>${count}</strong> date nel calendario tra il ${fmtDateIt(dal)} e il ${fmtDateIt(al)}.`;
  }

  function openCalBlockModal(blockId) {
    if (!Array.isArray(state.db.BlocchiCalendario)) state.db.BlocchiCalendario = [];
    const existing = blockId != null
      ? state.db.BlocchiCalendario.find(b => Number(b.ID) === Number(blockId))
      : null;

    const today = new Date().toISOString().slice(0, 10);
    document.getElementById("cb_id").value = existing ? existing.ID : "";
    document.getElementById("cb_tipo").value = existing ? existing.tipo : "INDISPONIBILITA";
    document.getElementById("cb_struttura").value = existing ? existing.struttura : (state.filters.calFacility !== "ALL" ? state.filters.calFacility : "Prenotazioni");
    document.getElementById("cb_titolo").value = existing ? (existing.titolo || "") : "";
    document.getElementById("cb_ricorrenza").value = existing && existing.ricorrenza === "SETTIMANALE" ? "SETTIMANALE" : "SINGOLO";
    document.getElementById("cb_dal").value = existing ? toIsoDateInput(existing.DAL) : today;
    document.getElementById("cb_al").value = existing ? toIsoDateInput(existing.AL || existing.DAL) : today;
    document.getElementById("cb_daora").value = existing ? (existing.DAORA || "08:00") : "08:00";
    document.getElementById("cb_aora").value = existing ? (existing.AORA || "23:00") : "23:00";
    document.getElementById("cb_note").value = existing ? (existing.note || "") : "";

    const savedDows = existing && Array.isArray(existing.giorniSettimana) ? existing.giorniSettimana.map(Number) : [];
    document.querySelectorAll('input[name="cb_dow"]').forEach(cb => {
      cb.checked = savedDows.includes(Number(cb.value));
    });
    updateCalBlockRecurrenceUI();

    document.getElementById("calBlockTitle").textContent = existing
      ? "Modifica Evento Calendario"
      : "Nuova Indisponibilità / Prenotazione Diretta";

    const delBtn = document.getElementById("btnDeleteCalBlock");
    if (delBtn) {
      delBtn.classList.toggle("hidden", !existing);
      delBtn.onclick = () => {
        if (!existing) return;
        if (!confirm("Eliminare questo evento dal calendario?")) return;
        state.db.BlocchiCalendario = state.db.BlocchiCalendario.filter(x => Number(x.ID) !== Number(existing.ID));
        saveDatabase("Evento calendario eliminato");
        document.getElementById("calBlockModal").classList.add("hidden");
        renderCurrentView();
        toast("Evento rimosso dal calendario.");
      };
    }

    document.getElementById("calBlockModal").classList.remove("hidden");
  }

  function saveCalBlockModal() {
    if (!Array.isArray(state.db.BlocchiCalendario)) state.db.BlocchiCalendario = [];
    const idRaw = document.getElementById("cb_id").value;
    const id = idRaw ? Number(idRaw) : 0;
    const tipo = document.getElementById("cb_tipo").value;
    const struttura = document.getElementById("cb_struttura").value;
    const titolo = document.getElementById("cb_titolo").value.trim();
    const ricorrenza = document.getElementById("cb_ricorrenza").value;
    const giorniSettimana = ricorrenza === "SETTIMANALE"
      ? Array.from(document.querySelectorAll('input[name="cb_dow"]:checked')).map(cb => Number(cb.value))
      : [];
    const dal = document.getElementById("cb_dal").value;
    const al = document.getElementById("cb_al").value || dal;
    const daora = document.getElementById("cb_daora").value;
    const aora = document.getElementById("cb_aora").value;
    const note = document.getElementById("cb_note").value.trim();

    if (!titolo) return alert("Inserisci la descrizione o il motivo dell'evento.");
    if (!dal) return alert("Inserisci la data iniziale.");
    if (al < dal) return alert("La data finale non può precedere la data iniziale.");
    if (ricorrenza === "SETTIMANALE" && !giorniSettimana.length) {
      return alert("Seleziona almeno un giorno della settimana per l'evento ripetitivo.");
    }

    const idx = state.db.BlocchiCalendario.findIndex(x => Number(x.ID) === id && id > 0);
    const rec = {
      ID: idx >= 0 ? id : nextId(state.db.BlocchiCalendario, "ID"),
      _version: idx >= 0 ? (Number(state.db.BlocchiCalendario[idx]._version) || 1) + 1 : 1,
      tipo,
      struttura,
      titolo,
      ricorrenza,
      giorniSettimana,
      DAL: dal,
      AL: al,
      DAORA: daora,
      AORA: aora,
      note
    };

    if (idx >= 0) state.db.BlocchiCalendario[idx] = rec;
    else state.db.BlocchiCalendario.push(rec);

    saveDatabase("Calendario aggiornato");
    document.getElementById("calBlockModal").classList.add("hidden");
    renderCurrentView();
    toast(ricorrenza === "SETTIMANALE" ? "Evento ripetitivo salvato nel calendario." : "Evento salvato nel calendario.");
  }

  // --- VISTA GESTIONE PAGAMENTI & SOLLECITI ---
  let activePaymentContext = { tableName: null, id: null, reminders: [] };

  function renderPaymentsView(container) {
    updateSidebarBadges();
    const tables = ["Prenotazioni", "Prenotazioni_CASA", "Prenotazioni_SALA"];
    const allAuths = tables.flatMap(tbl =>
      (state.db[tbl] || [])
        .filter(r => !r._deleted && Number(r.NUMAUTORIZZAZIONE) > 0 && !r.ANNULLATO)
        .map(r => ({ ...r, _table: tbl }))
    );

    const years = Array.from(new Set(allAuths.map(r => String(r.ANNOAUTORIZZAZIONE || "")).filter(Boolean))).sort((a, b) => Number(b) - Number(a));
    const qSubj = String(state.filters.paySubject || "").trim().toLowerCase();
    const selYear = state.filters.payYear || "ALL";
    const selFac = state.filters.payFacility || "ALL";
    const selState = state.filters.payState || "ALL";

    const filtered = allAuths.filter(r => {
      if (selFac !== "ALL" && r._table !== selFac) return false;
      if (selYear !== "ALL" && String(r.ANNOAUTORIZZAZIONE) !== selYear) return false;
      const todayIso = new Date().toISOString().slice(0, 10);
      const endIso = toIsoDateInput(r.AL || r.DAL);
      if (selState === "OVERDUE" && (r.PAGATO || r.GRATUITO || !endIso || endIso >= todayIso)) return false;
      if (selState === "UNPAID" && (r.PAGATO || r.GRATUITO)) return false;
      if (selState === "PAID" && !r.PAGATO) return false;
      if (selState === "FREE" && !r.GRATUITO) return false;
      if (!qSubj) return true;
      return [r.ASSOCIAZIONE, r.RICHIEDENTE, r.CFRICHIEDENTE, r.CF, r.PIVA, r.RICHIESTA]
        .some(v => String(v || "").toLowerCase().includes(qSubj));
    }).sort((a, b) => (Number(b.ANNOAUTORIZZAZIONE) - Number(a.ANNOAUTORIZZAZIONE)) || (Number(b.NUMAUTORIZZAZIONE) - Number(a.NUMAUTORIZZAZIONE)));

    const totRichiesto = filtered.reduce((s, r) => s + (Number(r.DAPAGARE) || 0), 0);
    const totPagato = filtered.filter(r => r.PAGATO).reduce((s, r) => s + (Number(r.IMPORTOPAGATO) || Number(r.DAPAGARE) || 0), 0);

    container.innerHTML = `
      <div class="panel-card">
        <div class="filter-bar">
          <input type="text" id="payFilterSubject" placeholder="Filtra per soggetto (associazione, cognome/nome, C.F., P.IVA)..." value="${esc(state.filters.paySubject)}" />
          <select id="payFilterYear">
            <option value="ALL">Tutti gli anni</option>
            ${years.map(y => `<option value="${y}" ${selYear === y ? "selected" : ""}>Anno ${y}</option>`).join("")}
          </select>
          <select id="payFilterFacility">
            <option value="ALL" ${selFac === "ALL" ? "selected" : ""}>Tutte le strutture</option>
            <option value="Prenotazioni" ${selFac === "Prenotazioni" ? "selected" : ""}>Forum San Martino</option>
            <option value="Prenotazioni_CASA" ${selFac === "Prenotazioni_CASA" ? "selected" : ""}>Centro C.A.S.A. Beverare</option>
            <option value="Prenotazioni_SALA" ${selFac === "Prenotazioni_SALA" ? "selected" : ""}>Sala Civica Capoluogo</option>
          </select>
          <select id="payFilterState">
            <option value="ALL" ${selState === "ALL" ? "selected" : ""}>Tutti i pagamenti</option>
            <option value="OVERDUE" ${selState === "OVERDUE" ? "selected" : ""}>⚠ Scaduti (evento già passato, non pagati)</option>
            <option value="UNPAID" ${selState === "UNPAID" ? "selected" : ""}>Da pagare</option>
            <option value="PAID" ${selState === "PAID" ? "selected" : ""}>Pagati</option>
            <option value="FREE" ${selState === "FREE" ? "selected" : ""}>Gratuiti</option>
          </select>
        </div>

        <div class="text-sm text-muted" style="margin-bottom: 12px;">
          <strong>${filtered.length}</strong> autorizzazioni · Somma richiesta: <strong>${fmtEur(totRichiesto)}</strong> · Somma incassata: <strong>${fmtEur(totPagato)}</strong>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Autorizzazione</th>
                <th>Struttura</th>
                <th>Soggetto</th>
                <th>Somma Richiesta</th>
                <th>Stato &amp; Pagamento</th>
                <th>Solleciti</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map(r => {
                const fac = FACILITIES[r._table];
                const subj = r.ASSOCIAZIONE
                  ? `<strong>${esc(r.ASSOCIAZIONE)}</strong><br><span class="text-xs text-muted">${esc(r.RICHIEDENTE || "")}</span>`
                  : `<strong>${esc(r.RICHIEDENTE || "—")}</strong>`;
                const sols = Array.isArray(r._solleciti) ? r._solleciti : [];
                const solHtml = sols.length > 0
                  ? sols.map(s => `<div class="text-xs"><strong>${esc(s.modalita)}</strong> · ${fmtDateIt(s.data)} ${s.prot ? "(Prot. " + esc(s.prot) + ")" : ""}</div>`).join("")
                  : `<span class="text-xs text-muted">Nessun sollecito</span>`;
                const paidInfo = r.GRATUITO
                  ? `<span class="badge badge-lilac">Gratuito</span>`
                  : r.PAGATO
                    ? `<span class="badge badge-paid">Pagato ${fmtEur(r.IMPORTOPAGATO || r.DAPAGARE)}</span><br><span class="text-xs text-muted">il ${fmtDateIt(r.DATAPAGATO)}</span>`
                    : `<span class="badge badge-unpaid">Da pagare</span>`;

                return `
                  <tr>
                    <td class="mono"><strong>${r.NUMAUTORIZZAZIONE}${fac.codeSuffix} / ${r.ANNOAUTORIZZAZIONE}</strong><br><span class="text-xs text-muted">del ${fmtDateIt(r.DATAAUTORIZZAZIONE)}</span></td>
                    <td><strong>${esc(fac.shortName)}</strong></td>
                    <td>${subj}</td>
                    <td class="mono"><strong>${r.GRATUITO ? "€ 0,00" : fmtEur(r.DAPAGARE)}</strong></td>
                    <td>${paidInfo}</td>
                    <td>${solHtml}</td>
                    <td>
                      <button type="button" class="btn btn-sm btn-primary" onclick="window.SpaziApp.openPaymentModal('${r._table}', ${r.ID})">€ Pagamento / Solleciti</button>
                    </td>
                  </tr>
                `;
              }).join("") || `<tr><td colspan="7" class="text-muted">Nessuna autorizzazione trovata con i filtri selezionati.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("payFilterSubject").addEventListener("input", e => {
      state.filters.paySubject = e.target.value;
      renderPaymentsView(container);
    });
    document.getElementById("payFilterYear").addEventListener("change", e => {
      state.filters.payYear = e.target.value;
      renderPaymentsView(container);
    });
    document.getElementById("payFilterFacility").addEventListener("change", e => {
      state.filters.payFacility = e.target.value;
      renderPaymentsView(container);
    });
    document.getElementById("payFilterState").addEventListener("change", e => {
      state.filters.payState = e.target.value;
      renderPaymentsView(container);
    });
    bindClick("btnFilterOverdueNow", () => {
      state.filters.payState = state.filters.payState === "OVERDUE" ? "ALL" : "OVERDUE";
      renderPaymentsView(container);
    });
  }

  function renderPaymentRemindersTable() {
    const body = document.getElementById("payRemindersTableBody");
    if (!body) return;
    const list = activePaymentContext.reminders || [];
    if (!list.length) {
      body.innerHTML = `<tr><td colspan="4" class="text-xs text-muted">Nessun sollecito registrato per questa autorizzazione.</td></tr>`;
      return;
    }
    body.innerHTML = list.map((s, i) => `
      <tr>
        <td>${fmtDateIt(s.data)}</td>
        <td class="mono">${esc(s.prot || "—")}</td>
        <td><strong>${esc(s.modalita || "PEC")}</strong></td>
        <td><button type="button" class="btn btn-sm btn-danger" onclick="window.SpaziApp.removePaymentReminder(${i})">✕</button></td>
      </tr>
    `).join("");
  }

  function openPaymentModal(tableName, rowId) {
    const fac = FACILITIES[tableName];
    const r = (state.db[tableName] || []).find(x => Number(x.ID) === Number(rowId));
    if (!r || !fac) return;

    activePaymentContext = {
      tableName,
      id: Number(r.ID),
      reminders: Array.isArray(r._solleciti) ? JSON.parse(JSON.stringify(r._solleciti)) : []
    };

    document.getElementById("pm_table").value = tableName;
    document.getElementById("pm_id").value = r.ID;
    document.getElementById("payModalBadge").textContent = fac.name.toUpperCase();
    document.getElementById("payModalTitle").textContent = `Autorizzazione n. ${r.NUMAUTORIZZAZIONE}${fac.codeSuffix} / ${r.ANNOAUTORIZZAZIONE}`;

    const who = r.ASSOCIAZIONE ? `${r.ASSOCIAZIONE} (${r.RICHIEDENTE || "—"})` : (r.RICHIEDENTE || "—");
    document.getElementById("payPracticeSummary").innerHTML = `
      <div class="kv-item span-2"><span>Soggetto</span><strong>${esc(who)}</strong></div>
      <div class="kv-item"><span>Somma Richiesta</span><strong class="mono">${r.GRATUITO ? "€ 0,00 (Gratuito)" : fmtEur(r.DAPAGARE)}</strong></div>
    `;

    document.getElementById("pm_PAGATO").checked = Boolean(r.PAGATO);
    document.getElementById("pm_DATAPAGATO").value = toIsoDateInput(r.DATAPAGATO) || new Date().toISOString().slice(0, 10);
    document.getElementById("pm_IMPORTOPAGATO").value = Number(r.IMPORTOPAGATO || (r.PAGATO ? r.DAPAGARE : 0)).toFixed(2);

    document.getElementById("sol_DATA").value = new Date().toISOString().slice(0, 10);
    document.getElementById("sol_PROT").value = "";
    document.getElementById("sol_MODALITA").value = "PEC";

    renderPaymentRemindersTable();
    document.getElementById("paymentReminderModal").classList.remove("hidden");
  }

  function commitPaymentAndReminders(r, paidFlag, paidAmount, paidDate) {
    r.PAGATO = Boolean(paidFlag);
    r.DATAPAGATO = paidDate;
    r.IMPORTOPAGATO = Math.round((Number(paidAmount) || 0) * 100) / 100;
    r._solleciti = activePaymentContext.reminders.slice();
    r._version = (Number(r._version) || 1) + 1;
    r._updatedAt = new Date().toISOString();

    saveDatabase("Pagamento aggiornato");
    document.getElementById("incompletePaymentModal").classList.add("hidden");
    document.getElementById("paymentReminderModal").classList.add("hidden");
    renderCurrentView();
    toast(r.PAGATO ? "Pagamento completo registrato (PAGATO)." : "Dati pagamento parziale e solleciti salvati.");
  }

  function savePaymentAndRemindersModal() {
    const tableName = document.getElementById("pm_table").value;
    const rowId = Number(document.getElementById("pm_id").value);
    const list = state.db[tableName] || [];
    const idx = list.findIndex(x => Number(x.ID) === rowId);
    if (idx < 0) return;

    const r = list[idx];
    const dueCents = Math.round((r.GRATUITO ? 0 : (Number(r.DAPAGARE) || 0)) * 100);
    const paidAmount = Number(document.getElementById("pm_IMPORTOPAGATO").value) || 0;
    const paidCents = Math.round(paidAmount * 100);
    const paidDate = document.getElementById("pm_DATAPAGATO").value;
    const manualChecked = document.getElementById("pm_PAGATO").checked;

    // Se l'importo inserito copre l'intera somma richiesta, seleziona in automatico PAGATO
    if (paidCents >= dueCents && dueCents > 0) {
      document.getElementById("pm_PAGATO").checked = true;
      commitPaymentAndReminders(r, true, paidAmount, paidDate);
      return;
    }

    // Se non è stato inserito alcun importo (0 €) e non è spuntato PAGATO, salva solo eventuali solleciti
    if (paidCents === 0 && !manualChecked) {
      commitPaymentAndReminders(r, false, 0, paidDate);
      return;
    }

    // Altrimenti l'importo è inferiore al totale dovuto (oppure PAGATO è spuntato con somma incompleta): apri popup di avviso
    const diff = Math.max(0, (dueCents - paidCents) / 100);
    const bodyEl = document.getElementById("incompletePayBody");
    if (bodyEl) {
      bodyEl.innerHTML = `
        <p style="margin:0 0 12px;">La somma inserita (<strong>${fmtEur(paidAmount)}</strong>) non corrisponde all'intero importo richiesto (<strong>${fmtEur(dueCents / 100)}</strong>).</p>
        <div class="detail-kv-grid">
          <div class="kv-item"><span>Somma richiesta</span><strong class="mono">${fmtEur(dueCents / 100)}</strong></div>
          <div class="kv-item"><span>Somma inserita</span><strong class="mono">${fmtEur(paidAmount)}</strong></div>
          <div class="kv-item"><span>Differenza mancante</span><strong class="mono text-danger">${fmtEur(diff)}</strong></div>
        </div>
        <p class="text-sm text-muted" style="margin:12px 0 0;">Come vuoi procedere?</p>
      `;
    }

    const btnFull = document.getElementById("btnIncPayCompleteFull");
    const btnPart = document.getElementById("btnIncPaySavePartial");
    const btnBack = document.getElementById("btnIncPayBack");
    const btnX = document.getElementById("closeIncompletePayModal");

    if (btnFull) {
      btnFull.onclick = () => {
        const fullVal = dueCents / 100;
        document.getElementById("pm_IMPORTOPAGATO").value = fullVal.toFixed(2);
        document.getElementById("pm_PAGATO").checked = true;
        commitPaymentAndReminders(r, true, fullVal, paidDate);
      };
    }
    if (btnPart) {
      btnPart.onclick = () => {
        document.getElementById("pm_PAGATO").checked = false;
        commitPaymentAndReminders(r, false, paidAmount, paidDate);
      };
    }
    const closeWarn = () => document.getElementById("incompletePaymentModal").classList.add("hidden");
    if (btnBack) btnBack.onclick = closeWarn;
    if (btnX) btnX.onclick = closeWarn;

    document.getElementById("incompletePaymentModal").classList.remove("hidden");
  }

  // --- VISTA 2: ELENCO PRATICHE PER STRUTTURA ---
  function renderFacilityView(container, tableName) {
    updateSidebarBadges();
    const fac = FACILITIES[tableName];
    const all = (state.db[tableName] || []).filter(r => !r._deleted);
    const years = Array.from(new Set(all.map(r => String(r.ANNOAUTORIZZAZIONE || "")).filter(Boolean))).sort((a, b) => b - a);

    const term = state.filters.search.toLowerCase();
    const filtered = all.filter(r => {
      if (state.filters.year !== "ALL" && String(r.ANNOAUTORIZZAZIONE) !== state.filters.year) return false;
      if (state.filters.status === "ISSUED" && !(Number(r.NUMAUTORIZZAZIONE) > 0 && !r.ANNULLATO)) return false;
      if (state.filters.status === "DRAFT" && (Number(r.NUMAUTORIZZAZIONE) > 0 || r.ANNULLATO)) return false;
      if (state.filters.status === "CANCELLED" && !r.ANNULLATO) return false;
      if (state.filters.status === "UNPAID" && (r.PAGATO || r.GRATUITO || r.ANNULLATO)) return false;
      if (!term) return true;
      return [r.NUMAUTORIZZAZIONE, r.RICHIEDENTE, r.ASSOCIAZIONE, r.RICHIESTA, r.PROTDOMANDA, r.CFRICHIEDENTE]
        .some(v => String(v || "").toLowerCase().includes(term));
    }).sort((a, b) => (Number(b.ANNOAUTORIZZAZIONE) - Number(a.ANNOAUTORIZZAZIONE)) || (Number(b.NUMAUTORIZZAZIONE) - Number(a.NUMAUTORIZZAZIONE)) || (Number(b.ID) - Number(a.ID)));

    const totalSum = filtered.filter(r => !r.ANNULLATO).reduce((s, r) => s + (Number(r.DAPAGARE) || 0), 0);

    container.innerHTML = `
      <div class="panel-card">
        <div class="filter-bar">
          <input type="text" id="facSearch" placeholder="Cerca per numero, richiedente, associazione, evento o protocollo..." value="${esc(state.filters.search)}" />
          <select id="facYear">
            <option value="ALL">Tutti gli anni</option>
            ${years.map(y => `<option value="${y}" ${state.filters.year === y ? "selected" : ""}>Anno ${y}</option>`).join("")}
          </select>
          <select id="facStatus">
            <option value="ALL" ${state.filters.status === "ALL" ? "selected" : ""}>Tutti gli stati</option>
            <option value="ISSUED" ${state.filters.status === "ISSUED" ? "selected" : ""}>Autorizzazioni rilasciate</option>
            <option value="DRAFT" ${state.filters.status === "DRAFT" ? "selected" : ""}>Domande in istruttoria</option>
            <option value="UNPAID" ${state.filters.status === "UNPAID" ? "selected" : ""}>Da incassare</option>
            <option value="CANCELLED" ${state.filters.status === "CANCELLED" ? "selected" : ""}>Annullate</option>
          </select>
          <button class="btn btn-primary" id="btnNewInFacility">+ Nuova Domanda (${fac.shortName})</button>
        </div>

        <div class="text-sm text-muted" style="margin-bottom: 12px;">
          <strong>${filtered.length}</strong> pratiche visualizzate · Totale importi richiesti (attive): <strong>${fmtEur(totalSum)}</strong>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Atto N.</th>
                <th>Data Dom. / Prot.</th>
                <th>Richiedente / Associazione</th>
                <th>Evento e Periodo</th>
                <th>Calcolato</th>
                <th>Da Pagare</th>
                <th>Pagamento</th>
                <th>Stato</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
              ${filtered.map(r => {
                const numAct = Number(r.NUMAUTORIZZAZIONE) > 0
                  ? `<strong>${r.NUMAUTORIZZAZIONE}${fac.codeSuffix}</strong> / ${r.ANNOAUTORIZZAZIONE}`
                  : `<span class="text-muted">Non num.</span>`;
                const subj = r.ASSOCIAZIONE
                  ? `<strong>${esc(r.ASSOCIAZIONE)}</strong><br><span class="text-xs text-muted">Ref: ${esc(r.RICHIEDENTE || "—")}</span>`
                  : `<strong>${esc(r.RICHIEDENTE || "—")}</strong><br><span class="text-xs text-muted">Privato · ${esc(r.RESIDENZA || "")}</span>`;
                const payBadge = r.GRATUITO
                  ? `<span class="badge badge-lilac">Gratuito</span>`
                  : r.PAGATO
                    ? `<span class="badge badge-paid">Pagato</span>`
                    : `<span class="badge badge-unpaid">Da pagare</span>`;
                const stBadge = r.ANNULLATO
                  ? `<span class="badge badge-cancelled">Annullata</span>`
                  : Number(r.NUMAUTORIZZAZIONE) > 0
                    ? `<span class="badge badge-issued">Autorizzata</span>`
                    : `<span class="badge badge-draft">Bozza</span>`;
                return `
                  <tr class="${r.ANNULLATO ? "row-cancelled" : ""}">
                    <td class="mono">${numAct}</td>
                    <td>${fmtDateIt(r.DATADOMANDA)}<br><span class="text-xs text-muted">Prot. ${esc(r.PROTDOMANDA || "—")}</span></td>
                    <td>${subj}</td>
                    <td>${esc(r.RICHIESTA || "—")}<br><span class="text-xs text-muted">${fmtDateIt(r.DAL)} (${r.GIORNI || 1} gg)</span></td>
                    <td class="mono">${fmtEur(r.COSTOCALCOLATO)}</td>
                    <td class="mono"><strong>${fmtEur(r.DAPAGARE)}</strong></td>
                    <td>${payBadge}</td>
                    <td>${stBadge}</td>
                    <td>
                      <div style="display:flex; gap:5px; flex-wrap:wrap;">
                        <button type="button" class="btn btn-sm btn-ghost" data-action="edit" data-table="${tableName}" data-id="${r.ID}" onclick="window.SpaziApp.editPractice(\'${tableName}\', ${r.ID})">Modifica</button>
                        ${Number(r.NUMAUTORIZZAZIONE) > 0 ? `<button type="button" class="btn btn-sm btn-secondary" onclick="window.SpaziApp.printAuthorization('${tableName}', ${r.ID})">Autorizz.</button>` : ""}
                        
                        <button type="button" class="btn btn-sm btn-danger" onclick="window.SpaziApp.deletePractice('${tableName}', ${r.ID})">Elimina</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join("") || `<tr><td colspan="9" class="text-muted">Nessuna pratica trovata per ${fac.name}.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("facSearch").addEventListener("input", e => {
      state.filters.search = e.target.value;
      renderFacilityView(container, tableName);
    });
    document.getElementById("facYear").addEventListener("change", e => {
      state.filters.year = e.target.value;
      renderFacilityView(container, tableName);
    });
    document.getElementById("facStatus").addEventListener("change", e => {
      state.filters.status = e.target.value;
      renderFacilityView(container, tableName);
    });
    bindClick("btnNewInFacility", () => openPracticeModal(tableName, null));
  }

  // --- VISTA 3: ANAGRAFICHE (RICERCA PER NOME + POPUP DETTAGLIO + FORM DEDICATO) ---
  let activeDetailContext = { tableName: null, id: null, yearFilter: "ALL", searchFilter: "" };

  function renderRegistryView(container, tableName) {
    const isAssoc = tableName === "Associazioni";
    const list = (state.db[tableName] || []).slice().sort((a, b) =>
      String(isAssoc ? a.DENOMINAZIONE : a.COGNOME).localeCompare(String(isAssoc ? b.DENOMINAZIONE : b.COGNOME), "it")
    );
    const term = state.filters.search.trim().toLowerCase();
    const filtered = list.filter(item => {
      if (!term) return true;
      const nameVal = String(isAssoc ? (item.DENOMINAZIONE || "") : (item.COGNOME || "")).toLowerCase();
      return nameVal.includes(term);
    });

    container.innerHTML = `
      <div class="panel-card">
        <div class="filter-bar">
          <input type="text" id="regSearch" placeholder="Cerca per nome${isAssoc ? " dell'associazione" : " e cognome"}..." value="${esc(state.filters.search)}" />
          <button type="button" class="btn btn-primary" id="btnAddReg" data-reg-table="${tableName}">+ ${isAssoc ? "Nuova Associazione" : "Nuova Persona Fisica"}</button>
        </div>
        <div class="text-sm text-muted" style="margin-bottom: 12px;">
          <strong>${filtered.length}</strong> ${isAssoc ? "associazioni/enti" : "persone fisiche"} · Clicca su un nominativo per aprire la scheda, l'associazione collegata, l'elenco autorizzazioni per anno o avviare una nuova autorizzazione.
        </div>
        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                ${isAssoc
                  ? "<th>Nome Associazione / Ente</th><th>Partita IVA</th><th>Comune Sede</th><th>Referente</th><th>Contatti</th><th>Azioni</th>"
                  : "<th>Nome e Cognome</th><th>Codice Fiscale</th><th>Comune Residenza</th><th>Contatti</th><th>Azioni</th>"}
              </tr>
            </thead>
            <tbody>
              ${filtered.map(r => {
                const recId = isAssoc ? r.ID : r.IDANAG;
                if (isAssoc) {
                  return `
                    <tr class="clickable-row" onclick="window.SpaziApp.openRegistryDetail('Associazioni', ${recId})">
                      <td><strong>${esc(r.DENOMINAZIONE)}</strong><br><span class="text-xs text-muted">${esc(r.INDIRIZZOASSOCIAZIONE || "")}</span></td>
                      <td class="mono"><strong>${esc(r.PIVA || "—")}</strong>${r.CF ? `<br><span class="text-xs text-muted">C.F. ${esc(r.CF)}</span>` : ""}</td>
                      <td>${esc(r.CITTAASSOCIAZIONE || "—")}</td>
                      <td>${esc(r.COGNOME || "—")} ${r.QUALITA ? `<span class="text-xs text-muted">(${esc(r.QUALITA)})</span>` : ""}</td>
                      <td>${esc(r.MAIL || "")}<br><span class="text-xs text-muted">${esc(r.TELEFONO || "")}</span></td>
                      <td onclick="event.stopPropagation();">
                        <div style="display:flex; gap:5px;">
                          <button class="btn btn-sm btn-secondary" onclick="window.SpaziApp.openRegistryDetail('Associazioni', ${recId})">Apri scheda</button>
                          <button class="btn btn-sm btn-danger" onclick="window.SpaziApp.deleteRegistry('Associazioni', ${recId})">Elimina</button>
                        </div>
                      </td>
                    </tr>
                  `;
                }
                return `
                  <tr class="clickable-row" onclick="window.SpaziApp.openRegistryDetail('Anagrafica', ${recId})">
                    <td><strong>${esc(r.COGNOME)}</strong><br><span class="text-xs text-muted">${esc(r.INDIRIZZOPERSONA || "")}</span></td>
                    <td class="mono"><strong>${esc(r.CFPERSONA || "—")}</strong></td>
                    <td>${esc(r.CITTAPERSONA || "—")}</td>
                    <td>${esc(r.MAILPRIVATO || "")}<br><span class="text-xs text-muted">${esc(r.CELLULARE || "")}</span></td>
                    <td onclick="event.stopPropagation();">
                      <div style="display:flex; gap:5px;">
                        <button class="btn btn-sm btn-secondary" onclick="window.SpaziApp.openRegistryDetail('Anagrafica', ${recId})">Apri scheda</button>
                        <button class="btn btn-sm btn-danger" onclick="window.SpaziApp.deleteRegistry('Anagrafica', ${recId})">Elimina</button>
                      </div>
                    </td>
                  </tr>
                `;
              }).join("") || `<tr><td colspan="6" class="text-muted">Nessuna scheda trovata. Clicca sul pulsante in alto per inserirne una nuova.</td></tr>`}
            </tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("regSearch").addEventListener("input", e => {
      state.filters.search = e.target.value;
      renderRegistryView(container, tableName);
    });
    const addRegBtn = document.getElementById("btnAddReg");
    if (addRegBtn) addRegBtn.onclick = () => openRegistryFormModal(tableName, null);
  }

  function openRegistryFormModal(tableName, existingId) {
    const isAssoc = tableName === "Associazioni";
    document.getElementById("r_table").value = tableName;
    document.getElementById("r_id").value = existingId || "";
    document.getElementById("regFormBadge").textContent = isAssoc ? "ASSOCIAZIONI ED ENTI" : "PERSONE FISICHE";
    document.getElementById("regFormTitle").textContent = existingId
      ? (isAssoc ? "Modifica Associazione / Ente" : "Modifica Persona Fisica")
      : (isAssoc ? "Nuova Associazione / Ente" : "Nuova Persona Fisica");

    document.getElementById("regPersonFields").classList.toggle("hidden", isAssoc);
    document.getElementById("regAssocFields").classList.toggle("hidden", !isAssoc);

    const key = isAssoc ? "ID" : "IDANAG";
    const row = existingId != null
      ? ((state.db[tableName] || []).find(x => Number(x[key]) === Number(existingId)) || {})
      : {};

    if (!isAssoc) {
      document.getElementById("r_COGNOME").value = row.COGNOME || "";
      document.getElementById("r_CFPERSONA").value = row.CFPERSONA || "";
      document.getElementById("r_NATO").value = row.NATO || "";
      document.getElementById("r_DATANASCITA").value = row.DATANASCITA || "";
      document.getElementById("r_INDIRIZZOPERSONA").value = row.INDIRIZZOPERSONA || "";
      document.getElementById("r_CITTAPERSONA").value = row.CITTAPERSONA || "San Martino di Venezze";
      document.getElementById("r_PERSONALMENTE").checked = Boolean(row.PERSONALMENTE);
      document.getElementById("r_MAILPRIVATO").value = row.MAILPRIVATO || "";
      document.getElementById("r_CELLULARE").value = row.CELLULARE || "";
    } else {
      document.getElementById("r_DENOMINAZIONE").value = row.DENOMINAZIONE || "";
      document.getElementById("r_PIVA").value = row.PIVA || "";
      document.getElementById("r_CF").value = row.CF || "";
      document.getElementById("r_INDIRIZZOASSOCIAZIONE").value = row.INDIRIZZOASSOCIAZIONE || "";
      document.getElementById("r_CITTAASSOCIAZIONE").value = row.CITTAASSOCIAZIONE || "San Martino di Venezze";
      document.getElementById("r_TELEFONO").value = row.TELEFONO || "";
      document.getElementById("r_MAIL").value = row.MAIL || "";
      document.getElementById("r_QUALITA").value = row.QUALITA || "Presidente";
      document.getElementById("r_ASSOC_COGNOME").value = row.COGNOME || "";
      document.getElementById("r_ASSOC_CFPERSONA").value = row.CFPERSONA || "";
      document.getElementById("r_ASSOC_NATO").value = row.NATO || "";
      document.getElementById("r_ASSOC_DATANASCITA").value = row.DATANASCITA || "";
      document.getElementById("r_ASSOC_INDIRIZZOPERSONA").value = row.INDIRIZZOPERSONA || "";
      document.getElementById("r_ASSOC_CITTAPERSONA").value = row.CITTAPERSONA || "";
    }

    document.getElementById("registryFormModal").classList.remove("hidden");
  }

  function saveRegistryFormModal() {
    const tableName = document.getElementById("r_table").value;
    const isAssoc = tableName === "Associazioni";
    const existingIdRaw = document.getElementById("r_id").value;
    const existingId = existingIdRaw ? Number(existingIdRaw) : null;
    const key = isAssoc ? "ID" : "IDANAG";

    if (!isAssoc) {
      const cognome = document.getElementById("r_COGNOME").value.trim();
      const cf = document.getElementById("r_CFPERSONA").value.trim().toUpperCase();
      if (!cognome) return alert("Il campo 'Nome e Cognome' è obbligatorio per le persone fisiche.");
      if (!cf) return alert("Il campo 'Codice Fiscale' è obbligatorio per le persone fisiche.");

      const record = {
        IDANAG: existingId || nextId(state.db.Anagrafica, "IDANAG"),
        COGNOME: cognome,
        CFPERSONA: cf,
        NATO: document.getElementById("r_NATO").value.trim(),
        DATANASCITA: document.getElementById("r_DATANASCITA").value,
        INDIRIZZOPERSONA: document.getElementById("r_INDIRIZZOPERSONA").value.trim(),
        CITTAPERSONA: document.getElementById("r_CITTAPERSONA").value.trim(),
        PERSONALMENTE: document.getElementById("r_PERSONALMENTE").checked,
        MAILPRIVATO: document.getElementById("r_MAILPRIVATO").value.trim(),
        CELLULARE: document.getElementById("r_CELLULARE").value.trim()
      };

      const idx = state.db.Anagrafica.findIndex(x => Number(x.IDANAG) === record.IDANAG);
      if (idx >= 0) state.db.Anagrafica[idx] = record;
      else state.db.Anagrafica.push(record);
    } else {
      const denom = document.getElementById("r_DENOMINAZIONE").value.trim();
      const piva = document.getElementById("r_PIVA").value.trim();
      if (!denom) return alert("Il campo 'Nome dell'Associazione' è obbligatorio per le associazioni.");
      if (!piva) return alert("Il campo 'Partita IVA' è obbligatorio per le associazioni.");

      const record = {
        ID: existingId || nextId(state.db.Associazioni, "ID"),
        DENOMINAZIONE: denom,
        PIVA: piva,
        CF: document.getElementById("r_CF").value.trim().toUpperCase(),
        INDIRIZZOASSOCIAZIONE: document.getElementById("r_INDIRIZZOASSOCIAZIONE").value.trim(),
        CITTAASSOCIAZIONE: document.getElementById("r_CITTAASSOCIAZIONE").value.trim(),
        TELEFONO: document.getElementById("r_TELEFONO").value.trim(),
        MAIL: document.getElementById("r_MAIL").value.trim(),
        QUALITA: document.getElementById("r_QUALITA").value.trim(),
        COGNOME: document.getElementById("r_ASSOC_COGNOME").value.trim(),
        CFPERSONA: document.getElementById("r_ASSOC_CFPERSONA").value.trim().toUpperCase(),
        NATO: document.getElementById("r_ASSOC_NATO").value.trim(),
        DATANASCITA: document.getElementById("r_ASSOC_DATANASCITA").value,
        INDIRIZZOPERSONA: document.getElementById("r_ASSOC_INDIRIZZOPERSONA").value.trim(),
        CITTAPERSONA: document.getElementById("r_ASSOC_CITTAPERSONA").value.trim()
      };

      const idx = state.db.Associazioni.findIndex(x => Number(x.ID) === record.ID);
      if (idx >= 0) state.db.Associazioni[idx] = record;
      else state.db.Associazioni.push(record);
    }

    saveDatabase("Anagrafica salvata");
    document.getElementById("registryFormModal").classList.add("hidden");
    renderCurrentView();
    toast("Scheda anagrafica salvata.");
  }

  function findRelatedAssociations(personRow) {
    const assocs = state.db.Associazioni || [];
    const cf = String(personRow.CFPERSONA || "").trim().toUpperCase();
    const cognome = String(personRow.COGNOME || "").trim().toLowerCase();
    return assocs.filter(a => {
      const aCf = String(a.CFPERSONA || "").trim().toUpperCase();
      const aRef = String(a.COGNOME || "").trim().toLowerCase();
      return (cf && aCf && cf === aCf) || (cognome && aRef && cognome === aRef);
    });
  }

  function findSubjectAuthorizations(tableName, subjectRow) {
    const isAssoc = tableName === "Associazioni";
    const denom = String(subjectRow.DENOMINAZIONE || "").trim().toLowerCase();
    const cognome = String(subjectRow.COGNOME || "").trim().toLowerCase();
    const cf = String(subjectRow.CFPERSONA || "").trim().toUpperCase();

    return ["Prenotazioni", "Prenotazioni_CASA", "Prenotazioni_SALA"].flatMap(tbl =>
      (state.db[tbl] || [])
        .filter(r => !r._deleted && Number(r.NUMAUTORIZZAZIONE) > 0)
        .map(r => ({ ...r, _table: tbl }))
        .filter(r => {
          if (isAssoc) {
            return denom && String(r.ASSOCIAZIONE || "").trim().toLowerCase() === denom;
          }
          const rCf = String(r.CFRICHIEDENTE || "").trim().toUpperCase();
          const rReq = String(r.RICHIEDENTE || "").trim().toLowerCase();
          return (cf && rCf && cf === rCf) || (cognome && rReq && cognome === rReq);
        })
    ).sort((a, b) => (Number(b.ANNOAUTORIZZAZIONE) - Number(a.ANNOAUTORIZZAZIONE)) || (Number(b.NUMAUTORIZZAZIONE) - Number(a.NUMAUTORIZZAZIONE)));
  }

  function openRegistryDetailModal(tableName, id, keepFilters = false) {
    const isAssoc = tableName === "Associazioni";
    const key = isAssoc ? "ID" : "IDANAG";
    const subject = (state.db[tableName] || []).find(x => Number(x[key]) === Number(id));
    if (!subject) return toast("Scheda non trovata.");

    if (!keepFilters) {
      activeDetailContext = { tableName, id: Number(id), yearFilter: "ALL", searchFilter: "" };
    } else {
      activeDetailContext.tableName = tableName;
      activeDetailContext.id = Number(id);
    }

    const displayName = isAssoc ? (subject.DENOMINAZIONE || "Associazione") : (subject.COGNOME || "Persona Fisica");
    document.getElementById("regDetailBadge").textContent = isAssoc ? "ASSOCIAZIONE / ENTE" : "PERSONA FISICA";
    document.getElementById("regDetailTitle").textContent = displayName;
    document.getElementById("regDetailMeta").textContent = isAssoc
      ? `ID #${subject.ID} · P.IVA ${subject.PIVA || "—"}`
      : `ID #${subject.IDANAG} · C.F. ${subject.CFPERSONA || "—"}`;

    // Sezione Associazione collegata
    let assocSectionHtml = "";
    if (isAssoc) {
      assocSectionHtml = `
        <div class="fieldset-box mt-12">
          <div class="fieldset-title">Legale Rappresentante / Referente Associato</div>
          <div class="detail-kv-grid">
            <div class="kv-item"><span>Referente</span><strong>${esc(subject.COGNOME || "—")}</strong></div>
            <div class="kv-item"><span>Qualità / Ruolo</span><strong>${esc(subject.QUALITA || "—")}</strong></div>
            <div class="kv-item"><span>Codice Fiscale Referente</span><strong class="mono">${esc(subject.CFPERSONA || "—")}</strong></div>
          </div>
        </div>
      `;
    } else {
      const linkedAssocs = findRelatedAssociations(subject);
      assocSectionHtml = `
        <div class="fieldset-box mt-12">
          <div class="fieldset-title">Associazione Collegata</div>
          ${linkedAssocs.length > 0
            ? linkedAssocs.map(a => `
              <div class="assoc-link-card">
                <div>
                  <strong>${esc(a.DENOMINAZIONE)}</strong>
                  <div class="text-xs text-muted">P.IVA: <span class="mono">${esc(a.PIVA || "—")}</span> · Sede: ${esc(a.CITTAASSOCIAZIONE || "—")} · Ruolo: ${esc(a.QUALITA || "Referente")}</div>
                </div>
                <button type="button" class="btn btn-sm btn-secondary" onclick="window.SpaziApp.openRegistryDetail('Associazioni', ${a.ID})">Apri Associazione</button>
              </div>
            `).join("")
            : `<p class="text-sm text-muted" style="margin:0;">Nessuna associazione collegata a questo nominativo/codice fiscale nell'anagrafica associazioni.</p>`}
        </div>
      `;
    }

    // Autorizzazioni rilasciate suddivise/ricercabili per anno
    const allAuths = findSubjectAuthorizations(tableName, subject);
    const years = Array.from(new Set(allAuths.map(a => String(a.ANNOAUTORIZZAZIONE || "")).filter(Boolean))).sort((a, b) => Number(b) - Number(a));
    const selYear = activeDetailContext.yearFilter;
    const qTerm = activeDetailContext.searchFilter.trim().toLowerCase();

    const filteredAuths = allAuths.filter(a => {
      if (selYear !== "ALL" && String(a.ANNOAUTORIZZAZIONE) !== selYear) return false;
      if (!qTerm) return true;
      return [a.NUMAUTORIZZAZIONE, a.ANNOAUTORIZZAZIONE, a.RICHIESTA, FACILITIES[a._table]?.shortName, a.PROTDOMANDA]
        .some(v => String(v || "").toLowerCase().includes(qTerm));
    });

    // Raggruppamento per anno se "Tutti gli anni" è selezionato
    const groupedByYear = {};
    filteredAuths.forEach(a => {
      const y = String(a.ANNOAUTORIZZAZIONE || "N.D.");
      if (!groupedByYear[y]) groupedByYear[y] = [];
      groupedByYear[y].push(a);
    });
    const orderedYears = Object.keys(groupedByYear).sort((a, b) => Number(b) - Number(a));

    const authTableRowsHtml = orderedYears.length > 0
      ? orderedYears.map(y => `
          <tr style="background: var(--bg-subtle);">
            <td colspan="7"><strong>Anno ${esc(y)}</strong> <span class="text-xs text-muted">(${groupedByYear[y].length} autorizzazioni)</span></td>
          </tr>
          ${groupedByYear[y].map(a => {
            const fac = FACILITIES[a._table];
            const st = a.ANNULLATO
              ? `<span class="badge badge-cancelled">Annullata</span>`
              : `<span class="badge badge-issued">Rilasciata</span>`;
            return `
              <tr class="${a.ANNULLATO ? "row-cancelled" : ""}">
                <td class="mono"><strong>${a.NUMAUTORIZZAZIONE}${fac.codeSuffix} / ${a.ANNOAUTORIZZAZIONE}</strong></td>
                <td><strong>${esc(fac.shortName)}</strong></td>
                <td>${esc(a.RICHIESTA || "—")}</td>
                <td>${fmtDateIt(a.DAL)} ${a.AL && a.AL !== a.DAL ? "→ " + fmtDateIt(a.AL) : ""}</td>
                <td class="mono">${a.GRATUITO ? "Gratuito" : fmtEur(a.DAPAGARE)}</td>
                <td>${st}</td>
                <td>
                  <div style="display:flex; gap:4px; flex-wrap:wrap;">
                    <button type="button" class="btn btn-sm btn-ghost" onclick="window.SpaziApp.editPracticeFromDetail('${a._table}', ${a.ID})">Modifica</button>
                    <button type="button" class="btn btn-sm btn-secondary" onclick="window.SpaziApp.printAuthorization('${a._table}', ${a.ID})">Stampa</button>
                    <button type="button" class="btn btn-sm btn-danger" onclick="window.SpaziApp.deletePracticeFromDetail('${a._table}', ${a.ID})">Elimina</button>
                  </div>
                </td>
              </tr>
            `;
          }).join("")}
        `).join("")
      : `<tr><td colspan="7" class="text-muted">Nessuna autorizzazione rilasciata trovata con i filtri selezionati.</td></tr>`;

    const infoCardsHtml = isAssoc
      ? `
        <div class="detail-kv-grid">
          <div class="kv-item"><span>Denominazione</span><strong>${esc(subject.DENOMINAZIONE || "—")}</strong></div>
          <div class="kv-item"><span>Partita IVA</span><strong class="mono">${esc(subject.PIVA || "—")}</strong></div>
          <div class="kv-item"><span>Codice Fiscale Ente</span><strong class="mono">${esc(subject.CF || "—")}</strong></div>
          <div class="kv-item"><span>Indirizzo Sede</span><strong>${esc(subject.INDIRIZZOASSOCIAZIONE || "—")}</strong></div>
          <div class="kv-item"><span>Comune Sede</span><strong>${esc(subject.CITTAASSOCIAZIONE || "—")}</strong></div>
          <div class="kv-item"><span>Telefono / Email</span><strong>${esc(subject.TELEFONO || "—")} · ${esc(subject.MAIL || "—")}</strong></div>
        </div>
      `
      : `
        <div class="detail-kv-grid">
          <div class="kv-item"><span>Nome e Cognome</span><strong>${esc(subject.COGNOME || "—")}</strong></div>
          <div class="kv-item"><span>Codice Fiscale</span><strong class="mono">${esc(subject.CFPERSONA || "—")}</strong></div>
          <div class="kv-item"><span>Comune di Residenza</span><strong>${esc(subject.CITTAPERSONA || "—")}</strong></div>
          <div class="kv-item"><span>Indirizzo</span><strong>${esc(subject.INDIRIZZOPERSONA || "—")}</strong></div>
          <div class="kv-item"><span>Nascita</span><strong>${esc(subject.NATO || "—")} ${subject.DATANASCITA ? "(" + fmtDateIt(subject.DATANASCITA) + ")" : ""}</strong></div>
          <div class="kv-item"><span>Telefono / Email</span><strong>${esc(subject.CELLULARE || "—")} · ${esc(subject.MAILPRIVATO || "—")}</strong></div>
        </div>
      `;

    document.getElementById("regDetailBody").innerHTML = `
      <div class="fieldset-box">
        <div class="fieldset-title">Dati Anagrafici</div>
        ${infoCardsHtml}
      </div>

      ${assocSectionHtml}

      <div class="fieldset-box mt-12">
        <div class="fieldset-header-flex">
          <span class="fieldset-title">Autorizzazioni Già Rilasciate (${allAuths.length} totali)</span>
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <input type="text" id="detailAuthSearch" placeholder="Filtra evento, sala o numero..." value="${esc(activeDetailContext.searchFilter)}" style="padding:6px 10px; border:1px solid var(--border); border-radius:7px; font-size:12.5px;" />
            <select id="detailAuthYear" style="padding:6px 10px; border:1px solid var(--border); border-radius:7px; font-size:12.5px;">
              <option value="ALL" ${selYear === "ALL" ? "selected" : ""}>Tutti gli anni (suddivisi)</option>
              ${years.map(y => `<option value="${y}" ${selYear === y ? "selected" : ""}>Anno ${y}</option>`).join("")}
            </select>
          </div>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Atto N.</th>
                <th>Struttura</th>
                <th>Evento</th>
                <th>Periodo</th>
                <th>Importo</th>
                <th>Stato</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>${authTableRowsHtml}</tbody>
          </table>
        </div>
      </div>
    `;

    document.getElementById("detailAuthYear").addEventListener("change", e => {
      activeDetailContext.yearFilter = e.target.value;
      openRegistryDetailModal(tableName, id, true);
    });
    document.getElementById("detailAuthSearch").addEventListener("input", e => {
      activeDetailContext.searchFilter = e.target.value;
      openRegistryDetailModal(tableName, id, true);
    });

    document.getElementById("registryDetailModal").classList.remove("hidden");
  }

  function startNewAuthorizationFromSubject(tableName, id) {
    const isAssoc = tableName === "Associazioni";
    const key = isAssoc ? "ID" : "IDANAG";
    const subject = (state.db[tableName] || []).find(x => Number(x[key]) === Number(id));
    if (!subject) return;

    const today = new Date().toISOString().slice(0, 10);
    const city = isAssoc ? (subject.CITTAASSOCIAZIONE || "") : (subject.CITTAPERSONA || "");
    const isLocal = String(city).trim().toUpperCase() === "SAN MARTINO DI VENEZZE";

    const row = {
      ID: 0,
      _version: 1,
      PRIVATO: !isAssoc,
      RICHIEDENTE: isAssoc ? (subject.COGNOME || "") : (subject.COGNOME || ""),
      RESIDENZA: isAssoc ? "" : (subject.CITTAPERSONA || ""),
      CFRICHIEDENTE: isAssoc ? (subject.CFPERSONA || "") : (subject.CFPERSONA || ""),
      INDIRIZZOPERSONA: isAssoc ? "" : (subject.INDIRIZZOPERSONA || ""),
      MAILPRIVATO: isAssoc ? "" : (subject.MAILPRIVATO || ""),
      CELLULARE: isAssoc ? "" : (subject.CELLULARE || ""),
      ASSOCIAZIONE: isAssoc ? (subject.DENOMINAZIONE || "") : "",
      INDIRIZZOASSOCIAZIONE: isAssoc ? (subject.INDIRIZZOASSOCIAZIONE || "") : "",
      SEDE: isAssoc ? (subject.CITTAASSOCIAZIONE || "") : "",
      CF: isAssoc ? (subject.CF || "") : "",
      PIVA: isAssoc ? (subject.PIVA || "") : "",
      QUALITA: isAssoc ? (subject.QUALITA || "Presidente") : "",
      MAIL_ASSOC: isAssoc ? (subject.MAIL || "") : "",
      TELEFONO_ASSOC: isAssoc ? (subject.TELEFONO || "") : "",
      LOCALE: isLocal,
      DATADOMANDA: today,
      PROTDOMANDA: "",
      NUMAUTORIZZAZIONE: 0,
      ANNOAUTORIZZAZIONE: new Date().getFullYear(),
      DATAAUTORIZZAZIONE: today,
      DAL: today,
      AL: today,
      DAORA: "09:00",
      AORA: "12:00",
      GIORNI: 1,
      PLURIUTILIZZO: 1,
      COMPLETO: false,
      SALA: true,
      CUCINA: false,
      PULIZIASALA: false,
      PULIZIACUCINA: false,
      AUDIO: false,
      CAUZIONE: false,
      RISCALDAMENTO: false,
      GIORNICUCINA: 0,
      RICHIESTA: "",
      REFERENTE: isAssoc ? (subject.COGNOME || "") : "",
      NOTE: "",
      COSTOSALA: 0,
      COSTOPULIZIA: 0,
      COSTOCUCINA: 0,
      COSTOPULIZIACUCINA: 0,
      COSTOAUDIO: 0,
      COSTOCAUZIONE: 0,
      COSTOCALCOLATO: 0,
      TARIFFATOT: 0,
      IMPONIBILE: 0,
      IVA: 0,
      DAPAGARE: 0,
      GRATUITO: false,
      MOTIVOGRATIS: "",
      RETTIFICAGIUNTA: false,
      IMPORTODELIBERATO: 0,
      DELIBERARETTIFICA: "",
      MOTIVORETTIFICA: "",
      PAGATO: false,
      DATAPAGATO: "",
      IMPORTOPAGATO: 0,
      ESITO: true,
      FIRMA: "Responsabile del Servizio - Dott. Guido Poli",
      ANNULLATO: false,
      DATAANNULLATO: "",
      MOTIVIANNULLATO: "",
      _categoriaTariffa: "",
      _durataBreve: true,
        _attachments: []
    };

    document.getElementById("registryDetailModal").classList.add("hidden");
    currentEditingRow = { table: "Prenotazioni", data: row };
    populatePracticeForm("Prenotazioni", row);
    document.querySelectorAll("#practiceTabs .tab-btn").forEach((b, i) => b.classList.toggle("active", i === 0));
    document.querySelectorAll("#practiceForm .tab-pane").forEach((p, i) => p.classList.toggle("active", i === 0));
    document.getElementById("practiceModal").classList.remove("hidden");
  }

  // --- VISTA 4: TARIFFARI ANNUALI (DELIBERE G.C.) ---
  function renderTariffsView(container) {
    const plans = (state.db.Tariffari || []).slice().sort((a, b) => (Number(b.Anno) - Number(a.Anno)) || a.Struttura.localeCompare(b.Struttura));
    container.innerHTML = `
      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">Tariffari Deliberati dalla Giunta Comunale</h3>
            <p class="text-sm text-muted">Puoi modificare le tariffe vigenti o duplicare un tariffario per il nuovo anno (es. 2027) indicando la nuova Delibera G.C.</p>
          </div>
          <button class="btn btn-primary" id="btnNewTariffPlan">+ Nuovo Tariffario Annuale</button>
        </div>

        <div class="table-wrap">
          <table class="data-table">
            <thead>
              <tr>
                <th>Struttura</th>
                <th>Anno</th>
                <th>Validità</th>
                <th>Delibera G.C.</th>
                <th>Voci</th>
                <th>Azioni</th>
              </tr>
            </thead>
            <tbody>
              ${plans.map(p => `
                <tr>
                  <td><strong>${esc(p.Struttura)}</strong></td>
                  <td class="mono"><strong>${p.Anno}</strong></td>
                  <td>${fmtDateIt(p.ValidaDal)} → ${fmtDateIt(p.ValidaAl)}</td>
                  <td>${esc(p.Delibera || "—")}</td>
                  <td>${(p.Righe || []).length} voci</td>
                  <td>
                    <div style="display:flex; gap:6px;">
                      <button class="btn btn-sm btn-ghost" onclick="window.SpaziApp.editTariff(${p.ID})">Modifica Voci</button>
                      <button class="btn btn-sm btn-secondary" onclick="window.SpaziApp.cloneTariffNextYear(${p.ID})">Duplica Anno +1</button>
                    </div>
                  </td>
                </tr>
              `).join("")}
            </tbody>
          </table>
        </div>
      </div>
    `;
    bindClick("btnNewTariffPlan", () => openTariffModal(null));
  }


  // --- VISTA STAMPE & REPORT UFFICIALI ---
  function renderPrintsSectionView(container) {
    const assocs = (state.db.Associazioni || []).slice().sort((a, b) => String(a.DENOMINAZIONE || "").localeCompare(String(b.DENOMINAZIONE || ""), "it"));
    const persons = (state.db.Anagrafica || []).slice().sort((a, b) => String(a.COGNOME || "").localeCompare(String(b.COGNOME || ""), "it"));

    const allAuths = ["Prenotazioni", "Prenotazioni_CASA", "Prenotazioni_SALA"].flatMap(t =>
      (state.db[t] || []).filter(r => !r._deleted && Number(r.NUMAUTORIZZAZIONE) > 0)
    );
    const years = Array.from(new Set(allAuths.map(r => String(r.ANNOAUTORIZZAZIONE || "")).filter(Boolean))).sort((a, b) => Number(b) - Number(a));

    container.innerHTML = `
      <div class="stats-split">
        <div class="panel-card">
          <h3 class="panel-title">1. Panoramica Singolo Utilizzatore (Associazione / Privato)</h3>
          <p class="text-sm text-muted">
            Genera una scheda riepilogativa stampabile con tutte le autorizzazioni rilasciate, gli importi richiesti, i versamenti effettuati, eventuali ritardi e lo storico dei solleciti.
          </p>
          <div class="grid-2">
            <div class="field span-2">
              <label for="rep_subject_select">Seleziona Associazione o Persona Fisica</label>
              <select id="rep_subject_select">
                <optgroup label="Associazioni ed Enti (${assocs.length})">
                  ${assocs.map(a => `<option value="Associazioni:${a.ID}">${esc(a.DENOMINAZIONE)} (P.IVA ${esc(a.PIVA || "—")})</option>`).join("")}
                </optgroup>
                <optgroup label="Persone Fisiche (${persons.length})">
                  ${persons.map(p => `<option value="Anagrafica:${p.IDANAG}">${esc(p.COGNOME)} (C.F. ${esc(p.CFPERSONA || "—")})</option>`).join("")}
                </optgroup>
              </select>
            </div>
            <div class="field">
              <label for="rep_subject_year">Anno di riferimento</label>
              <select id="rep_subject_year">
                <option value="ALL">Tutti gli anni</option>
                ${years.map(y => `<option value="${y}">Anno ${y}</option>`).join("")}
              </select>
            </div>
            <div style="display:flex; align-items:flex-end;">
              <button type="button" class="btn btn-primary" id="btnPrintUserOverview" style="width:100%;">🖨 Stampa Panoramica Utilizzatore</button>
            </div>
          </div>
        </div>

        <div class="panel-card">
          <h3 class="panel-title">2. Riepilogo Solleciti &amp; Morosità</h3>
          <p class="text-sm text-muted">
            Stampa l'elenco delle autorizzazioni non ancora saldate (con evidenza di quelle scadute) e tutti i solleciti inviati (data, protocollo, modalità).
          </p>
          <div class="grid-2">
            <div class="field">
              <label for="rep_sol_year">Anno</label>
              <select id="rep_sol_year">
                <option value="ALL">Tutti gli anni</option>
                ${years.map(y => `<option value="${y}">Anno ${y}</option>`).join("")}
              </select>
            </div>
            <div class="field">
              <label for="rep_sol_fac">Struttura</label>
              <select id="rep_sol_fac">
                <option value="ALL">Tutte le strutture</option>
                <option value="Prenotazioni">Forum San Martino</option>
                <option value="Prenotazioni_CASA">Centro C.A.S.A. Beverare</option>
                <option value="Prenotazioni_SALA">Sala Civica Capoluogo</option>
              </select>
            </div>
          </div>
          <div style="margin-top:14px;">
            <button type="button" class="btn btn-primary" id="btnPrintRemindersSummary">🖨 Stampa Riepilogo Solleciti e Morosità</button>
          </div>
        </div>
      </div>

      <div class="panel-card">
        <div class="panel-header">
          <div>
            <h3 class="panel-title">3. Registro Cronologico Autorizzazioni Rilasciate</h3>
            <p class="text-sm text-muted">Stampa il registro ufficiale delle autorizzazioni per anno e struttura.</p>
          </div>
          <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
            <select id="rep_reg_year" style="padding:8px 10px; border:1px solid var(--border); border-radius:8px; font-size:13px;">
              <option value="ALL">Tutti gli anni</option>
              ${years.map(y => `<option value="${y}">Anno ${y}</option>`).join("")}
            </select>
            <select id="rep_reg_fac" style="padding:8px 10px; border:1px solid var(--border); border-radius:8px; font-size:13px;">
              <option value="ALL">Tutte le strutture</option>
              <option value="Prenotazioni">Forum San Martino</option>
              <option value="Prenotazioni_CASA">Centro C.A.S.A. Beverare</option>
              <option value="Prenotazioni_SALA">Sala Civica Capoluogo</option>
            </select>
            <button type="button" class="btn btn-secondary" id="btnPrintAuthRegister">🖨 Stampa Registro Autorizzazioni</button>
          </div>
        </div>
      </div>
    `;

    bindClick("btnPrintUserOverview", () => {
      const val = document.getElementById("rep_subject_select").value;
      if (!val) return alert("Seleziona un utilizzatore.");
      const [tbl, idStr] = val.split(":");
      const yr = document.getElementById("rep_subject_year").value;
      printUserOverviewReport(tbl, Number(idStr), yr);
    });

    bindClick("btnPrintRemindersSummary", () => {
      const yr = document.getElementById("rep_sol_year").value;
      const fac = document.getElementById("rep_sol_fac").value;
      printRemindersSummaryReport(yr, fac);
    });

    bindClick("btnPrintAuthRegister", () => {
      const yr = document.getElementById("rep_reg_year").value;
      const fac = document.getElementById("rep_reg_fac").value;
      printAuthRegisterReport(yr, fac);
    });
  }

  function printUserOverviewReport(tableName, id, yearFilter = "ALL") {
    const isAssoc = tableName === "Associazioni";
    const key = isAssoc ? "ID" : "IDANAG";
    const subject = (state.db[tableName] || []).find(x => Number(x[key]) === Number(id));
    if (!subject) return alert("Soggetto non trovato.");

    let auths = findSubjectAuthorizations(tableName, subject);
    if (yearFilter !== "ALL") {
      auths = auths.filter(a => String(a.ANNOAUTORIZZAZIONE) === String(yearFilter));
    }

    const todayIso = new Date().toISOString().slice(0, 10);
    const activeAuths = auths.filter(a => !a.ANNULLATO);
    const totRichiesto = activeAuths.reduce((s, a) => s + (Number(a.DAPAGARE) || 0), 0);
    const totPagato = activeAuths.filter(a => a.PAGATO).reduce((s, a) => s + (Number(a.IMPORTOPAGATO) || Number(a.DAPAGARE) || 0), 0);
    const totDaPagare = Math.max(0, totRichiesto - totPagato);
    const scaduteCount = activeAuths.filter(a => !a.PAGATO && !a.GRATUITO && (Number(a.DAPAGARE) || 0) > 0 && toIsoDateInput(a.AL || a.DAL) < todayIso).length;
    const allSolleciti = activeAuths.flatMap(a => (Array.isArray(a._solleciti) ? a._solleciti : []).map(s => ({
      ...s,
      atto: `${a.NUMAUTORIZZAZIONE}${FACILITIES[a._table].codeSuffix}/${a.ANNOAUTORIZZAZIONE}`
    })));

    const titleName = isAssoc ? subject.DENOMINAZIONE : subject.COGNOME;
    const subInfo = isAssoc
      ? `P.IVA: ${subject.PIVA || "—"} · C.F.: ${subject.CF || "—"} · Sede: ${subject.CITTAASSOCIAZIONE || "—"}`
      : `C.F.: ${subject.CFPERSONA || "—"} · Residenza: ${subject.CITTAPERSONA || "—"}`;

    const html = `
      <div class="a4-page a4-page-last">
        <img src="${window.SPAZI_SEED.headerImage}" alt="Comune di San Martino di Venezze" class="a4-header-img" />
        <div class="a4-title">PANORAMICA UTILIZZATORE SALE COMUNALI</div>
        <div class="a4-num-line">${esc(titleName)} ${yearFilter !== "ALL" ? "· ANNO " + esc(yearFilter) : "· STORICO COMPLETO"}</div>

        <div class="a4-boxed-section">
          <div class="a4-section-title">DATI ANAGRAFICI</div>
          <div style="font-size:9.5pt;">${esc(subInfo)} · Contatti: ${esc(isAssoc ? (subject.MAIL || subject.TELEFONO || "—") : (subject.MAILPRIVATO || subject.CELLULARE || "—"))}</div>
        </div>

        <div class="a4-tariff-bar">
          <div class="a4-tariff-cell"><span>AUTORIZZAZIONI ATTIVE</span><strong>${activeAuths.length}</strong></div>
          <div class="a4-tariff-cell"><span>TOTALE RICHIESTO</span><strong>${fmtEur(totRichiesto)}</strong></div>
          <div class="a4-tariff-cell"><span>TOTALE PAGATO</span><strong>${fmtEur(totPagato)}</strong></div>
          <div class="a4-tariff-cell"><span>RESIDUO / RITARDI</span><strong>${fmtEur(totDaPagare)} (${scaduteCount} scad.)</strong></div>
        </div>

        <div class="a4-section-title">ELENCO AUTORIZZAZIONI E SITUAZIONE VERSAMENTI</div>
        <table class="a4-cost-table">
          <thead>
            <tr>
              <th>Atto</th>
              <th>Struttura</th>
              <th>Periodo</th>
              <th>Evento</th>
              <th>Richiesto</th>
              <th>Stato Pagamento</th>
            </tr>
          </thead>
          <tbody>
            ${auths.map(a => {
              const fac = FACILITIES[a._table];
              const isOverdue = !a.ANNULLATO && !a.PAGATO && !a.GRATUITO && (Number(a.DAPAGARE) || 0) > 0 && toIsoDateInput(a.AL || a.DAL) < todayIso;
              const stLabel = a.ANNULLATO
                ? "ANNULLATA"
                : a.GRATUITO
                  ? "Gratuito"
                  : a.PAGATO
                    ? `Pagato il ${fmtDateIt(a.DATAPAGATO)} (${fmtEur(a.IMPORTOPAGATO || a.DAPAGARE)})`
                    : isOverdue
                      ? "SCADUTO / IN RITARDO"
                      : "Da pagare";
              return `
                <tr>
                  <td><strong>${a.NUMAUTORIZZAZIONE}${fac.codeSuffix}/${a.ANNOAUTORIZZAZIONE}</strong></td>
                  <td>${esc(fac.shortName)}</td>
                  <td>${fmtDateIt(a.DAL)}${a.AL && a.AL !== a.DAL ? " → " + fmtDateIt(a.AL) : ""}</td>
                  <td>${esc(a.RICHIESTA || "—")}</td>
                  <td style="text-align:right;">${a.GRATUITO ? "€ 0,00" : fmtEur(a.DAPAGARE)}</td>
                  <td><strong>${stLabel}</strong></td>
                </tr>
              `;
            }).join("") || `<tr><td colspan="6">Nessuna autorizzazione registrata per questo soggetto.</td></tr>`}
          </tbody>
        </table>

        <div class="a4-section-title" style="margin-top:10px;">STORICO SOLLECITI DI PAGAMENTO (${allSolleciti.length})</div>
        <table class="a4-cost-table">
          <thead>
            <tr>
              <th>Atto</th>
              <th>Data Sollecito</th>
              <th>N. Protocollo</th>
              <th>Modalità</th>
            </tr>
          </thead>
          <tbody>
            ${allSolleciti.map(s => `
              <tr>
                <td><strong>${esc(s.atto)}</strong></td>
                <td>${fmtDateIt(s.data)}</td>
                <td>${esc(s.prot || "—")}</td>
                <td>${esc(s.modalita || "—")}</td>
              </tr>
            `).join("") || `<tr><td colspan="4">Nessun sollecito di pagamento registrato.</td></tr>`}
          </tbody>
        </table>

        <div class="a4-sign-row" style="margin-top:20px;">
          <div>Data stampa: ${new Date().toLocaleDateString("it-IT")}</div>
          <div><strong>Ufficio Segreteria · Comune di San Martino di Venezze</strong></div>
        </div>
      </div>
    `;

    document.getElementById("printModalTitle").textContent = "PANORAMICA UTILIZZATORE";
    document.getElementById("printSheetContent").innerHTML = html;
    document.getElementById("printModal").classList.remove("hidden");
  }

  function printRemindersSummaryReport(yearFilter = "ALL", facFilter = "ALL") {
    const tables = facFilter === "ALL" ? ["Prenotazioni", "Prenotazioni_CASA", "Prenotazioni_SALA"] : [facFilter];
    const todayIso = new Date().toISOString().slice(0, 10);

    const rows = tables.flatMap(tbl =>
      (state.db[tbl] || [])
        .filter(r => !r._deleted && !r.ANNULLATO && Number(r.NUMAUTORIZZAZIONE) > 0 && !r.GRATUITO && (!r.PAGATO || (Array.isArray(r._solleciti) && r._solleciti.length > 0)))
        .filter(r => yearFilter === "ALL" || String(r.ANNOAUTORIZZAZIONE) === String(yearFilter))
        .map(r => ({ ...r, _table: tbl }))
    ).sort((a, b) => (Number(b.ANNOAUTORIZZAZIONE) - Number(a.ANNOAUTORIZZAZIONE)) || (Number(b.NUMAUTORIZZAZIONE) - Number(a.NUMAUTORIZZAZIONE)));

    const html = `
      <div class="a4-page a4-page-last">
        <img src="${window.SPAZI_SEED.headerImage}" alt="Comune di San Martino di Venezze" class="a4-header-img" />
        <div class="a4-title">RIEPILOGO PAGAMENTI IN SOSPESO E SOLLECITI</div>
        <div class="a4-num-line">${facFilter === "ALL" ? "TUTTE LE STRUTTURE" : FACILITIES[facFilter].name.toUpperCase()} ${yearFilter !== "ALL" ? "· ANNO " + esc(yearFilter) : ""}</div>

        <table class="a4-cost-table">
          <thead>
            <tr>
              <th>Atto</th>
              <th>Struttura</th>
              <th>Soggetto</th>
              <th>Evento / Data</th>
              <th>Importo</th>
              <th>Stato</th>
              <th>Solleciti Inviati</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => {
              const fac = FACILITIES[r._table];
              const isOverdue = !r.PAGATO && toIsoDateInput(r.AL || r.DAL) < todayIso;
              const sols = Array.isArray(r._solleciti) ? r._solleciti : [];
              const solTxt = sols.map(s => `${s.modalita} del ${fmtDateIt(s.data)}${s.prot ? " (Prot. " + s.prot + ")" : ""}`).join("; ") || "—";
              return `
                <tr>
                  <td><strong>${r.NUMAUTORIZZAZIONE}${fac.codeSuffix}/${r.ANNOAUTORIZZAZIONE}</strong></td>
                  <td>${esc(fac.shortName)}</td>
                  <td>${esc(r.ASSOCIAZIONE || r.RICHIEDENTE || "—")}</td>
                  <td>${fmtDateIt(r.DAL)}</td>
                  <td style="text-align:right;"><strong>${fmtEur(r.DAPAGARE)}</strong></td>
                  <td><strong>${r.PAGATO ? "Pagato" : isOverdue ? "SCADUTO" : "Da pagare"}</strong></td>
                  <td>${esc(solTxt)}</td>
                </tr>
              `;
            }).join("") || `<tr><td colspan="7">Nessuna posizione aperta o sollecitata trovata.</td></tr>`}
          </tbody>
        </table>

        <div class="a4-sign-row" style="margin-top:20px;">
          <div>Data stampa: ${new Date().toLocaleDateString("it-IT")}</div>
          <div><strong>Ufficio Segreteria · Comune di San Martino di Venezze</strong></div>
        </div>
      </div>
    `;

    document.getElementById("printModalTitle").textContent = "RIEPILOGO SOLLECITI";
    document.getElementById("printSheetContent").innerHTML = html;
    document.getElementById("printModal").classList.remove("hidden");
  }

  function printAuthRegisterReport(yearFilter = "ALL", facFilter = "ALL") {
    const tables = facFilter === "ALL" ? ["Prenotazioni", "Prenotazioni_CASA", "Prenotazioni_SALA"] : [facFilter];
    const rows = tables.flatMap(tbl =>
      (state.db[tbl] || [])
        .filter(r => !r._deleted && Number(r.NUMAUTORIZZAZIONE) > 0)
        .filter(r => yearFilter === "ALL" || String(r.ANNOAUTORIZZAZIONE) === String(yearFilter))
        .map(r => ({ ...r, _table: tbl }))
    ).sort((a, b) => (Number(a.ANNOAUTORIZZAZIONE) - Number(b.ANNOAUTORIZZAZIONE)) || (Number(a.NUMAUTORIZZAZIONE) - Number(b.NUMAUTORIZZAZIONE)));

    const html = `
      <div class="a4-page a4-page-last">
        <img src="${window.SPAZI_SEED.headerImage}" alt="Comune di San Martino di Venezze" class="a4-header-img" />
        <div class="a4-title">REGISTRO AUTORIZZAZIONI UTILIZZO SALE COMUNALI</div>
        <div class="a4-num-line">${facFilter === "ALL" ? "TUTTE LE STRUTTURE" : FACILITIES[facFilter].name.toUpperCase()} ${yearFilter !== "ALL" ? "· ANNO " + esc(yearFilter) : ""}</div>

        <table class="a4-cost-table">
          <thead>
            <tr>
              <th>Atto N.</th>
              <th>Data Atto</th>
              <th>Struttura</th>
              <th>Richiedente / Associazione</th>
              <th>Periodo</th>
              <th>Importo</th>
              <th>Stato</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map(r => {
              const fac = FACILITIES[r._table];
              return `
                <tr>
                  <td><strong>${r.NUMAUTORIZZAZIONE}${fac.codeSuffix}/${r.ANNOAUTORIZZAZIONE}</strong></td>
                  <td>${fmtDateIt(r.DATAAUTORIZZAZIONE)}</td>
                  <td>${esc(fac.shortName)}</td>
                  <td>${esc(r.ASSOCIAZIONE || r.RICHIEDENTE || "—")}</td>
                  <td>${fmtDateIt(r.DAL)}</td>
                  <td style="text-align:right;">${r.GRATUITO ? "Gratuito" : fmtEur(r.DAPAGARE)}</td>
                  <td>${r.ANNULLATO ? "ANNULLATA" : r.PAGATO ? "Pagato" : r.GRATUITO ? "Esente" : "Da pagare"}</td>
                </tr>
              `;
            }).join("") || `<tr><td colspan="7">Nessuna autorizzazione trovata.</td></tr>`}
          </tbody>
        </table>

        <div class="a4-sign-row" style="margin-top:20px;">
          <div>Data stampa: ${new Date().toLocaleDateString("it-IT")}</div>
          <div><strong>Ufficio Segreteria · Comune di San Martino di Venezze</strong></div>
        </div>
      </div>
    `;

    document.getElementById("printModalTitle").textContent = "REGISTRO AUTORIZZAZIONI";
    document.getElementById("printSheetContent").innerHTML = html;
    document.getElementById("printModal").classList.remove("hidden");
  }

  // --- CONTROLLO DUPLICATI ARCHIVIO ---
  function findArchiveDuplicates() {
    const issues = [];

    // 1. Persone Fisiche duplicate (stesso CF o stesso Nome e Cognome)
    const seenPersonCF = new Map();
    const seenPersonName = new Map();
    (state.db.Anagrafica || []).forEach(p => {
      const cf = String(p.CFPERSONA || "").trim().toUpperCase();
      const nm = String(p.COGNOME || "").trim().toLowerCase();
      if (cf) {
        if (seenPersonCF.has(cf)) issues.push(`Persona fisica duplicata per C.F. ${cf}: "${p.COGNOME}"`);
        else seenPersonCF.set(cf, p);
      }
      if (nm) {
        if (seenPersonName.has(nm)) issues.push(`Persona fisica duplicata per nominativo: "${p.COGNOME}"`);
        else seenPersonName.set(nm, p);
      }
    });

    // 2. Associazioni duplicate (stessa P.IVA o Denominazione)
    const seenAssocPiva = new Map();
    const seenAssocName = new Map();
    (state.db.Associazioni || []).forEach(a => {
      const piva = String(a.PIVA || "").trim().toUpperCase();
      const nm = String(a.DENOMINAZIONE || "").trim().toLowerCase();
      if (piva) {
        if (seenAssocPiva.has(piva)) issues.push(`Associazione duplicata per P.IVA ${piva}: "${a.DENOMINAZIONE}"`);
        else seenAssocPiva.set(piva, a);
      }
      if (nm) {
        if (seenAssocName.has(nm)) issues.push(`Associazione duplicata per denominazione: "${a.DENOMINAZIONE}"`);
        else seenAssocName.set(nm, a);
      }
    });

    // 3. Numeri autorizzazione duplicati nella stessa struttura/anno
    ["Prenotazioni", "Prenotazioni_CASA", "Prenotazioni_SALA"].forEach(tbl => {
      const fac = FACILITIES[tbl];
      const seenAuth = new Set();
      (state.db[tbl] || []).forEach(r => {
        if (r._deleted) return;
        const num = Number(r.NUMAUTORIZZAZIONE) || 0;
        if (num > 0) {
          const key = fac.annualReset ? `${r.ANNOAUTORIZZAZIONE}-${num}` : `${num}`;
          if (seenAuth.has(key)) {
            issues.push(`Numero autorizzazione duplicato in ${fac.shortName}: n. ${num}${fac.codeSuffix}/${r.ANNOAUTORIZZAZIONE}`);
          } else {
            seenAuth.add(key);
          }
        }
      });
    });

    return issues;
  }


  // --- CONFRONTO E AGGIORNAMENTO JSON DA EXPORT EXCEL DEL VECCHIO DATABASE ---
  let pendingExcelSync = null;

  function parseDelimitedCsv(text) {
    const lines = text.split(/\r?\n/).filter(l => l.trim().length > 0);
    if (!lines.length) return [];
    const sep = (lines[0].match(/;/g) || []).length >= (lines[0].match(/,/g) || []).length ? ";" : ",";
    const splitLine = line => {
      const res = [];
      let cur = "", inQ = false;
      for (let i = 0; i < line.length; i++) {
        const ch = line[i];
        if (ch === '"') {
          if (inQ && line[i + 1] === '"') { cur += '"'; i++; }
          else inQ = !inQ;
        } else if (ch === sep && !inQ) {
          res.push(cur.trim());
          cur = "";
        } else {
          cur += ch;
        }
      }
      res.push(cur.trim());
      return res;
    };
    const headers = splitLine(lines[0]).map(h => h.replace(/^\uFEFF/, "").trim());
    return lines.slice(1).map(l => {
      const cells = splitLine(l);
      const obj = {};
      headers.forEach((h, idx) => { obj[h] = cells[idx] ?? ""; });
      return obj;
    });
  }

  function normalizeLegacyExcelRow(raw, targetTable) {
    const keysUpper = {};
    Object.keys(raw || {}).forEach(k => { keysUpper[String(k).trim().toUpperCase()] = raw[k]; });
    const getVal = (...names) => {
      for (const n of names) {
        if (keysUpper[n] !== undefined && keysUpper[n] !== null && String(keysUpper[n]).trim() !== "") {
          return keysUpper[n];
        }
      }
      return "";
    };
    const toNum = v => {
      const s = String(v ?? "").replace(",", ".").replace(/[^\d.-]/g, "");
      const n = Number(s);
      return Number.isFinite(n) ? n : 0;
    };
    const toBool = v => {
      if (typeof v === "boolean") return v;
      const s = String(v ?? "").trim().toLowerCase();
      return s === "true" || s === "1" || s === "vero" || s === "si" || s === "sì" || s === "-1";
    };

    const idNum = Math.round(toNum(getVal("ID", "IDPREN", "ID_PRENOTAZIONE")));
    const numAuth = Math.round(toNum(getVal("NUMAUTORIZZAZIONE", "NUM_AUTORIZZAZIONE", "NUMERO")));
    const yearAuth = Math.round(toNum(getVal("ANNOAUTORIZZAZIONE", "ANNO_AUTORIZZAZIONE", "ANNO"))) || new Date().getFullYear();
    const assoc = String(getVal("ASSOCIAZIONE", "ENTE") || "").trim();
    const req = String(getVal("RICHIEDENTE", "COGNOME", "NOMINATIVO") || "").trim();
    const isPriv = getVal("PRIVATO") !== "" ? toBool(getVal("PRIVATO")) : !assoc;

    const row = {
      ID: idNum > 0 ? idNum : 0,
      _version: 1,
      PRIVATO: isPriv,
      ASSOCIAZIONE: assoc,
      QUALITA: String(getVal("QUALITA") || "").trim(),
      INDIRIZZOASSOCIAZIONE: String(getVal("INDIRIZZOASSOCIAZIONE", "INDIRIZZO_ASSOCIAZIONE") || "").trim(),
      SEDE: String(getVal("SEDE", "CITTAASSOCIAZIONE") || "").trim(),
      MAIL_ASSOC: String(getVal("MAIL_ASSOC", "MAILASSOCIAZIONE", "MAIL") || "").trim(),
      CF: String(getVal("CF") || "").trim().toUpperCase(),
      PIVA: String(getVal("PIVA", "P_IVA") || "").trim(),
      TELEFONO_ASSOC: String(getVal("TELEFONO_ASSOC", "TELEFONO") || "").trim(),
      RICHIEDENTE: req,
      CFRICHIEDENTE: String(getVal("CFRICHIEDENTE", "CF_RICHIEDENTE", "CFPERSONA") || "").trim().toUpperCase(),
      INDIRIZZOPERSONA: String(getVal("INDIRIZZOPERSONA", "INDIRIZZO") || "").trim(),
      RESIDENZA: String(getVal("RESIDENZA", "CITTAPERSONA", "COMUNE") || "").trim(),
      CELLULARE: String(getElementSafe = getVal("CELLULARE", "TELEFONO") || "").trim(),
      MAILPRIVATO: String(getVal("MAILPRIVATO", "EMAIL") || "").trim(),
      LOCALE: toBool(getVal("LOCALE")),
      DATADOMANDA: toIsoDateInput(getVal("DATADOMANDA", "DATA_DOMANDA")),
      PROTDOMANDA: String(getVal("PROTDOMANDA", "PROTOCOLLO", "PROT") || "").trim(),
      RICHIESTA: String(getVal("RICHIESTA", "EVENTO", "ATTIVITA", "OGGETTO") || "").trim(),
      REFERENTE: String(getVal("REFERENTE") || "").trim(),
      DAL: toIsoDateInput(getVal("DAL", "DATA_DAL", "DATAINIZIO")),
      AL: toIsoDateInput(getVal("AL", "DATA_AL", "DATAFINE")),
      GIORNI: Math.max(1, Math.round(toNum(getVal("GIORNI"))) || 1),
      PLURIUTILIZZO: Math.max(1, Math.round(toNum(getVal("PLURIUTILIZZO", "UTILIZZI"))) || 1),
      DAORA: String(getVal("DAORA", "DA_ORA") || "").trim(),
      AORA: String(getVal("AORA", "A_ORA") || "").trim(),
      COMPLETO: toBool(getVal("COMPLETO")),
      SALA: getVal("SALA") !== "" ? toBool(getVal("SALA")) : true,
      CUCINA: toBool(getVal("CUCINA")),
      PULIZIASALA: toBool(getVal("PULIZIASALA")),
      PULIZIACUCINA: toBool(getVal("PULIZIACUCINA")),
      AUDIO: toBool(getVal("AUDIO")),
      CAUZIONE: toBool(getVal("CAUZIONE")),
      RISCALDAMENTO: toBool(getVal("RISCALDAMENTO")),
      GIORNICUCINA: Math.max(0, Math.round(toNum(getVal("GIORNICUCINA")))),
      NOTE: String(getVal("NOTE") || "").trim(),
      COSTOSALA: toNum(getVal("COSTOSALA")),
      COSTOPULIZIA: toNum(getVal("COSTOPULIZIA")),
      COSTOCUCINA: toNum(getVal("COSTOCUCINA")),
      COSTOPULIZIACUCINA: toNum(getVal("COSTOPULIZIACUCINA")),
      COSTOAUDIO: toNum(getVal("COSTOAUDIO")),
      COSTOCAUZIONE: toNum(getVal("COSTOCAUZIONE")),
      PAGATO: toBool(getVal("PAGATO")),
      DATAPAGATO: toIsoDateInput(getVal("DATAPAGATO", "DATA_PAGAMENTO")),
      IMPORTOPAGATO: toNum(getVal("IMPORTOPAGATO")),
      GRATUITO: toBool(getVal("GRATUITO")),
      MOTIVOGRATIS: String(getVal("MOTIVOGRATIS") || "").trim(),
      RETTIFICAGIUNTA: toBool(getVal("RETTIFICAGIUNTA")),
      IMPORTODELIBERATO: toNum(getVal("IMPORTODELIBERATO")),
      DELIBERARETTIFICA: String(getVal("DELIBERARETTIFICA") || "").trim(),
      MOTIVORETTIFICA: String(getVal("MOTIVORETTIFICA") || "").trim(),
      NUMAUTORIZZAZIONE: numAuth,
      ANNOAUTORIZZAZIONE: yearAuth,
      DATAAUTORIZZAZIONE: toIsoDateInput(getVal("DATAAUTORIZZAZIONE", "DATA_AUTORIZZAZIONE")),
      ESITO: getVal("ESITO") !== "" ? toBool(getVal("ESITO")) : true,
      FIRMA: String(getVal("FIRMA") || "Responsabile del Servizio - Dott. Guido Poli").trim(),
      ANNULLATO: toBool(getVal("ANNULLATO")),
      DATAANNULLATO: toIsoDateInput(getVal("DATAANNULLATO")),
      MOTIVIANNULLATO: String(getVal("MOTIVIANNULLATO") || "").trim(),
      _struttura: targetTable
    };
    return finalizeAmounts(row);
  }

  async function readExcelOrCsvFile(file) {
    const name = String(file.name || "").toLowerCase();
    if (name.endsWith(".csv")) {
      const txt = await file.text();
      return parseDelimitedCsv(txt);
    }
    if (!window.XLSX) {
      throw new Error("Libreria lettura Excel (.xlsx) non disponibile in questa sessione: salva o esporta il file in formato .csv.");
    }
    const buf = await file.arrayBuffer();
    const wb = window.XLSX.read(buf, { type: "array", cellDates: true });
    const firstSheet = wb.SheetNames[0];
    return window.XLSX.utils.sheet_to_json(wb.Sheets[firstSheet], { defval: "" });
  }

  async function previewExcelArchiveSync() {
    const fileInput = document.getElementById("excel_legacy_file");
    const targetTable = document.getElementById("excel_target_table")?.value || "Prenotazioni";
    const previewBox = document.getElementById("excelSyncPreviewBox");
    const applyBtn = document.getElementById("btnApplyExcelSync");
    if (!fileInput || !fileInput.files || !fileInput.files[0]) {
      alert("Seleziona prima il file Excel (.xlsx/.xls) o CSV esportato dal vecchio database.");
      return;
    }

    try {
      const rawRows = await readExcelOrCsvFile(fileInput.files[0]);
      const parsedRows = rawRows
        .map(r => normalizeLegacyExcelRow(r, targetTable))
        .filter(r => r.RICHIEDENTE || r.ASSOCIAZIONE || r.NUMAUTORIZZAZIONE > 0);

      const existingList = state.db[targetTable] || [];
      const byId = new Map(existingList.map(x => [Number(x.ID), x]));
      const byAuthKey = new Map(
        existingList
          .filter(x => Number(x.NUMAUTORIZZAZIONE) > 0)
          .map(x => [`${x.ANNOAUTORIZZAZIONE}-${x.NUMAUTORIZZAZIONE}`, x])
      );

      let newCount = 0;
      let matchCount = 0;
      const newItems = [];

      parsedRows.forEach(item => {
        const authKey = item.NUMAUTORIZZAZIONE > 0 ? `${item.ANNOAUTORIZZAZIONE}-${item.NUMAUTORIZZAZIONE}` : "";
        const alreadyPresent = (item.ID > 0 && byId.has(item.ID)) || (authKey && byAuthKey.has(authKey));
        if (alreadyPresent) {
          matchCount++;
        } else {
          newCount++;
          newItems.push(item);
        }
      });

      pendingExcelSync = { targetTable, newItems, totalRead: parsedRows.length, matchCount };
      if (applyBtn) applyBtn.disabled = newItems.length === 0;

      if (previewBox) {
        previewBox.innerHTML = `
          <div class="fieldset-box" style="background:#fff; margin:0;">
            <div>Righe lette dal file: <strong>${parsedRows.length}</strong> · Già presenti nel JSON: <strong>${matchCount}</strong> · <strong>Nuove da aggiungere: ${newCount}</strong></div>
            ${newItems.length > 0
              ? `<ul style="margin:6px 0 0; padding-left:16px; max-height:110px; overflow-y:auto;">
                  ${newItems.slice(0, 12).map(n => `<li>Atto <strong>${n.NUMAUTORIZZAZIONE > 0 ? n.NUMAUTORIZZAZIONE + "/" + n.ANNOAUTORIZZAZIONE : "Bozza #" + n.ID}</strong> — ${esc(n.ASSOCIAZIONE || n.RICHIEDENTE)} (${fmtDateIt(n.DAL)})</li>`).join("")}
                  ${newItems.length > 12 ? `<li>...e altre ${newItems.length - 12} nuove autorizzazioni</li>` : ""}
                </ul>`
              : `<div class="text-muted mt-8">Nessuna nuova autorizzazione da aggiungere: l'archivio JSON è già allineato al file selezionato.</div>`}
          </div>
        `;
      }
    } catch (err) {
      if (previewBox) previewBox.innerHTML = `<div class="text-danger">Errore lettura file: ${esc(err?.message || err)}</div>`;
      if (applyBtn) applyBtn.disabled = true;
    }
  }

  function applyExcelArchiveSync() {
    if (!pendingExcelSync || !Array.isArray(pendingExcelSync.newItems) || !pendingExcelSync.newItems.length) {
      return;
    }
    const { targetTable, newItems } = pendingExcelSync;
    const list = state.db[targetTable] || [];
    const usedIds = new Set(list.map(x => Number(x.ID)));

    newItems.forEach(item => {
      const copy = { ...item };
      if (!(Number(copy.ID) > 0) || usedIds.has(Number(copy.ID))) {
        copy.ID = nextId(list, "ID");
      }
      usedIds.add(Number(copy.ID));
      copy._version = 1;
      copy._createdAt = new Date().toISOString();
      copy._updatedAt = copy._createdAt;
      list.push(copy);
    });

    state.db[targetTable] = list;
    pendingExcelSync = null;
    const applyBtn = document.getElementById("btnApplyExcelSync");
    if (applyBtn) applyBtn.disabled = true;
    saveDatabase(`Aggiornato da Excel (${newItems.length} atti)`);
    renderCurrentView();
    toast(`Aggiunte ${newItems.length} nuove autorizzazioni nell'archivio JSON. Ricorda di premere "Salva e Chiudi".`);
  }

  // --- VISTA 5: IMPOSTAZIONI CARTELLA & FILE CONDIVISO ---
  function renderSettingsView(container) {
    const settings = getArchiveSettings();
    const folderLabel = fsState.dirHandle
      ? `Cartella collegata nel browser: <strong>${esc(fsState.dirHandle.name)}</strong>`
      : settings.folderHint
        ? `Ultima cartella selezionata: <strong>${esc(settings.folderHint)}</strong> (clicca "Scegli Cartella" per riattivarla)`
        : "Nessuna cartella predefinita ancora selezionata nel browser";

    const fileLabel = fsState.fileHandle
      ? `File collegato: <strong>${esc(fsState.fileHandle.name)}</strong>`
      : `Nome file predefinito: <strong>${esc(settings.fileName)}</strong>`;

    container.innerHTML = `
      <div class="stats-split">
        <div class="panel-card">
          <h3 class="panel-title">1. Cartella Predefinita e Percorso Condiviso</h3>
          <p class="text-sm text-muted">
            Inserisci qui il percorso completo della cartella condivisa dell'ufficio (così puoi verificarlo facilmente su entrambi i PC) e collegala tramite il pulsante <strong>Scegli Cartella di Salvataggio</strong>.
          </p>

          <div class="fieldset-box" style="background: var(--bg-subtle);">
            <div class="text-sm" style="margin-bottom:6px;">${folderLabel}</div>
            <div class="text-sm" style="margin-bottom:12px;">${fileLabel}</div>

            <div class="field" style="margin-bottom:12px;">
              <label for="set_archive_folder_path">Percorso cartella condivisa (es. \\\\SERVER\\Condivisa\\Sale o C:\\Users\\...\\OneDrive\\Sale)</label>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <input type="text" id="set_archive_folder_path" value="${esc(settings.folderPath)}" placeholder="Incolla qui il percorso di Esplora File per verifica..." style="flex:1; min-width:240px;" />
                <button type="button" class="btn btn-sm btn-ghost" id="btnCopyFolderPath">Copia Percorso</button>
              </div>
            </div>

            <div class="grid-2" style="align-items:end;">
              <div class="field">
                <label for="set_archive_filename">Nome file unico dell'archivio</label>
                <input type="text" id="set_archive_filename" value="${esc(settings.fileName)}" placeholder="archivio-spazi.json" />
              </div>
              <div style="display:flex; gap:8px; flex-wrap:wrap;">
                <button type="button" class="btn btn-primary" id="btnChooseDefaultFolder">📁 Scegli Cartella di Salvataggio</button>
                <button type="button" class="btn btn-secondary" id="btnSaveSettingsName">✓ Salva Percorso e Nome</button>
              </div>
            </div>
          </div>

          <div style="display:flex; gap:10px; flex-wrap:wrap; margin-top:14px;">
            <button type="button" class="btn btn-secondary" id="settingsOpenNowBtn">📂 Apri e Allinea Archivio Ora</button>
            <button type="button" class="btn btn-primary" id="settingsSaveNowBtn">💾 Salva Subito su Archivio</button>
          </div>
        </div>

        <div class="panel-card">
          <h3 class="panel-title">2. Aggiorna JSON da Export Excel (.xlsx / .csv) del Vecchio Database</h3>
          <p class="text-sm text-muted">
            Confronta l'archivio JSON corrente con un file Excel/CSV esportato dal vecchio database (es. <em>Prenotazioni</em>, <em>Centro C.A.S.A.</em> o <em>Sala Civica</em>) per importare le nuove autorizzazioni rilasciate nel frattempo senza sovrascrivere le modifiche più recenti già fatte nell'app.
          </p>
          <div class="fieldset-box" style="background: var(--lilac-50); border-color: var(--lilac-200);">
            <div class="grid-2" style="align-items:end;">
              <div class="field">
                <label for="excel_target_table">Struttura di destinazione</label>
                <select id="excel_target_table">
                  <option value="Prenotazioni">Forum San Martino (Prenotazioni)</option>
                  <option value="Prenotazioni_CASA">Centro C.A.S.A. Beverare (Prenotazioni_CASA)</option>
                  <option value="Prenotazioni_SALA">Sala Civica Capoluogo (Prenotazioni_SALA)</option>
                </select>
              </div>
              <div class="field">
                <label for="excel_legacy_file">File esportato dal vecchio database (.xlsx, .xls, .csv)</label>
                <input type="file" id="excel_legacy_file" accept=".xlsx,.xls,.csv" />
              </div>
            </div>
            <div style="display:flex; gap:8px; flex-wrap:wrap; margin-top:10px;">
              <button type="button" class="btn btn-sm btn-primary" id="btnPreviewExcelSync">🔍 Confronta con Archivio JSON</button>
              <button type="button" class="btn btn-sm btn-secondary" id="btnApplyExcelSync" disabled>✓ Applica Nuove Autorizzazioni al JSON</button>
            </div>
            <div id="excelSyncPreviewBox" class="mt-12 text-xs"></div>
          </div>

          <hr style="border:none; border-top:1px solid var(--border); margin:16px 0;" />
          <div style="display:flex; gap:8px; flex-wrap:wrap;">
            <button type="button" class="btn btn-sm btn-secondary" id="settingsCheckDupsBtn">🔍 Controlla Duplicati Archivio</button>
            <button type="button" class="btn btn-sm btn-ghost" id="settingsExportCsvBtn">📊 Scarica Tabella Excel (.csv)</button>
            <button type="button" class="btn btn-sm btn-ghost" id="settingsBackupCopyBtn">↓ Scarica Copia di Sicurezza (.json)</button>
          </div>
          <div id="dupCheckResultBox" class="mt-12"></div>
          <div class="text-xs text-muted mt-12">
            Ultimo salvataggio locale: <strong>${fmtDateIt(state.db.meta.updatedAt)}</strong> a cura di <strong>${esc(state.db.meta.updatedBy)}</strong>.
          </div>
        </div>
      </div>
    `;

    bindClick("btnChooseDefaultFolder", selectDefaultArchiveFolder);
    bindClick("btnCopyFolderPath", async () => {
      const pVal = document.getElementById("set_archive_folder_path").value.trim();
      if (!pVal) return toast("Nessun percorso inserito da copiare.");
      try {
        await navigator.clipboard.writeText(pVal);
        toast("Percorso copiato negli appunti.");
      } catch {
        prompt("Copia questo percorso:", pVal);
      }
    });
    bindClick("btnSaveSettingsName", () => {
      const val = document.getElementById("set_archive_filename").value.trim() || "archivio-spazi.json";
      const pathVal = document.getElementById("set_archive_folder_path").value.trim();
      const cur = getArchiveSettings();
      cur.fileName = val.endsWith(".json") ? val : `${val}.json`;
      cur.folderPath = pathVal;
      saveArchiveSettings(cur);
      updateArchiveBanner();
      renderSettingsView(container);
      toast(`Impostazioni salvate (${cur.fileName}).`);
    });
    bindClick("settingsOpenNowBtn", openSharedArchiveFlow);
    bindClick("settingsSaveNowBtn", saveAndCloseSharedArchive);
    bindClick("btnPreviewExcelSync", previewExcelArchiveSync);
    bindClick("btnApplyExcelSync", applyExcelArchiveSync);
    bindClick("settingsCheckDupsBtn", () => {
      const dups = findArchiveDuplicates();
      const box = document.getElementById("dupCheckResultBox");
      if (!box) return;
      if (!dups.length) {
        box.innerHTML = `<div class="badge badge-issued">✓ Nessun duplicato trovato in anagrafiche o numerazione autorizzazioni.</div>`;
      } else {
        box.innerHTML = `<div class="fieldset-box danger-box"><strong class="text-danger">Trovate ${dups.length} anomalie/duplicati:</strong><ul class="text-xs" style="margin:6px 0 0; padding-left:16px;">${dups.map(d => `<li>${esc(d)}</li>`).join("")}</ul></div>`;
      }
    });
    bindClick("settingsExportCsvBtn", exportCsvReport);
    bindClick("settingsBackupCopyBtn", exportFullJson);
  }

  // --- MODALE PRATICA / AUTORIZZAZIONE ---
  let currentEditingRow = null;

  function openPracticeModal(tableName, rowId) {
    const targetTable = FACILITIES[tableName] ? tableName : "Prenotazioni";
    const isNew = rowId == null || rowId === "";
    let row;
    if (isNew) {
      const today = new Date().toISOString().slice(0, 10);
      row = {
        ID: 0,
        _version: 1,
        PRIVATO: true,
        RICHIEDENTE: "",
        RESIDENZA: "San Martino di Venezze",
        CFRICHIEDENTE: "",
        INDIRIZZOPERSONA: "",
        MAILPRIVATO: "",
        CELLULARE: "",
        ASSOCIAZIONE: "",
        INDIRIZZOASSOCIAZIONE: "",
        SEDE: "",
        CF: "",
        PIVA: "",
        QUALITA: "",
        MAIL_ASSOC: "",
        TELEFONO_ASSOC: "",
        LOCALE: true,
        DATADOMANDA: today,
        PROTDOMANDA: "",
        NUMAUTORIZZAZIONE: 0,
        ANNOAUTORIZZAZIONE: new Date().getFullYear(),
        DATAAUTORIZZAZIONE: today,
        DAL: today,
        AL: today,
        DAORA: "09:00",
        AORA: "12:00",
        GIORNI: 1,
        PLURIUTILIZZO: 1,
        COMPLETO: false,
        SALA: true,
        CUCINA: false,
        PULIZIASALA: false,
        PULIZIACUCINA: false,
        AUDIO: false,
        CAUZIONE: false,
        RISCALDAMENTO: false,
        GIORNICUCINA: 0,
        RICHIESTA: "",
        REFERENTE: "",
        NOTE: "",
        COSTOSALA: 0,
        COSTOPULIZIA: 0,
        COSTOCUCINA: 0,
        COSTOPULIZIACUCINA: 0,
        COSTOAUDIO: 0,
        COSTOCAUZIONE: 0,
        COSTOCALCOLATO: 0,
        TARIFFATOT: 0,
        IMPONIBILE: 0,
        IVA: 0,
        DAPAGARE: 0,
        GRATUITO: false,
        MOTIVOGRATIS: "",
        RETTIFICAGIUNTA: false,
        IMPORTODELIBERATO: 0,
        DELIBERARETTIFICA: "",
        MOTIVORETTIFICA: "",
        PAGATO: false,
        DATAPAGATO: "",
        IMPORTOPAGATO: 0,
        ESITO: true,
        FIRMA: "Responsabile del Servizio - Dott. Guido Poli",
        ANNULLATO: false,
        DATAANNULLATO: "",
        MOTIVIANNULLATO: "",
        _categoriaTariffa: "",
        _durataBreve: true
      };
    } else {
      const list = state.db[targetTable] || [];
      const orig = list.find(x => Number(x.ID) === Number(rowId)) || list[Number(rowId)];
      if (!orig) {
        alert("Pratica non trovata nell'archivio (ID: " + rowId + ").");
        return;
      }
      row = JSON.parse(JSON.stringify(orig));
    }

    currentEditingRow = { table: targetTable, data: row };
    try { populatePracticeForm(targetTable, row); } catch (e) { console.error("Errore popolamento form:", e); }

    // Reset tabs to Tab 1
    document.querySelectorAll("#practiceTabs .tab-btn").forEach((b, i) => b.classList.toggle("active", i === 0));
    document.querySelectorAll("#practiceForm .tab-pane").forEach((p, i) => p.classList.toggle("active", i === 0));

    document.getElementById("practiceModal").classList.remove("hidden");
  }

  let editingSpecificSessions = [];

  function renderSpecificSessionsTable(autoUpdateCounts = true) {
    const tbody = document.getElementById("f_sessions_tbody");
    const prevEl = document.getElementById("f_recurrence_preview");
    if (!tbody) return;

    editingSpecificSessions.sort((a, b) => String(a.data || "").localeCompare(String(b.data || "")));

    if (!editingSpecificSessions.length) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-xs text-muted">Nessuna data inserita. Usa <strong>⚡ Genera righe nel periodo</strong> oppure <strong>+ Aggiungi singola data</strong>.</td></tr>`;
    } else {
      tbody.innerHTML = editingSpecificSessions.map((s, idx) => {
        const iso = toIsoDateInput(s.data);
        let dowLabel = "—";
        if (iso) {
          const [yy, mm, dd] = iso.split("-").map(Number);
          dowLabel = DOW_FULL_NAMES[new Date(yy, mm - 1, dd).getDay()] || "—";
        }
        return `
          <tr>
            <td><strong>${esc(dowLabel)}</strong></td>
            <td><input type="date" data-sidx="${idx}" data-sfield="data" value="${esc(iso)}" style="padding:4px 6px; font-size:12px;" /></td>
            <td><input type="time" data-sidx="${idx}" data-sfield="daOra" value="${esc(s.daOra || "09:00")}" style="padding:4px 6px; font-size:12px;" /></td>
            <td><input type="time" data-sidx="${idx}" data-sfield="aOra" value="${esc(s.aOra || "12:00")}" style="padding:4px 6px; font-size:12px;" /></td>
            <td>
              <select data-sidx="${idx}" data-sfield="fascia" style="padding:4px 6px; font-size:12px;">
                <option value="breve" ${s.fascia !== "giorno" ? "selected" : ""}>≤ 5 ore</option>
                <option value="giorno" ${s.fascia === "giorno" ? "selected" : ""}>Giornata intera</option>
              </select>
            </td>
            <td><button type="button" class="btn btn-sm btn-danger" data-sdel="${idx}" title="Rimuovi questa data">✕</button></td>
          </tr>
        `;
      }).join("");
    }

    tbody.querySelectorAll("input, select").forEach(el => {
      el.addEventListener("change", e => {
        const idx = Number(e.target.dataset.sidx);
        const field = e.target.dataset.sfield;
        if (editingSpecificSessions[idx]) {
          editingSpecificSessions[idx][field] = e.target.value;
          renderSpecificSessionsTable(true);
        }
      });
    });

    tbody.querySelectorAll("button[data-sdel]").forEach(btn => {
      btn.addEventListener("click", () => {
        const idx = Number(btn.dataset.sdel);
        editingSpecificSessions.splice(idx, 1);
        renderSpecificSessionsTable(true);
      });
    });

    const validDates = editingSpecificSessions.map(s => toIsoDateInput(s.data)).filter(Boolean).sort();
    if (autoUpdateCounts && validDates.length > 0) {
      document.getElementById("f_DAL").value = validDates[0];
      document.getElementById("f_AL").value = validDates[validDates.length - 1];
      document.getElementById("f_GIORNI").value = 1;
      document.getElementById("f_PLURIUTILIZZO").value = validDates.length;
    }

    if (prevEl) {
      prevEl.innerHTML = validDates.length > 0
        ? `Totale: <strong>${validDates.length}</strong> date specifiche configurate (dal ${fmtDateIt(validDates[0])} al ${fmtDateIt(validDates[validDates.length - 1])}).`
        : `Aggiungi o genera le date specifiche: il calendario, i controlli di sovrapposizione e la stampa useranno esattamente questo elenco.`;
    }
  }

  function updatePracticeRecurrenceUI(autoUpdateCounts = false) {
    const sel = document.getElementById("f_RICORRENZA");
    const box = document.getElementById("f_sessions_box");
    if (!sel || !box) return;
    const isSpec = sel.value === "DATE_SPECIFICHE";
    box.classList.toggle("hidden", !isSpec);
    if (isSpec) {
      renderSpecificSessionsTable(autoUpdateCounts);
    }
  }

  function populatePracticeForm(tableName, r) {
    const fac = FACILITIES[tableName];
    document.getElementById("f_id").value = r.ID || 0;
    document.getElementById("f_version").value = r._version || 1;
    document.getElementById("f_table").value = tableName;
    document.getElementById("f_STRUTTURA_SELECT").value = tableName;
    document.getElementById("f_STRUTTURA_SELECT").disabled = Number(r.ID) > 0;

    document.getElementById("practiceModalBadge").textContent = fac.name.toUpperCase();
    document.getElementById("practiceModalTitle").textContent =
      Number(r.NUMAUTORIZZAZIONE) > 0
        ? `Autorizzazione n. ${r.NUMAUTORIZZAZIONE}${fac.codeSuffix} / ${r.ANNOAUTORIZZAZIONE}`
        : Number(r.ID) > 0 ? `Modifica Domanda #${r.ID}` : `Nuova Domanda · ${fac.shortName}`;

    // Popola dropdown anagrafiche
    const pSel = document.getElementById("f_pick_person");
    pSel.innerHTML = `<option value="">-- Seleziona persona da anagrafica --</option>` +
      state.db.Anagrafica.map(p => `<option value="${p.IDANAG}">${esc(p.COGNOME)} (${esc(p.CITTAPERSONA || "")})</option>`).join("");

    const aSel = document.getElementById("f_pick_assoc");
    aSel.innerHTML = `<option value="">-- Seleziona associazione da anagrafica --</option>` +
      state.db.Associazioni.map(a => `<option value="${a.ID}">${esc(a.DENOMINAZIONE)} (${esc(a.CITTAASSOCIAZIONE || "")})</option>`).join("");

    // Tipo soggetto
    const isPriv = r.PRIVATO !== false;
    document.getElementById("f_is_privato").checked = isPriv;
    document.getElementById("f_is_associazione").checked = !isPriv;
    toggleSubjectTypeUI(isPriv);

    // Campi testo e date
    const textFields = [
      "ASSOCIAZIONE", "QUALITA", "INDIRIZZOASSOCIAZIONE", "SEDE", "MAIL_ASSOC", "CF", "PIVA", "TELEFONO_ASSOC",
      "RICHIEDENTE", "CFRICHIEDENTE", "INDIRIZZOPERSONA", "RESIDENZA", "CELLULARE", "MAILPRIVATO",
      "DATADOMANDA", "PROTDOMANDA", "RICHIESTA", "REFERENTE", "DAL", "AL", "GIORNI", "PLURIUTILIZZO",
      "DAORA", "AORA", "GIORNICUCINA", "NOTE",
      "COSTOSALA", "COSTOPULIZIA", "COSTOCUCINA", "COSTOPULIZIACUCINA", "COSTOAUDIO", "COSTOCAUZIONE",
      "DATAPAGATO", "IMPORTOPAGATO", "MOTIVOGRATIS", "IMPORTODELIBERATO", "DELIBERARETTIFICA", "MOTIVORETTIFICA",
      "NUMAUTORIZZAZIONE", "ANNOAUTORIZZAZIONE", "DATAAUTORIZZAZIONE", "FIRMA", "DATAANNULLATO", "MOTIVIANNULLATO"
    ];
    const dateInputKeys = new Set(["DATADOMANDA", "DAL", "AL", "DATAPAGATO", "DATAAUTORIZZAZIONE", "DATAANNULLATO"]);
    textFields.forEach(k => {
      const el = document.getElementById("f_" + k);
      if (!el) return;
      if (dateInputKeys.has(k)) {
        el.value = toIsoDateInput(r[k]);
      } else {
        el.value = r[k] ?? "";
      }
    });

    const boolFields = [
      "LOCALE", "COMPLETO", "SALA", "CUCINA", "PULIZIASALA", "PULIZIACUCINA",
      "AUDIO", "CAUZIONE", "RISCALDAMENTO", "PAGATO", "GRATUITO", "RETTIFICAGIUNTA", "ESITO", "ANNULLATO"
    ];
    boolFields.forEach(k => {
      const el = document.getElementById("f_" + k);
      if (el) el.checked = Boolean(r[k]);
    });

    const fRicEl = document.getElementById("f_RICORRENZA");
    editingSpecificSessions = [];
    if (r.ricorrenza === "DATE_SPECIFICHE" && Array.isArray(r.dateSpecifica)) {
      editingSpecificSessions = JSON.parse(JSON.stringify(r.dateSpecifica));
    } else if (r.ricorrenza === "SETTIMANALE" && Array.isArray(r.giorniSettimana) && r.giorniSettimana.length > 0) {
      editingSpecificSessions = expandItemDatesWithTimes(r).map(x => ({
        data: x.iso,
        daOra: x.daOra || "09:00",
        aOra: x.aOra || "12:00",
        fascia: r._durataBreve === false ? "giorno" : "breve"
      }));
    }
    if (fRicEl) {
      fRicEl.value = (r.ricorrenza === "DATE_SPECIFICHE" || r.ricorrenza === "SETTIMANALE") ? "DATE_SPECIFICHE" : "CONTINUO";
    }
    document.querySelectorAll('input[name="f_dow"]').forEach(cb => { cb.checked = false; });
    updatePracticeRecurrenceUI(false);

    updateFacilitySpecificFields(tableName);
    populateTariffCategoryDropdown(tableName, r);
    refreshTotalsDisplay();
    renderAttachmentsList(r._attachments || []);
    refreshPagoPaPreview();

    const issued = Number(r.NUMAUTORIZZAZIONE) > 0;
    document.getElementById("btnPrintAuthFromModal").classList.toggle("hidden", !issued);
    
  }

  function toggleSubjectTypeUI(isPriv) {
    document.getElementById("lookupPersonBox").classList.toggle("hidden", !isPriv);
    document.getElementById("lookupAssocBox").classList.toggle("hidden", isPriv);
    document.getElementById("assocFieldsGroup").classList.toggle("hidden", isPriv);
    document.getElementById("personFieldsetTitle").textContent = isPriv
      ? "Dati Richiedente Persona Fisica"
      : "Dati Legale Rappresentante / Referente";
  }

  function updateFacilitySpecificFields(tableName) {
    const isForum = tableName === "Prenotazioni";
    const isSala = tableName === "Prenotazioni_SALA";
    document.getElementById("wrap_CUCINA").classList.toggle("hidden", !isForum);
    document.getElementById("wrap_PULIZIACUCINA").classList.toggle("hidden", !isForum);
    document.getElementById("wrap_AUDIO").classList.toggle("hidden", !isForum);
    document.getElementById("wrap_PULIZIASALA").classList.toggle("hidden", isSala);
    document.getElementById("wrap_CAUZIONE").classList.toggle("hidden", isSala);
    document.getElementById("wrap_RISCALDAMENTO").classList.toggle("hidden", !isSala);
    document.getElementById("kitchenDaysRow").querySelector(".field").classList.toggle("hidden", !isForum);
  }

  function populateTariffCategoryDropdown(tableName, r) {
    const fac = FACILITIES[tableName];
    const plan = selectTariffPlan(fac.tariffName, r);
    document.getElementById("activeTariffLabel").textContent =
      `Tariffario attivo: ${plan.Struttura} ${plan.Anno} (${plan.Delibera || "Delibera G.C."})`;
    document.getElementById("activeTariffNote").textContent = plan.Note || "Importi IVA inclusa.";

    const catSelect = document.getElementById("f_CATEGORIA_TARIFFA");
    const baseLines = (plan.Righe || []).filter(x => x.Codice && x.Codice.startsWith("BASE_"));
    catSelect.innerHTML = baseLines.map(line =>
      `<option value="${esc(line.Codice)}" ${r._categoriaTariffa === line.Codice ? "selected" : ""}>${esc(line.Descrizione)}</option>`
    ).join("");
    document.getElementById("f_DURATA_FASCIA").value = r._durataBreve === false ? "giorno" : "breve";
  }

  function readPracticeForm() {
    const tableName = document.getElementById("f_STRUTTURA_SELECT").value;
    const isPriv = document.getElementById("f_is_privato").checked;
    const obj = {
      ...(currentEditingRow ? currentEditingRow.data : {}),
      ID: Number(document.getElementById("f_id").value) || 0,
      _version: Number(document.getElementById("f_version").value) || 1,
      PRIVATO: isPriv,
      ASSOCIAZIONE: isPriv ? "" : document.getElementById("f_ASSOCIAZIONE").value.trim(),
      QUALITA: isPriv ? "" : document.getElementById("f_QUALITA").value.trim(),
      INDIRIZZOASSOCIAZIONE: isPriv ? "" : document.getElementById("f_INDIRIZZOASSOCIAZIONE").value.trim(),
      SEDE: isPriv ? "" : document.getElementById("f_SEDE").value.trim(),
      MAIL_ASSOC: isPriv ? "" : document.getElementById("f_MAIL_ASSOC").value.trim(),
      CF: isPriv ? "" : document.getElementById("f_CF").value.trim().toUpperCase(),
      PIVA: isPriv ? "" : document.getElementById("f_PIVA").value.trim(),
      TELEFONO_ASSOC: isPriv ? "" : document.getElementById("f_TELEFONO_ASSOC").value.trim(),
      RICHIEDENTE: document.getElementById("f_RICHIEDENTE").value.trim(),
      CFRICHIEDENTE: document.getElementById("f_CFRICHIEDENTE").value.trim().toUpperCase(),
      INDIRIZZOPERSONA: document.getElementById("f_INDIRIZZOPERSONA").value.trim(),
      RESIDENZA: document.getElementById("f_RESIDENZA").value.trim(),
      CELLULARE: document.getElementById("f_CELLULARE").value.trim(),
      MAILPRIVATO: document.getElementById("f_MAILPRIVATO").value.trim(),
      LOCALE: document.getElementById("f_LOCALE").checked,
      DATADOMANDA: document.getElementById("f_DATADOMANDA").value,
      PROTDOMANDA: document.getElementById("f_PROTDOMANDA").value.trim(),
      RICHIESTA: document.getElementById("f_RICHIESTA").value.trim(),
      REFERENTE: document.getElementById("f_REFERENTE").value.trim(),
      DAL: document.getElementById("f_DAL").value,
      AL: document.getElementById("f_AL").value,
      ricorrenza: document.getElementById("f_RICORRENZA") ? document.getElementById("f_RICORRENZA").value : "CONTINUO",
      dateSpecifica: (document.getElementById("f_RICORRENZA") && document.getElementById("f_RICORRENZA").value === "DATE_SPECIFICHE")
        ? editingSpecificSessions.filter(s => s && toIsoDateInput(s.data)).map(s => ({
            data: toIsoDateInput(s.data),
            daOra: s.daOra || "",
            aOra: s.aOra || "",
            fascia: s.fascia === "giorno" ? "giorno" : "breve"
          }))
        : [],
      GIORNI: Math.max(1, Number(document.getElementById("f_GIORNI").value) || 1),
      PLURIUTILIZZO: Math.max(1, Number(document.getElementById("f_PLURIUTILIZZO").value) || 1),
      DAORA: document.getElementById("f_DAORA").value,
      AORA: document.getElementById("f_AORA").value,
      COMPLETO: document.getElementById("f_COMPLETO").checked,
      SALA: document.getElementById("f_SALA").checked,
      CUCINA: document.getElementById("f_CUCINA").checked,
      PULIZIASALA: document.getElementById("f_PULIZIASALA").checked,
      PULIZIACUCINA: document.getElementById("f_PULIZIACUCINA").checked,
      AUDIO: document.getElementById("f_AUDIO").checked,
      CAUZIONE: document.getElementById("f_CAUZIONE").checked,
      RISCALDAMENTO: document.getElementById("f_RISCALDAMENTO").checked,
      GIORNICUCINA: Math.max(0, Number(document.getElementById("f_GIORNICUCINA").value) || 0),
      NOTE: document.getElementById("f_NOTE").value.trim(),
      _categoriaTariffa: document.getElementById("f_CATEGORIA_TARIFFA").value,
      _durataBreve: document.getElementById("f_DURATA_FASCIA").value === "breve",
      _attachments: (currentEditingRow && currentEditingRow.data && Array.isArray(currentEditingRow.data._attachments)) ? currentEditingRow.data._attachments : [],
      COSTOSALA: Number(document.getElementById("f_COSTOSALA").value) || 0,
      COSTOPULIZIA: Number(document.getElementById("f_COSTOPULIZIA").value) || 0,
      COSTOCUCINA: Number(document.getElementById("f_COSTOCUCINA").value) || 0,
      COSTOPULIZIACUCINA: Number(document.getElementById("f_COSTOPULIZIACUCINA").value) || 0,
      COSTOAUDIO: Number(document.getElementById("f_COSTOAUDIO").value) || 0,
      COSTOCAUZIONE: Number(document.getElementById("f_COSTOCAUZIONE").value) || 0,
      PAGATO: document.getElementById("f_PAGATO").checked,
      DATAPAGATO: document.getElementById("f_DATAPAGATO").value,
      IMPORTOPAGATO: Number(document.getElementById("f_IMPORTOPAGATO").value) || 0,
      GRATUITO: document.getElementById("f_GRATUITO").checked,
      MOTIVOGRATIS: document.getElementById("f_MOTIVOGRATIS").value.trim(),
      RETTIFICAGIUNTA: document.getElementById("f_RETTIFICAGIUNTA").checked,
      IMPORTODELIBERATO: Number(document.getElementById("f_IMPORTODELIBERATO").value) || 0,
      DELIBERARETTIFICA: document.getElementById("f_DELIBERARETTIFICA").value.trim(),
      MOTIVORETTIFICA: document.getElementById("f_MOTIVORETTIFICA").value.trim(),
      NUMAUTORIZZAZIONE: Number(document.getElementById("f_NUMAUTORIZZAZIONE").value) || 0,
      ANNOAUTORIZZAZIONE: Number(document.getElementById("f_ANNOAUTORIZZAZIONE").value) || new Date().getFullYear(),
      DATAAUTORIZZAZIONE: document.getElementById("f_DATAAUTORIZZAZIONE").value,
      ESITO: document.getElementById("f_ESITO").checked,
      FIRMA: document.getElementById("f_FIRMA").value.trim(),
      ANNULLATO: document.getElementById("f_ANNULLATO").checked,
      DATAANNULLATO: document.getElementById("f_DATAANNULLATO").value,
      MOTIVIANNULLATO: document.getElementById("f_MOTIVIANNULLATO").value.trim()
    };
    return { tableName, row: finalizeAmounts(obj) };
  }

  function refreshTotalsDisplay() {
    const { row } = readPracticeForm();
    document.getElementById("disp_COSTOCALCOLATO").textContent = fmtEur(row.COSTOCALCOLATO);
    document.getElementById("disp_IMPONIBILE").textContent = fmtEur(row.IMPONIBILE);
    document.getElementById("disp_IVA").textContent = fmtEur(row.IVA);
    document.getElementById("disp_DAPAGARE").textContent = fmtEur(row.DAPAGARE);
  }

  function calculateTariffIntoForm() {
    try {
      const { tableName, row } = readPracticeForm();
      const fac = FACILITIES[tableName];
      const plan = selectTariffPlan(fac.tariffName, row);
      const line = (plan.Righe || []).find(x => x.Codice === row._categoriaTariffa) || plan.Righe[0];
      if (!line) throw new Error("Seleziona una categoria tariffaria valida.");

      const shortUse = row._durataBreve;
      let baseCost = 0;
      const specs = getSpecificSessions(row);
      if (specs.length > 0 && line.Unita !== "coppia utilizzi") {
        baseCost = specs.reduce((acc, s) => {
          const isShort = s.fascia ? (s.fascia !== "giorno") : shortUse;
          return acc + computeBaseRate(line, row.LOCALE, isShort, 1, 1, row.RISCALDAMENTO);
        }, 0);
      } else {
        baseCost = computeBaseRate(line, row.LOCALE, shortUse, row.GIORNI, row.PLURIUTILIZZO, row.RISCALDAMENTO);
      }
      document.getElementById("f_COSTOSALA").value = baseCost.toFixed(2);

      const getExtra = (code, enabled, customDays = 1) => {
        if (!enabled) return 0;
        const extraLine = (plan.Righe || []).find(x => x.Codice === code);
        if (!extraLine) return 0;
        if (extraLine.Unita === "servizio" || extraLine.Unita === "cauzione") {
          return row.LOCALE ? Number(extraLine.AgevolataBreve) : Number(extraLine.OrdinariaBreve);
        }
        return computeBaseRate(extraLine, row.LOCALE, shortUse, customDays, 1, false);
      };

      const kDays = row.GIORNICUCINA > 0 ? row.GIORNICUCINA : row.GIORNI;
      document.getElementById("f_COSTOCUCINA").value = getExtra("CUCINA", row.CUCINA, kDays).toFixed(2);
      document.getElementById("f_COSTOPULIZIA").value = getExtra("PULIZIASALA", row.PULIZIASALA, 1).toFixed(2);
      document.getElementById("f_COSTOPULIZIACUCINA").value = getExtra("PULIZIACUCINA", row.PULIZIACUCINA, 1).toFixed(2);
      document.getElementById("f_COSTOAUDIO").value = getExtra("AUDIO", row.AUDIO, 1).toFixed(2);
      document.getElementById("f_COSTOCAUZIONE").value = getExtra("CAUZIONE", row.CAUZIONE, 1).toFixed(2);

      refreshTotalsDisplay();
      toast(`Tariffe calcolate da ${plan.Delibera || "tariffario " + plan.Anno}.`);
    } catch (err) {
      alert(err.message);
    }
  }


  function deletePractice(tableName, rowId, refreshDetailModal = false) {
    const fac = FACILITIES[tableName];
    const list = state.db[tableName] || [];
    const idx = list.findIndex(x => Number(x.ID) === Number(rowId));
    if (idx < 0) return toast("Autorizzazione / pratica non trovata.");

    const target = list[idx];
    const numAct = Number(target.NUMAUTORIZZAZIONE) > 0
      ? `n. ${target.NUMAUTORIZZAZIONE}${fac.codeSuffix} / ${target.ANNOAUTORIZZAZIONE}`
      : `bozza #${target.ID}`;
    const who = target.ASSOCIAZIONE || target.RICHIEDENTE || "richiedente non indicato";

    if (!confirm(`Vuoi eliminare definitivamente l'autorizzazione ${numAct} (${fac.shortName}) intestata a ${who}?\n\nLe statistiche verranno ricalcolate e il numero sarà nuovamente disponibile.`)) {
      return;
    }

    list.splice(idx, 1);
    saveDatabase("Autorizzazione eliminata");

    if (refreshDetailModal && activeDetailContext.tableName && activeDetailContext.id != null) {
      openRegistryDetailModal(activeDetailContext.tableName, activeDetailContext.id, true);
    }
    renderCurrentView();
    toast(`Autorizzazione ${numAct} eliminata. Statistiche e numerazione aggiornate.`);
  }

  function findScheduleOverlaps(tableName, row) {
    const start1 = toIsoDateInput(row.DAL);
    if (!start1 && !getSpecificSessions(row).length) return [];

    const conflicts = [];

    // 1. Controlla BlocchiCalendario
    (state.db.BlocchiCalendario || []).forEach(b => {
      if (b._deleted || b.struttura !== tableName) return;
      const start2 = toIsoDateInput(b.DAL);
      const end2 = toIsoDateInput(b.AL || b.DAL);
      if (!start2) return;
      if (itemsScheduleOverlap(row, b)) {
        const tipoLbl = b.tipo === "INDISPONIBILITA"
          ? "Indisponibilità struttura"
          : b.tipo === "AMMINISTRAZIONE"
            ? "Attività Amministrazione"
            : "Prenotazione diretta";
        const recTxt = formatRecurrenceBadgeText(b);
        const recDesc = recTxt ? ` [${recTxt}]` : "";
        conflicts.push({
          kind: tipoLbl + recDesc,
          title: b.titolo || "—",
          period: `${fmtDateIt(start2)}${end2 !== start2 ? " → " + fmtDateIt(end2) : ""} (${b.DAORA || "00:00"}-${b.AORA || "23:59"})`,
          note: b.note || ""
        });
      }
    });

    // 2. Controlla altre pratiche/autorizzazioni nella stessa struttura
    (state.db[tableName] || []).forEach(other => {
      if (other._deleted || other.ANNULLATO) return;
      if (Number(row.ID) > 0 && Number(other.ID) === Number(row.ID)) return;
      const start2 = toIsoDateInput(other.DAL);
      const end2 = toIsoDateInput(other.AL || other.DAL);
      if (!start2 && !getSpecificSessions(other).length) return;
      if (itemsScheduleOverlap(row, other)) {
        const fac = FACILITIES[tableName];
        const isIss = Number(other.NUMAUTORIZZAZIONE) > 0;
        const who = other.ASSOCIAZIONE || other.RICHIEDENTE || "Richiedente";
        const recTxt = formatRecurrenceBadgeText(other);
        const recDesc = recTxt ? ` [${recTxt}]` : "";
        conflicts.push({
          kind: (isIss ? `Autorizzazione n. ${other.NUMAUTORIZZAZIONE}${fac.codeSuffix}/${other.ANNOAUTORIZZAZIONE}` : `Domanda in istruttoria #${other.ID}`) + recDesc,
          title: `${who}${other.RICHIESTA ? " — " + other.RICHIESTA : ""}`,
          period: `${fmtDateIt(start2)}${end2 !== start2 ? " → " + fmtDateIt(end2) : ""} (${other.DAORA || "—"}-${other.AORA || "—"})`,
          note: other.NOTE || ""
        });
      }
    });

    return conflicts;
  }

  function executeSavePractice(issueAuthorization, skipOverlapCheck = false) {
    try {
      const { tableName, row } = readPracticeForm();
      const fac = FACILITIES[tableName];

      if (!row.RICHIEDENTE && !row.ASSOCIAZIONE) {
        throw new Error("Inserisci il nominativo del richiedente o dell'associazione.");
      }
      if (row.DAL && row.AL && row.AL < row.DAL) {
        throw new Error("La data finale ('Al giorno') non può precedere la data iniziale.");
      }
      if (row.ricorrenza === "DATE_SPECIFICHE" && (!Array.isArray(row.dateSpecifica) || row.dateSpecifica.length === 0)) {
        throw new Error("Per le date specifiche inserisci o genera almeno una data nella scheda 'Date, Orari e Struttura'.");
      }
      if (row.GRATUITO && !row.MOTIVOGRATIS) {
        throw new Error("Indica il motivo della concessione gratuita nella scheda 'Decisioni Giunta & Esenzioni'.");
      }
      if (row.RETTIFICAGIUNTA && (!row.DELIBERARETTIFICA || !row.MOTIVORETTIFICA)) {
        throw new Error("Per applicare un importo deliberato dalla Giunta indica gli estremi della delibera e la motivazione.");
      }
      if (row.ANNULLATO && (!row.DATAANNULLATO || !row.MOTIVIANNULLATO)) {
        throw new Error("Per annullare un'autorizzazione è obbligatorio indicare data e motivo di annullamento.");
      }

      // Verifica sovrapposizioni prima del rilascio dell'autorizzazione
      if (issueAuthorization && !skipOverlapCheck) {
        const overlaps = findScheduleOverlaps(tableName, row);
        if (overlaps.length > 0) {
          const body = document.getElementById("overlapWarningBody");
          if (body) {
            body.innerHTML = `
              <p style="margin:0 0 10px;">Per <strong>${esc(fac.name)}</strong> risultano già presenti i seguenti impegni nel periodo selezionato:</p>
              <div class="table-wrap">
                <table class="data-table compact-table">
                  <thead>
                    <tr>
                      <th>Tipologia / Atto</th>
                      <th>Descrizione / Soggetto</th>
                      <th>Data e Orario</th>
                    </tr>
                  </thead>
                  <tbody>
                    ${overlaps.map(o => `
                      <tr>
                        <td><strong>${esc(o.kind)}</strong></td>
                        <td>${esc(o.title)}${o.note ? `<br><span class="text-xs text-muted">${esc(o.note)}</span>` : ""}</td>
                        <td class="mono">${esc(o.period)}</td>
                      </tr>
                    `).join("")}
                  </tbody>
                </table>
              </div>
              <p class="text-sm text-muted" style="margin:12px 0 0;">Come vuoi procedere?</p>
            `;
          }
          const closeOv = () => document.getElementById("overlapWarningModal").classList.add("hidden");
          document.getElementById("closeOverlapModal").onclick = closeOv;
          document.getElementById("btnOverlapCancel").onclick = closeOv;
          document.getElementById("btnOverlapSaveDraft").onclick = () => {
            closeOv();
            executeSavePractice(false, true);
          };
          document.getElementById("btnOverlapForceIssue").onclick = () => {
            closeOv();
            executeSavePractice(true, true);
          };
          document.getElementById("overlapWarningModal").classList.remove("hidden");
          return;
        }
      }

      const list = state.db[tableName];
      const existingIdx = list.findIndex(x => Number(x.ID) === Number(row.ID) && Number(row.ID) > 0);

      if (issueAuthorization && !(Number(row.NUMAUTORIZZAZIONE) > 0)) {
        if (!row.ESITO) throw new Error("Per rilasciare l'autorizzazione è necessario l'esito favorevole.");
        if (row.ANNULLATO) throw new Error("Impossibile rilasciare un'autorizzazione contrassegnata come annullata.");
        if (!row.DATAAUTORIZZAZIONE) row.DATAAUTORIZZAZIONE = new Date().toISOString().slice(0, 10);

        const year = Number(row.ANNOAUTORIZZAZIONE) || new Date().getFullYear();
        const maxNum = list
          .filter(x => !fac.annualReset || Number(x.ANNOAUTORIZZAZIONE) === year)
          .reduce((m, x) => Math.max(m, Number(x.NUMAUTORIZZAZIONE) || 0), 0);
        const nextNum = maxNum + 1;

        if (!confirm(`Confermi il rilascio dell'autorizzazione n. ${nextNum}${fac.codeSuffix} / ${year} per ${fac.name}?\nImporto da pagare: ${fmtEur(row.DAPAGARE)}`)) {
          return;
        }
        row.NUMAUTORIZZAZIONE = nextNum;
      }

      if (existingIdx >= 0) {
        row._version = (Number(list[existingIdx]._version) || 1) + 1;
        row._updatedAt = new Date().toISOString();
        list[existingIdx] = row;
      } else {
        row.ID = nextId(list, "ID");
        row._version = 1;
        row._createdAt = new Date().toISOString();
        row._updatedAt = row._createdAt;
        list.push(row);
      }

      saveDatabase(fac.shortName);
      document.getElementById("practiceModal").classList.add("hidden");
      window.dispatchEvent(new CustomEvent("spazi:db-updated", { detail: { tableName, row } }));
      renderCurrentView();
      toast(
        issueAuthorization && row.NUMAUTORIZZAZIONE > 0
          ? `Autorizzazione n. ${row.NUMAUTORIZZAZIONE}${fac.codeSuffix}/${row.ANNOAUTORIZZAZIONE} rilasciata!`
          : "Pratica salvata correttamente."
      );
    } catch (err) {
      alert(err.message);
    }
  }

  function savePractice(issueAuthorization) {
    executeSavePractice(issueAuthorization, false);
  }

  // --- STAMPA AUTORIZZAZIONE E RICEVUTA (Fedeli ai modelli Access del Comune di San Martino di Venezze) ---
  function printAuthorization(tableName, rowId) {
    const fac = FACILITIES[tableName];
    const r = (state.db[tableName] || []).find(x => Number(x.ID) === Number(rowId));
    if (!r) return;

    const isAssoc = !r.PRIVATO && Boolean(r.ASSOCIAZIONE);
    const titleStructure =
      tableName === "Prenotazioni"
        ? "Autorizzazione utilizzo struttura comunale “FORUM SAN MARTINO”."
        : tableName === "Prenotazioni_CASA"
          ? "Autorizzazione utilizzo struttura comunale “C.A.S.A.” Fraz. Beverare."
          : "Autorizzazione utilizzo struttura comunale “SALA CIVICA CAPOLUOGO”.";

    const holderRows = isAssoc
      ? `
        <tr><td colspan="2"><strong>${esc(r.ASSOCIAZIONE)}</strong></td></tr>
        <tr><td class="a4-lbl">ASSOCIAZIONE - ENTE</td><td>${esc(r.ASSOCIAZIONE)}</td></tr>
        <tr><td class="a4-lbl">CON SEDE IN</td><td>${esc(r.INDIRIZZOASSOCIAZIONE || "")} ${r.SEDE ? "— " + esc(r.SEDE) : ""}</td></tr>
        <tr><td class="a4-lbl">C. FISCALE - P. IVA</td><td>${esc(r.CF || "")} ${r.PIVA ? " / P.IVA " + esc(r.PIVA) : ""}</td></tr>
        <tr><td class="a4-lbl">RAPPRESENTATA DA</td><td><strong>${esc(r.RICHIEDENTE || "")}</strong></td></tr>
        <tr><td class="a4-lbl">IN QUALITA' DI</td><td>${esc(r.QUALITA || "Legale rappresentante")}</td></tr>
        <tr><td class="a4-lbl">C. FISCALE</td><td>${esc(r.CFRICHIEDENTE || "—")}</td></tr>
        <tr><td class="a4-lbl">MAIL</td><td>${esc(r.MAIL_ASSOC || r.MAILPRIVATO || "—")}</td></tr>
      `
      : `
        <tr><td colspan="2"><strong>${esc(r.RICHIEDENTE)}</strong></td></tr>
        <tr><td class="a4-lbl">RESIDENTE IN</td><td>${esc(r.INDIRIZZOPERSONA || "")} ${r.RESIDENZA ? "— " + esc(r.RESIDENZA) : ""}</td></tr>
        <tr><td class="a4-lbl">C. FISCALE</td><td>${esc(r.CFRICHIEDENTE || "—")}</td></tr>
        <tr><td class="a4-lbl">TELEFONO</td><td>${esc(r.CELLULARE || "—")}</td></tr>
        <tr><td class="a4-lbl">MAIL</td><td>${esc(r.MAILPRIVATO || "—")}</td></tr>
      `;

    const noteText = r.NOTE && String(r.NOTE).trim()
      ? esc(r.NOTE)
      : "Si prega di osservare l'orario autorizzato e di provvedere a propria cura a differenziare e smaltire dopo l'evento i rifiuti prodotti";

    const giuntaNote = r.RETTIFICAGIUNTA
      ? `<div class="a4-notes-line"><strong>Rettifica importo deliberata dalla Giunta Comunale:</strong> ${esc(r.DELIBERARETTIFICA)} — ${esc(r.MOTIVORETTIFICA)} (Importo deliberato: ${fmtEur(r.IMPORTODELIBERATO)}).</div>`
      : "";

    const chk = flag => (flag ? "✔ " : "");

    const html = `
      <div class="a4-page a4-page-first">
        ${r.ANNULLATO ? `<div class="a4-watermark-cancelled">ANNULLATA</div>` : ""}
        <img src="${window.SPAZI_SEED.headerImage}" alt="Comune di San Martino di Venezze" class="a4-header-img" />
        <div class="a4-title">${titleStructure}</div>
        <div class="a4-num-line">
          NUM ${r.NUMAUTORIZZAZIONE}${fac.codeSuffix} DEL ${fmtDateIt(r.DATAAUTORIZZAZIONE)}
        </div>

        <div class="a4-two-cols">
          <div class="a4-boxed-section" style="margin-bottom:0;">
            <div class="a4-section-title">DATI RICHIEDENTE</div>
            <table class="a4-grid">${holderRows}</table>
          </div>

          <div class="a4-boxed-section" style="margin-bottom:0;">
            <div class="a4-section-title">DATI AUTORIZZAZIONE</div>
            <table class="a4-grid">
              <tr><td class="a4-lbl">Richiesta del</td><td>${fmtDateIt(r.DATADOMANDA)} ${r.PROTDOMANDA ? "· Prot. " + esc(r.PROTDOMANDA) : ""}</td></tr>
              <tr><td class="a4-lbl">GIORNI</td><td><strong>${r.GIORNI || 1}</strong> (Utilizzi: ${r.PLURIUTILIZZO || 1})</td></tr>
              <tr><td class="a4-lbl">PERIODO</td><td>dal <strong>${fmtDateIt(r.DAL)}</strong> al <strong>${fmtDateIt(r.AL)}</strong>${(() => {
                const summary = formatRecurrenceBadgeText(r);
                return summary ? `<br><span style="font-size:8.8pt; color:#334155;">Sintesi utilizzi: <strong>${esc(summary)}</strong></span>` : "";
              })()}</td></tr>
              <tr><td class="a4-lbl">ORARIO DALLE</td><td><strong>${esc(r.DAORA || "—")}</strong> ALLE <strong>${esc(r.AORA || "—")}</strong></td></tr>
              <tr><td class="a4-lbl">EVENTO PREVISTO</td><td><strong>${esc(r.RICHIESTA || "—")}</strong></td></tr>
              <tr><td class="a4-lbl">Referente sul luogo</td><td>${esc(r.REFERENTE || r.RICHIEDENTE || "—")} ${r.QUALITA ? "- " + esc(r.QUALITA) : ""}</td></tr>
            </table>
          </div>
        </div>

        <div class="a4-section-title" style="margin-top:8px;">TARIFFA UTILIZZO</div>
        <div class="a4-tariff-bar">
          <div class="a4-tariff-cell"><span>IMPONIBILE</span><strong>${fmtEur(r.IMPONIBILE)}</strong></div>
          <div class="a4-tariff-cell"><span>IVA</span><strong>${fmtEur(r.IVA)}</strong></div>
          <div class="a4-tariff-cell"><span>TOTALE CALCOLATO</span><strong>${fmtEur(r.TARIFFATOT)}</strong></div>
          <div class="a4-tariff-cell"><span>TOTALE DA PAGARE</span><strong>${r.GRATUITO ? "€ 0,00 (Gratuito)" : fmtEur(r.DAPAGARE)}</strong></div>
        </div>

        <div class="a4-section-title">DETTAGLIO RICHIESTE E RELATIVI COSTI (IVA inclusa)</div>
        <table class="a4-cost-table">
          <tbody>
            <tr>
              <td class="a4-lbl">${chk(r.SALA)}COSTO UTILIZZO SALA</td>
              <td style="text-align:right; width:18%;"><strong>${fmtEur(r.COSTOSALA)}</strong></td>
              <td class="a4-lbl" style="width:16%;">giorni</td>
              <td style="text-align:right; width:10%;">${r.GIORNI || 1}</td>
            </tr>
            <tr>
              <td class="a4-lbl">${chk(r.CUCINA)}CUCINA</td>
              <td style="text-align:right;"><strong>${fmtEur(r.COSTOCUCINA)}</strong></td>
              <td class="a4-lbl">giorni</td>
              <td style="text-align:right;">${r.GIORNICUCINA || 0}</td>
            </tr>
            <tr>
              <td class="a4-lbl">${chk(r.PULIZIACUCINA)}PULIZIACUCINA</td>
              <td style="text-align:right;"><strong>${fmtEur(r.COSTOPULIZIACUCINA)}</strong></td>
              <td class="a4-lbl">${chk(r.PULIZIASALA)}PULIZIASALA</td>
              <td style="text-align:right;"><strong>${fmtEur(r.COSTOPULIZIA)}</strong></td>
            </tr>
            <tr>
              <td class="a4-lbl">${chk(r.CAUZIONE)}CAUZIONE</td>
              <td style="text-align:right;"><strong>${fmtEur(r.COSTOCAUZIONE)}</strong></td>
              <td class="a4-lbl">${chk(r.AUDIO)}AUDIO</td>
              <td style="text-align:right;"><strong>${fmtEur(r.COSTOAUDIO)}</strong></td>
            </tr>
          </tbody>
        </table>
      </div>

      <div class="a4-page a4-page-first">
        ${r.ANNULLATO ? `<div class="a4-watermark-cancelled">ANNULLATA</div>` : ""}
        <img src="${window.SPAZI_SEED.headerImage}" alt="Comune di San Martino di Venezze" class="a4-header-img" />
        <div class="a4-pagopa">
          <p style="margin:0 0 6px;">Il soggetto utilizzatore si impegna a versare tempestivamente la somma complessiva comprensiva di IVA, per l'utilizzo dell'impianto nel periodo richiesto, scegliendo una delle seguenti modalità:</p>
          <p style="margin:0 0 6px;">utilizzando il sistema <strong>PAGO PA</strong> disponibile sul sito internet <strong>www.venezze.it</strong> sezione <strong>PAGOPA SAN MARTINO DI VENEZZE</strong> Pagamenti spontanei Anonimi), selezionare Pagamento Spontaneo - DIRITTI VARI con la seguente causale: <strong>“${fac.causalePagoPA}”</strong></p>
          <p style="margin:0 0 4px;"><strong>presso lo sportello comunale - Ufficio Segreteria - Servizi Demografici (solo con POS)</strong></p>
          <p style="margin:0 0 6px;"><strong><u>dall'APP MUNICIPIUM</u></strong> - Servizi Online - Pagamenti Digitali - pagamento spontaneo - Diritti vari.</p>
          <p style="margin:0;">Oppure con l'avviso di pagamento allegato:<br/>
          presso gli <strong>Esercizi Commerciali</strong> autorizzati all'incasso PAGOPA (SISAL, Lottomatica, Banca);<br/>
          presso le <strong>Agenzie del suo Istituto Bancario</strong><br/>
          presso gli <strong>Uffici Postali</strong>.</p>
        </div>

        <div class="a4-section-title" style="margin-top:12px;">NOTE PARTICOLARI</div>
        <div class="a4-notes-line">${noteText}</div>
        ${giuntaNote}

        <div class="a4-clauses" style="margin-top:12px;">
          <p>La presente autorizzazione non permette al titolare altre attività per le quali sono prescritte apposite autorizzazioni ed è accordata:<br/>
          a) senza pregiudizio dei diritti di terzi;<br/>
          b) con l'obbligo di riparare tutti gli eventuali danni derivanti dall'occupazione e di riconsegnare lo spazio assegnato nello stesso stato in cui si trovava al momento della consegna.</p>

          <p>L'Amministrazione Comunale declina ogni responsabilità per danni a cose e persone che si dovessero verificare durante l'effettuazione dell'iniziativa di intrattenimento in questione, responsabilità che si intende a carico del richiedente, come da assunzione di responsabilità pervenuta unitamente alla richiesta di utilizzo dell'impianto.</p>

          <p>La presente autorizzazione è comunque subordinata all'osservanza di tutte le disposizioni in materia di pubblici spettacoli, di igiene e di sicurezza e prevenzione incendi.</p>
        </div>
      </div>

      <div class="a4-page a4-page-last">
        ${r.ANNULLATO ? `<div class="a4-watermark-cancelled">ANNULLATA</div>` : ""}
        <img src="${window.SPAZI_SEED.headerImage}" alt="Comune di San Martino di Venezze" class="a4-header-img" />
        <div class="a4-clauses">
          <p><strong>Ai sensi dell'art. 8 del vigente Regolamento Comunale per l'utilizzo della struttura, è fatto obbligo a ciascun soggetto utilizzatore:</strong></p>
          <ol type="a">
            <li>di individuare un responsabile/referente per l'utilizzo della struttura; in mancanza di tale indicazione, si farà riferimento legale al rappresentante dell'associazione o del soggetto autorizzato all'utilizzo della struttura;</li>
            <li>di garantire la presenza del concessionario o suo delegato responsabile durante il periodo d'uso al fine di garantire l'osservanza del presente Regolamento;</li>
            <li>di comunicare il referente responsabile dell'utilizzo dell'impianto di allarme, al quale verranno comunicate, con obbligo di riservatezza, le modalità di funzionamento del medesimo stabilite dal competente ufficio tecnico;</li>
            <li>di apporre la firma nell'apposito registro presenze, a conferma dell'attività svolta e per eventuali osservazioni;</li>
            <li>di richiedere preventivamente l'assenso ad utilizzare strumentazione e/o attrezzatura non in dotazione della struttura;</li>
            <li>di fare segnalazione immediata all'Amministrazione comunale di eventuali danni riscontrati o provocati;</li>
            <li>di garantire la diminuzione dell'intensità della musica dalle ore 23,00 alle ore 1,00 in modo da non arrecare disturbo alla quiete pubblica;</li>
            <li>di riconsegnare i locali, le attrezzature e gli arredi, al termine dell'utilizzo, nelle medesime condizioni in cui sono stati consegnati ed in perfetto stato, compresa la pulizia con prodotti idonei, presenti nella struttura e forniti dal Comune. Qualora invece la pulizia non venga eseguita, l'utilizzatore è tenuto a corrispondere all'ente la tariffa prevista per le pulizie;</li>
            <li>di occuparsi, al termine dell'utilizzo, dello spegnimento delle apparecchiature elettriche e della chiusura attenta dei vari ingressi, comprese le finestre.</li>
          </ol>

          <p>E' fatto inoltre obbligo a tutti gli utenti di usare tutti gli accorgimenti necessari affinché vengano rispettate scrupolosamente le norme di igiene e decoro, lasciando tutti gli ambienti puliti ed ordinati al termine dell'utilizzo.</p>

          <p>Nel caso in cui il soggetto utilizzi, per la somministrazione di alimenti e bevande, le attrezzature in dotazione alla struttura, è obbligato all'osservanza delle norme vigenti in materia sanitaria, ivi compresa l'attivazione dei necessari procedimenti tramite il portale SUAP.</p>

          <p style="margin-top:8px;"><strong>Al fine di assicurare un corretto e ordinato uso del Centro Polivalente, a norma dell'art. 7 del vigente Regolamento Comunale per l'utilizzo della struttura (Norme di comportamento generale), è tassativamente vietato:</strong></p>
          <ol type="a">
            <li>svolgere attività diverse da quelle consentite e/o autorizzate;</li>
            <li>utilizzare la struttura al di fuori degli orari consentiti e/o autorizzati;</li>
            <li>accedere ed utilizzare la struttura in assenza di specifica autorizzazione;</li>
            <li>detenere le chiavi di accesso della struttura senza regolare autorizzazione, ovvero duplicare le chiavi che vengono fornite al richiedente, pena la sanzione pecuniaria, pari a Euro 200,00, nonchè formale denuncia per appropriazione indebita;</li>
            <li>sub-concedere parzialmente o totalmente a terzi gli spazi avuti in uso;</li>
            <li>spostare le attrezzature di proprietà comunale senza la preventiva autorizzazione dell'Amministrazione Comunale o usare le stesse attrezzature al di fuori della struttura cui sono destinate;</li>
            <li>apportare modifiche ad impianti fissi o mobili o introdurre altri impianti fissi o mobili senza il preventivo consenso dell'amministrazione comunale; eventuali strutture ed impianti autorizzati dovranno essere rimossi al termine della concessione;</li>
            <li>depositare materiale privato nella struttura o in altri locali in assenza di specifica autorizzazione scritta;</li>
            <li>sporcare o imbrattare la struttura e/o le sue pertinenze e/o le relative attrezzature e servizi;</li>
            <li>utilizzare la struttura come sede di associazioni;</li>
            <li>protrarre oltre le ore 1,00 qualsiasi attività musicale o che comunque possa arrecare disturbo alla quiete pubblica;</li>
            <li>somministrare bevande alcoliche ai minorenni, così come previsto dalle vigenti disposizioni in materia.</li>
          </ol>
        </div>

        ${r.ANNULLATO ? `<p style="color:#991239; font-weight:bold; margin-top:6px;">ATTO ANNULLATO in data ${fmtDateIt(r.DATAANNULLATO)} — Motivo: ${esc(r.MOTIVIANNULLATO)}</p>` : ""}

        <div class="a4-sign-row">
          <div>${new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
          <div style="text-align:center;">
            <strong>Firmato</strong><br/>
            <strong>${esc(r.FIRMA || "Dott. Guido Poli")}</strong>
          </div>
        </div>
      </div>
    `;

    document.getElementById("printModalTitle").textContent = "SPAZI COMUNE - SMV";
    document.getElementById("printSheetContent").innerHTML = html;
    document.getElementById("printModal").classList.remove("hidden");
  }

  function printReceipt(tableName, rowId) {
    const fac = FACILITIES[tableName];
    const r = (state.db[tableName] || []).find(x => Number(x.ID) === Number(rowId));
    if (!r) return;
    const recipient = r.ASSOCIAZIONE || r.RICHIEDENTE || "—";

    const html = `
      <img src="${window.SPAZI_SEED.headerImage}" alt="Comune di San Martino di Venezze" class="a4-header-img" />
      <div class="a4-title">RICEVUTA · AUTORIZZAZIONE RILASCIATA</div>
      <div class="a4-num-line">Atto n. ${r.NUMAUTORIZZAZIONE}${fac.codeSuffix} / ${r.ANNOAUTORIZZAZIONE} del ${fmtDateIt(r.DATAAUTORIZZAZIONE)}</div>
      <table class="a4-cost-table" style="margin-top:20px;">
        <tbody>
          <tr><th style="width:35%;">Struttura concessa</th><td><strong>${fac.name}</strong></td></tr>
          <tr><th>Intestatario</th><td><strong>${esc(recipient)}</strong></td></tr>
          <tr><th>Referente / Richiedente</th><td>${esc(r.RICHIEDENTE || "—")}</td></tr>
          <tr><th>Oggetto dell'iniziativa</th><td>${esc(r.RICHIESTA || "—")}</td></tr>
          <tr><th>Periodo autorizzato</th><td>Dal ${fmtDateIt(r.DAL)} al ${fmtDateIt(r.AL)} (${r.DAORA || ""} - ${r.AORA || ""})</td></tr>
          <tr><th>Costo calcolato</th><td>${fmtEur(r.COSTOCALCOLATO)}</td></tr>
          <tr><th>Totale da pagare</th><td><strong>${r.GRATUITO ? "€ 0,00 (Concessione gratuita)" : fmtEur(r.DAPAGARE)}</strong></td></tr>
          <tr><th>Stato pagamento</th><td>${r.GRATUITO ? "Non dovuto" : r.PAGATO ? `Pagato il ${fmtDateIt(r.DATAPAGATO)} (${fmtEur(r.IMPORTOPAGATO || r.DAPAGARE)})` : "Da versare tramite PagoPA"}</td></tr>
        </tbody>
      </table>
      <div class="a4-sign-row" style="margin-top:45px;">
        <div>Data stampa: ${new Date().toLocaleDateString("it-IT")}</div>
        <div style="text-align:center;"><strong>Firmato</strong><br/><strong>${esc(r.FIRMA || "Dott. Guido Poli")}</strong></div>
      </div>
    `;
    document.getElementById("printModalTitle").textContent = "SPAZI COMUNE - SMV";
    document.getElementById("printSheetContent").innerHTML = html;
    document.getElementById("printModal").classList.remove("hidden");
  }

  // --- MODALE GESTIONE TARIFFARI ---
  let editingTariffLines = [];

  function openTariffModal(tariffId) {
    let plan;
    if (tariffId == null) {
      const y = new Date().getFullYear();
      plan = {
        ID: 0,
        _version: 1,
        Struttura: "Forum",
        Anno: y,
        ValidaDal: `${y}-01-01`,
        ValidaAl: `${y}-12-31`,
        Criterio: "Anno di utilizzo",
        Delibera: "",
        Note: "",
        Righe: [
          {
            Codice: "BASE_ENTI",
            Descrizione: "Enti pubblici, associazioni di categoria e terzo settore",
            OrdinariaBreve: 50, OrdinariaGiorno: 100, AgevolataBreve: 25, AgevolataGiorno: 45,
            PrimiGiorniOrdinaria: 0, GiorniSuccessiviOrdinaria: 0, PrimiGiorniAgevolata: 0, GiorniSuccessiviAgevolata: 0,
            MassimoGiorni: 0, Unita: "fascia durata", Note: ""
          }
        ]
      };
    } else {
      const found = state.db.Tariffari.find(p => Number(p.ID) === Number(tariffId));
      if (!found) return;
      plan = JSON.parse(JSON.stringify(found));
    }

    document.getElementById("t_id").value = plan.ID || 0;
    document.getElementById("t_Struttura").value = plan.Struttura;
    document.getElementById("t_Anno").value = plan.Anno;
    document.getElementById("t_ValidaDal").value = plan.ValidaDal;
    document.getElementById("t_ValidaAl").value = plan.ValidaAl;
    document.getElementById("t_Criterio").value = plan.Criterio || "Anno di utilizzo";
    document.getElementById("t_Delibera").value = plan.Delibera || "";
    document.getElementById("t_Note").value = plan.Note || "";
    document.getElementById("tariffModalTitle").textContent = plan.ID
      ? `Tariffario ${plan.Struttura} · Anno ${plan.Anno}`
      : "Nuovo Tariffario Annuale";

    editingTariffLines = plan.Righe || [];
    renderTariffLinesTable();
    document.getElementById("tariffModal").classList.remove("hidden");
  }

  function renderTariffLinesTable() {
    const tbody = document.getElementById("tariffLinesBody");
    tbody.innerHTML = editingTariffLines.map((r, idx) => `
      <tr>
        <td><input type="text" data-idx="${idx}" data-field="Codice" value="${esc(r.Codice)}" /></td>
        <td style="min-width:220px;"><input type="text" data-idx="${idx}" data-field="Descrizione" value="${esc(r.Descrizione)}" /></td>
        <td><input type="number" step="0.01" data-idx="${idx}" data-field="OrdinariaBreve" value="${r.OrdinariaBreve}" /></td>
        <td><input type="number" step="0.01" data-idx="${idx}" data-field="OrdinariaGiorno" value="${r.OrdinariaGiorno}" /></td>
        <td><input type="number" step="0.01" data-idx="${idx}" data-field="AgevolataBreve" value="${r.AgevolataBreve}" /></td>
        <td><input type="number" step="0.01" data-idx="${idx}" data-field="AgevolataGiorno" value="${r.AgevolataGiorno}" /></td>
        <td><input type="number" data-idx="${idx}" data-field="PrimiGiorniOrdinaria" value="${r.PrimiGiorniOrdinaria || 0}" title="Primi giorni scaglione" /></td>
        <td><input type="number" step="0.01" data-idx="${idx}" data-field="GiorniSuccessiviOrdinaria" value="${r.GiorniSuccessiviOrdinaria || 0}" title="Tariffa gg successivi" /></td>
        <td>
          <select data-idx="${idx}" data-field="Unita" style="padding:5px; font-size:11.5px;">
            ${["fascia durata", "scaglioni giorni", "servizio", "cauzione", "coppia utilizzi", "giorno riscaldamento"]
              .map(u => `<option value="${u}" ${r.Unita === u ? "selected" : ""}>${u}</option>`).join("")}
          </select>
        </td>
        <td><button type="button" class="btn btn-sm btn-danger" onclick="window.SpaziApp.removeTariffLine(${idx})">✕</button></td>
      </tr>
    `).join("");

    tbody.querySelectorAll("input, select").forEach(el => {
      el.addEventListener("change", e => {
        const i = Number(e.target.dataset.idx);
        const f = e.target.dataset.field;
        editingTariffLines[i][f] = e.target.type === "number" ? Number(e.target.value) : e.target.value;
      });
    });
  }

  function saveTariffPlan() {
    const id = Number(document.getElementById("t_id").value) || 0;
    const plan = {
      ID: id || nextId(state.db.Tariffari, "ID"),
      _version: 1,
      Struttura: document.getElementById("t_Struttura").value,
      Anno: Number(document.getElementById("t_Anno").value),
      ValidaDal: document.getElementById("t_ValidaDal").value,
      ValidaAl: document.getElementById("t_ValidaAl").value,
      Criterio: document.getElementById("t_Criterio").value,
      Delibera: document.getElementById("t_Delibera").value.trim(),
      Note: document.getElementById("t_Note").value.trim(),
      Righe: editingTariffLines
    };
    if (!plan.Delibera) return alert("Indica gli estremi della Delibera della Giunta Comunale.");
    if (!plan.Righe.length) return alert("Inserisci almeno una voce tariffaria.");

    const idx = state.db.Tariffari.findIndex(x => Number(x.ID) === id && id > 0);
    if (idx >= 0) state.db.Tariffari[idx] = plan;
    else state.db.Tariffari.push(plan);

    saveDatabase("Tariffari");
    document.getElementById("tariffModal").classList.add("hidden");
    renderCurrentView();
    toast(`Tariffario ${plan.Struttura} ${plan.Anno} salvato.`);
  }

  function cloneTariffNextYear(tariffId) {
    const src = state.db.Tariffari.find(p => Number(p.ID) === Number(tariffId));
    if (!src) return;
    const copy = JSON.parse(JSON.stringify(src));
    copy.ID = nextId(state.db.Tariffari, "ID");
    copy.Anno = Number(src.Anno) + 1;
    copy.ValidaDal = `${copy.Anno}-01-01`;
    copy.ValidaAl = `${copy.Anno}-12-31`;
    copy.Delibera = "";
    state.db.Tariffari.push(copy);
    saveDatabase("Nuovo anno tariffario");
    renderCurrentView();
    openTariffModal(copy.ID);
    toast(`Creata bozza tariffario ${copy.Struttura} ${copy.Anno}. Inserisci la nuova Delibera G.C.`);
  }

  // --- EXPORT / MERGE JSON & CSV ---
  function exportFullJson() {
    const blob = new Blob([JSON.stringify(state.db, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const stamp = new Date().toISOString().slice(0, 10);
    a.href = url;
    a.download = `SpaziComune-Archivio-${stamp}.json`;
    a.click();
    URL.revokeObjectURL(url);
    toast("Archivio JSON esportato.");
  }

  function triggerJsonImport(mergeMode = true) {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".json,application/json";
    input.onchange = e => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = ev => {
        try {
          const incoming = JSON.parse(ev.target.result);
          if (!incoming.Prenotazioni || !incoming.Tariffari) {
            throw new Error("Il file selezionato non è un archivio Spazi Comune valido.");
          }
          if (!mergeMode) {
            state.db = incoming;
          } else {
            // Merge intelligente per chiave primaria (ID / IDANAG) mantenendo _version più alta
            if (!Array.isArray(state.db.BlocchiCalendario)) state.db.BlocchiCalendario = [];
    ["Prenotazioni", "Prenotazioni_CASA", "Prenotazioni_SALA", "Associazioni", "Tariffari", "BlocchiCalendario"].forEach(tbl => {
              const map = new Map((state.db[tbl] || []).map(item => [Number(item.ID), item]));
              (incoming[tbl] || []).forEach(inc => {
                const id = Number(inc.ID);
                const cur = map.get(id);
                if (!cur || (Number(inc._version) || 1) >= (Number(cur._version) || 1)) {
                  map.set(id, inc);
                }
              });
              state.db[tbl] = Array.from(map.values());
            });
            const pMap = new Map((state.db.Anagrafica || []).map(item => [Number(item.IDANAG), item]));
            (incoming.Anagrafica || []).forEach(inc => pMap.set(Number(inc.IDANAG), inc));
            state.db.Anagrafica = Array.from(pMap.values());
          }
          saveDatabase("Sincronizzato");
          renderCurrentView();
          toast("Archivio unito e aggiornato con successo!");
        } catch (err) {
          alert("Errore durante l'importazione: " + err.message);
        }
      };
      reader.readAsText(file);
    };
    input.click();
  }

  function exportCsvReport() {
    const headers = ["Struttura", "Numero", "Anno", "DataAutorizzazione", "Richiedente", "Associazione", "Evento", "Dal", "Al", "Calcolato", "DaPagare", "Gratuito", "Pagato", "Annullato"];
    const rows = ["Prenotazioni", "Prenotazioni_CASA", "Prenotazioni_SALA"].flatMap(t =>
      (state.db[t] || []).filter(r => !r._deleted).map(r => [
        FACILITIES[t].shortName,
        r.NUMAUTORIZZAZIONE || "",
        r.ANNOAUTORIZZAZIONE || "",
        r.DATAAUTORIZZAZIONE || "",
        r.RICHIEDENTE || "",
        r.ASSOCIAZIONE || "",
        r.RICHIESTA || "",
        r.DAL || "",
        r.AL || "",
        r.COSTOCALCOLATO || 0,
        r.DAPAGARE || 0,
        r.GRATUITO ? "SI" : "NO",
        r.PAGATO ? "SI" : "NO",
        r.ANNULLATO ? "SI" : "NO"
      ])
    );
    const csv = [headers, ...rows].map(line => line.map(v => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Registro-Autorizzazioni-Sale-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    toast("File CSV scaricato.");
  }


  // --- GESTIONE CARTELLA PREDEFINITA E FILE UNICO CONDIVISO (IndexedDB + File System Access API) ---
  const FS_DB_NAME = "spazi_comune_fs_handles_v1";
  const FS_STORE_NAME = "handles";
  const SETTINGS_KEY = "spazi_comune_settings_v1";

  let fsState = {
    dirHandle: null,
    fileHandle: null,
    linkedLabel: "",
    hasUnsavedChanges: false
  };

  function getArchiveSettings() {
    try {
      const raw = localStorage.getItem(SETTINGS_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        return {
          fileName: (parsed.fileName || "archivio-spazi.json").trim() || "archivio-spazi.json",
          folderHint: parsed.folderHint || "",
          folderPath: (parsed.folderPath || "").trim()
        };
      }
    } catch {}
    return { fileName: "archivio-spazi.json", folderHint: "", folderPath: "" };
  }

  function saveArchiveSettings(settings) {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  }

  function openHandleStore() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return resolve(null);
      const req = indexedDB.open(FS_DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(FS_STORE_NAME)) {
          db.createObjectStore(FS_STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    });
  }

  async function idbSetHandle(key, handle) {
    const db = await openHandleStore();
    if (!db) return;
    return new Promise(resolve => {
      const tx = db.transaction(FS_STORE_NAME, "readwrite");
      tx.objectStore(FS_STORE_NAME).put(handle, key);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    });
  }

  async function idbGetHandle(key) {
    const db = await openHandleStore();
    if (!db) return null;
    return new Promise(resolve => {
      const tx = db.transaction(FS_STORE_NAME, "readonly");
      const req = tx.objectStore(FS_STORE_NAME).get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => resolve(null);
    });
  }

  async function verifyPermission(handle, readWrite = true) {
    if (!handle) return false;
    const opts = { mode: readWrite ? "readwrite" : "read" };
    if ((await handle.queryPermission(opts)) === "granted") return true;
    if ((await handle.requestPermission(opts)) === "granted") return true;
    return false;
  }

  function updateArchiveBanner() {
    const banner = document.getElementById("archiveSyncBanner");
    const titleEl = document.getElementById("archiveBannerTitle");
    const subEl = document.getElementById("archiveBannerSub");
    const dirtyBadge = document.getElementById("unsavedDirtyBadge");
    if (!banner || !titleEl || !subEl) return;

    const settings = getArchiveSettings();
    const isLinked = Boolean(fsState.fileHandle || fsState.dirHandle);
    const pathInfo = settings.folderPath ? ` · Percorso: ${settings.folderPath}` : "";

    banner.classList.toggle("is-linked", isLinked && !fsState.hasUnsavedChanges);
    banner.classList.toggle("is-dirty", fsState.hasUnsavedChanges);
    if (dirtyBadge) dirtyBadge.classList.toggle("hidden", !fsState.hasUnsavedChanges);

    if (fsState.dirHandle) {
      titleEl.textContent = `Cartella collegata: ${fsState.dirHandle.name} (${settings.fileName})${pathInfo}`;
      subEl.textContent = fsState.hasUnsavedChanges
        ? `Hai apportato modifiche: premi "Salva e Chiudi" per aggiornarle in ${fsState.dirHandle.name}/${settings.fileName}.`
        : `Archivio sincronizzato con la cartella "${fsState.dirHandle.name}".`;
    } else if (fsState.fileHandle) {
      titleEl.textContent = `File condiviso collegato: ${fsState.fileHandle.name}${pathInfo}`;
      subEl.textContent = fsState.hasUnsavedChanges
        ? `Hai apportato modifiche: premi "Salva e Chiudi" per sovrascrivere ${fsState.fileHandle.name}.`
        : `Archivio pronto. Ogni modifica verrà salvata direttamente su ${fsState.fileHandle.name}.`;
    } else {
      titleEl.textContent = `Archivio condiviso (${settings.fileName}) non ancora aperto in questa sessione${pathInfo}`;
      subEl.textContent = `Premi "Apri Archivio" per caricare e collegare ${settings.fileName} (oppure verifica il percorso in Impostazioni Cartella & File).`;
    }
  }

  function mergeIncomingArchive(incoming) {
    if (!incoming || !incoming.Prenotazioni || !incoming.Tariffari) {
      throw new Error("Il file selezionato non è un archivio Spazi Comune valido.");
    }
    ["Prenotazioni", "Prenotazioni_CASA", "Prenotazioni_SALA", "Associazioni", "Tariffari"].forEach(tbl => {
      const map = new Map((state.db[tbl] || []).map(item => [Number(item.ID), item]));
      (incoming[tbl] || []).forEach(inc => {
        const id = Number(inc.ID);
        const cur = map.get(id);
        if (!cur || (Number(inc._version) || 1) >= (Number(cur._version) || 1)) {
          map.set(id, inc);
        }
      });
      state.db[tbl] = Array.from(map.values());
    });
    const pMap = new Map((state.db.Anagrafica || []).map(item => [Number(item.IDANAG), item]));
    (incoming.Anagrafica || []).forEach(inc => pMap.set(Number(inc.IDANAG), inc));
    state.db.Anagrafica = Array.from(pMap.values());
  }

  async function selectDefaultArchiveFolder() {
    if (!window.showDirectoryPicker) {
      alert("Il browser in uso non supporta la selezione diretta della cartella. Usa Chrome o Edge su PC, oppure usa 'Apri Archivio'.");
      return;
    }
    try {
      const dirHandle = await window.showDirectoryPicker({ mode: "readwrite" });
      fsState.dirHandle = dirHandle;
      fsState.fileHandle = null;
      await idbSetHandle("defaultDirHandle", dirHandle);
      await idbSetHandle("defaultFileHandle", null);

      const settings = getArchiveSettings();
      settings.folderHint = dirHandle.name;
      saveArchiveSettings(settings);

      // Se il file archivio-spazi.json esiste già nella cartella, lo carica e lo unisce automaticamente
      try {
        const fh = await dirHandle.getFileHandle(settings.fileName, { create: false });
        const file = await fh.getFile();
        const text = await file.text();
        if (text.trim()) {
          mergeIncomingArchive(JSON.parse(text));
          saveDatabase("Allineato da cartella", false);
          toast(`Cartella "${dirHandle.name}" collegata e archivio "${settings.fileName}" caricato!`);
        }
      } catch {
        toast(`Cartella "${dirHandle.name}" impostata. Il file "${settings.fileName}" verrà creato al primo salvataggio.`);
      }

      updateArchiveBanner();
      renderCurrentView();
    } catch (err) {
      if (!err || err.name !== "AbortError") {
        alert("Impossibile collegare la cartella: " + (err?.message || err));
      }
    }
  }

  async function openSharedArchiveFlow() {
    const settings = getArchiveSettings();
    try {
      // 1. Se c'è una cartella predefinita già salvata, prova a leggere direttamente da lì
      if (fsState.dirHandle) {
        const ok = await verifyPermission(fsState.dirHandle, true);
        if (ok) {
          try {
            const fh = await fsState.dirHandle.getFileHandle(settings.fileName, { create: false });
            const file = await fh.getFile();
            const text = await file.text();
            if (text.trim()) {
              mergeIncomingArchive(JSON.parse(text));
              saveDatabase("Archivio aggiornato", false);
              fsState.hasUnsavedChanges = false;
              updateArchiveBanner();
              renderCurrentView();
              toast(`Archivio "${settings.fileName}" caricato dalla cartella "${fsState.dirHandle.name}"!`);
              return;
            }
          } catch {
            // Se non esiste ancora nella cartella, avvisa
            toast(`File "${settings.fileName}" non ancora presente in "${fsState.dirHandle.name}". Verrà creato al salvataggio.`);
            updateArchiveBanner();
            return;
          }
        }
      }

      // 2. Se c'è un fileHandle già memorizzato, chiedi permesso e ricaricalo
      if (fsState.fileHandle) {
        const ok = await verifyPermission(fsState.fileHandle, true);
        if (ok) {
          const file = await fsState.fileHandle.getFile();
          const text = await file.text();
          if (text.trim()) {
            mergeIncomingArchive(JSON.parse(text));
            saveDatabase("Archivio aggiornato", false);
            fsState.hasUnsavedChanges = false;
            updateArchiveBanner();
            renderCurrentView();
            toast(`Archivio "${fsState.fileHandle.name}" ricaricato e allineato!`);
            return;
          }
        }
      }

      // 3. Altrimenti apri il selettore file standard (File System Access API o fallback <input type="file">)
      if (typeof window.showOpenFilePicker === "function") {
        const [fh] = await window.showOpenFilePicker({
          multiple: false,
          types: [{
            description: "Archivio JSON Spazi Comune",
            accept: { "application/json": [".json"] }
          }]
        });
        fsState.fileHandle = fh;
        await idbSetHandle("defaultFileHandle", fh);
        const file = await fh.getFile();
        const text = await file.text();
        if (text.trim()) {
          mergeIncomingArchive(JSON.parse(text));
        }
        saveDatabase("Archivio collegato", false);
        fsState.hasUnsavedChanges = false;
        updateArchiveBanner();
        renderCurrentView();
        toast(`Archivio "${fh.name}" aperto e allineato!`);
      } else {
        triggerJsonImport(true);
      }
    } catch (err) {
      if (!err || err.name !== "AbortError") {
        triggerJsonImport(true);
      }
    }
  }

  async function saveAndCloseSharedArchive() {
    saveDatabase("Salvataggio archivio", false);
    const settings = getArchiveSettings();
    const jsonPayload = JSON.stringify(state.db, null, 2);

    try {
      // 1. Se è configurata una cartella predefinita, scrivi direttamente il file configurato (`settings.fileName`) lì dentro
      if (fsState.dirHandle) {
        const ok = await verifyPermission(fsState.dirHandle, true);
        if (ok) {
          const targetName = settings.fileName || "archivio-spazi.json";
          const fh = await fsState.dirHandle.getFileHandle(targetName, { create: true });
          const writable = await fh.createWritable();
          await writable.write(jsonPayload);
          await writable.close();
          fsState.fileHandle = fh;
          await idbSetHandle("defaultFileHandle", fh);
          fsState.hasUnsavedChanges = false;
          updateArchiveBanner();
          toast(`Salvato direttamente in "${fsState.dirHandle.name}/${targetName}".`);
          return;
        }
      }

      // 2. Se c'è un file condiviso collegato in questa sessione, sovrascrivilo direttamente
      if (fsState.fileHandle) {
        const ok = await verifyPermission(fsState.fileHandle, true);
        if (ok) {
          const writable = await fsState.fileHandle.createWritable();
          await writable.write(jsonPayload);
          await writable.close();
          const cur = getArchiveSettings();
          if (fsState.fileHandle.name && cur.fileName !== fsState.fileHandle.name) {
            cur.fileName = fsState.fileHandle.name;
            saveArchiveSettings(cur);
          }
          fsState.hasUnsavedChanges = false;
          updateArchiveBanner();
          toast(`Salvato direttamente su "${fsState.fileHandle.name}".`);
          return;
        }
      }

      // 3. Prima volta senza cartella/file collegato: chiedi dove salvare `archivio-spazi.json` e ricordalo
      if (typeof window.showSaveFilePicker === "function") {
        const fh = await window.showSaveFilePicker({
          suggestedName: settings.fileName,
          types: [{
            description: "Archivio JSON Spazi Comune",
            accept: { "application/json": [".json"] }
          }]
        });
        fsState.fileHandle = fh;
        await idbSetHandle("defaultFileHandle", fh);
        const writable = await fh.createWritable();
        await writable.write(jsonPayload);
        await writable.close();
        fsState.hasUnsavedChanges = false;
        updateArchiveBanner();
        toast(`Archivio salvato in "${fh.name}" e collegato per i prossimi salvataggi.`);
        return;
      }

      // 4. Fallback per browser che non supportano File System Access API
      const blob = new Blob([jsonPayload], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = settings.fileName;
      a.click();
      URL.revokeObjectURL(url);
      fsState.hasUnsavedChanges = false;
      updateArchiveBanner();
      toast(`File "${settings.fileName}" scaricato.`);
    } catch (err) {
      if (!err || err.name !== "AbortError") {
        const blob = new Blob([jsonPayload], { type: "application/json" });
        const url = URL.createObjectURL(blob);
        const a = document.createElement("a");
        a.href = url;
        a.download = settings.fileName;
        a.click();
        URL.revokeObjectURL(url);
        fsState.hasUnsavedChanges = false;
        updateArchiveBanner();
        toast(`File "${settings.fileName}" esportato.`);
      }
    }
  }

  // --- EVENT LISTENERS GLOBALI ---
  function bindEvents() {

    document.querySelectorAll(".nav-item").forEach(btn => {
      btn.addEventListener("click", () => setView(btn.dataset.view));
    });
    bindClick("mobileMenuBtn", () => {
      document.getElementById("sidebar").classList.toggle("open");
    });

    const opInput = document.getElementById("operatorName");
    opInput.value = localStorage.getItem(OPERATOR_KEY) || "";
    opInput.addEventListener("change", () => localStorage.setItem(OPERATOR_KEY, opInput.value.trim()));

    bindClick("btnNewMain", () => {
      const mapViewToTable = { forum: "Prenotazioni", casa: "Prenotazioni_CASA", sala: "Prenotazioni_SALA" };
      openPracticeModal(mapViewToTable[state.currentView] || "Prenotazioni", null);
    });
    const btnOpenArch = document.getElementById("btnOpenSharedArchive");
    if (btnOpenArch) btnOpenArch.addEventListener("click", openSharedArchiveFlow);
    const btnBannerOpen = document.getElementById("btnBannerOpenArchive");
    if (btnBannerOpen) btnBannerOpen.addEventListener("click", openSharedArchiveFlow);

    const btnSaveArch = document.getElementById("btnSaveAndCloseArchive");
    if (btnSaveArch) btnSaveArch.addEventListener("click", saveAndCloseSharedArchive);
    const btnBannerSave = document.getElementById("btnBannerSaveArchive");
    if (btnBannerSave) btnBannerSave.addEventListener("click", saveAndCloseSharedArchive);

    // Tabs modale pratica
    document.querySelectorAll("#practiceTabs .tab-btn").forEach(btn => {
      btn.addEventListener("click", () => {
        document.querySelectorAll("#practiceTabs .tab-btn").forEach(b => b.classList.remove("active"));
        document.querySelectorAll("#practiceForm .tab-pane").forEach(p => p.classList.remove("active"));
        btn.classList.add("active");
        document.getElementById(btn.dataset.tab).classList.add("active");
      });
    });

    document.getElementById("f_is_privato").addEventListener("change", () => toggleSubjectTypeUI(true));
    document.getElementById("f_is_associazione").addEventListener("change", () => toggleSubjectTypeUI(false));

    document.getElementById("f_STRUTTURA_SELECT").addEventListener("change", e => {
      const tbl = e.target.value;
      updateFacilitySpecificFields(tbl);
      populateTariffCategoryDropdown(tbl, readPracticeForm().row);
    });

    // Autocompilazione da anagrafiche
    document.getElementById("f_pick_person").addEventListener("change", e => {
      const p = state.db.Anagrafica.find(x => String(x.IDANAG) === e.target.value);
      if (!p) return;
      document.getElementById("f_RICHIEDENTE").value = p.COGNOME || "";
      document.getElementById("f_CFRICHIEDENTE").value = p.CFPERSONA || "";
      document.getElementById("f_INDIRIZZOPERSONA").value = p.INDIRIZZOPERSONA || "";
      document.getElementById("f_RESIDENZA").value = p.CITTAPERSONA || "";
      document.getElementById("f_CELLULARE").value = p.CELLULARE || "";
      document.getElementById("f_MAILPRIVATO").value = p.MAILPRIVATO || "";
      document.getElementById("f_LOCALE").checked =
        String(p.CITTAPERSONA || "").trim().toUpperCase() === "SAN MARTINO DI VENEZZE";
    });

    document.getElementById("f_pick_assoc").addEventListener("change", e => {
      const a = state.db.Associazioni.find(x => String(x.ID) === e.target.value);
      if (!a) return;
      document.getElementById("f_ASSOCIAZIONE").value = a.DENOMINAZIONE || "";
      document.getElementById("f_QUALITA").value = a.QUALITA || "Presidente";
      document.getElementById("f_INDIRIZZOASSOCIAZIONE").value = a.INDIRIZZOASSOCIAZIONE || "";
      document.getElementById("f_SEDE").value = a.CITTAASSOCIAZIONE || "";
      document.getElementById("f_MAIL_ASSOC").value = a.MAIL || "";
      document.getElementById("f_CF").value = a.CF || "";
      document.getElementById("f_PIVA").value = a.PIVA || "";
      document.getElementById("f_TELEFONO_ASSOC").value = a.TELEFONO || "";
      document.getElementById("f_RICHIEDENTE").value = a.COGNOME || "";
      document.getElementById("f_CFRICHIEDENTE").value = a.CFPERSONA || "";
      document.getElementById("f_LOCALE").checked =
        String(a.CITTAASSOCIAZIONE || "").trim().toUpperCase() === "SAN MARTINO DI VENEZZE";
    });

    // Salvataggio rapido in anagrafica dal form
    bindClick("btnSavePersonToRegistry", () => {
      const name = document.getElementById("f_RICHIEDENTE").value.trim();
      if (!name) return alert("Inserisci prima Cognome e Nome.");
      state.db.Anagrafica.push({
        IDANAG: nextId(state.db.Anagrafica, "IDANAG"),
        COGNOME: name,
        CFPERSONA: document.getElementById("f_CFRICHIEDENTE").value.trim().toUpperCase(),
        INDIRIZZOPERSONA: document.getElementById("f_INDIRIZZOPERSONA").value.trim(),
        CITTAPERSONA: document.getElementById("f_RESIDENZA").value.trim(),
        CELLULARE: document.getElementById("f_CELLULARE").value.trim(),
        MAILPRIVATO: document.getElementById("f_MAILPRIVATO").value.trim()
      });
      saveDatabase("Persona salvata");
      toast("Persona aggiunta in Anagrafica.");
    });

    bindClick("btnSaveAssocToRegistry", () => {
      const denom = document.getElementById("f_ASSOCIAZIONE").value.trim();
      if (!denom) return alert("Inserisci prima la denominazione dell'associazione.");
      state.db.Associazioni.push({
        ID: nextId(state.db.Associazioni, "ID"),
        DENOMINAZIONE: denom,
        QUALITA: document.getElementById("f_QUALITA").value.trim(),
        INDIRIZZOASSOCIAZIONE: document.getElementById("f_INDIRIZZOASSOCIAZIONE").value.trim(),
        CITTAASSOCIAZIONE: document.getElementById("f_SEDE").value.trim(),
        MAIL: document.getElementById("f_MAIL_ASSOC").value.trim(),
        CF: document.getElementById("f_CF").value.trim().toUpperCase(),
        PIVA: document.getElementById("f_PIVA").value.trim(),
        TELEFONO: document.getElementById("f_TELEFONO_ASSOC").value.trim(),
        COGNOME: document.getElementById("f_RICHIEDENTE").value.trim(),
        CFPERSONA: document.getElementById("f_CFRICHIEDENTE").value.trim().toUpperCase()
      });
      saveDatabase("Associazione salvata");
      toast("Associazione aggiunta in Anagrafica.");
    });

    // Calcolo automatico giorni dalle date DAL - AL (o date specifiche)
    const recalcDays = () => {
      const isSpec = document.getElementById("f_RICORRENZA") && document.getElementById("f_RICORRENZA").value === "DATE_SPECIFICHE";
      if (isSpec) {
        updatePracticeRecurrenceUI(false);
        return;
      }
      const d1 = document.getElementById("f_DAL").value;
      const d2 = document.getElementById("f_AL").value;
      if (d1 && d2 && d2 >= d1) {
        const diff = Math.round((new Date(d2) - new Date(d1)) / 86400000) + 1;
        document.getElementById("f_GIORNI").value = diff;
      }
    };
    document.getElementById("f_DAL").addEventListener("change", recalcDays);
    document.getElementById("f_AL").addEventListener("change", recalcDays);
    const fRicSel = document.getElementById("f_RICORRENZA");
    if (fRicSel) {
      fRicSel.addEventListener("change", () => {
        if (fRicSel.value === "DATE_SPECIFICHE") {
          updatePracticeRecurrenceUI(true);
        } else {
          updatePracticeRecurrenceUI(false);
          recalcDays();
        }
      });
    }

    bindClick("btnAddSpecificDateRow", () => {
      const baseDal = document.getElementById("f_DAL").value || new Date().toISOString().slice(0, 10);
      const baseDa = document.getElementById("f_DAORA").value || "09:00";
      const baseA = document.getElementById("f_AORA").value || "12:00";
      const isFull = document.getElementById("f_COMPLETO").checked;
      editingSpecificSessions.push({
        data: baseDal,
        daOra: baseDa,
        aOra: baseA,
        fascia: isFull ? "giorno" : "breve"
      });
      renderSpecificSessionsTable(true);
    });

    bindClick("btnGenerateWeeklySessions", () => {
      const dal = document.getElementById("f_DAL").value;
      const al = document.getElementById("f_AL").value || dal;
      const dows = Array.from(document.querySelectorAll('input[name="f_dow"]:checked')).map(cb => Number(cb.value));
      if (!dal || !al || al < dal) return alert("Imposta prima un intervallo valido 'Dal giorno' → 'Al giorno'.");
      if (!dows.length) return alert("Spunta almeno un giorno della settimana (Lun–Dom) da generare.");

      const baseDa = document.getElementById("f_DAORA").value || "09:00";
      const baseA = document.getElementById("f_AORA").value || "12:00";
      const isFull = document.getElementById("f_COMPLETO").checked;

      const [sy, sm, sd] = dal.split("-").map(Number);
      const [ey, em, ed] = al.split("-").map(Number);
      let cur = new Date(sy, sm - 1, sd);
      const last = new Date(ey, em - 1, ed);
      const allowed = new Set(dows);
      const existingByDate = new Map(editingSpecificSessions.map(s => [toIsoDateInput(s.data), s]));
      let added = 0;
      let guard = 0;
      while (cur <= last && guard < 4000) {
        if (allowed.has(cur.getDay())) {
          const iso = `${cur.getFullYear()}-${String(cur.getMonth() + 1).padStart(2, "0")}-${String(cur.getDate()).padStart(2, "0")}`;
          if (!existingByDate.has(iso)) {
            existingByDate.set(iso, {
              data: iso,
              daOra: baseDa,
              aOra: baseA,
              fascia: isFull ? "giorno" : "breve"
            });
            added++;
          }
        }
        cur.setDate(cur.getDate() + 1);
        guard++;
      }
      editingSpecificSessions = Array.from(existingByDate.values());
      renderSpecificSessionsTable(true);
      toast(`Generate ${added} date (totale ${editingSpecificSessions.length} date in elenco).`);
    });

    bindClick("btnApplyBatchDowTime", () => {
      if (!editingSpecificSessions.length) return alert("Genera o aggiungi prima le date nell'elenco.");
      const targetDow = Number(document.getElementById("f_batch_dow").value);
      const newDa = document.getElementById("f_batch_daora").value;
      const newA = document.getElementById("f_batch_aora").value;
      let updated = 0;
      editingSpecificSessions.forEach(s => {
        const iso = toIsoDateInput(s.data);
        if (!iso) return;
        const [yy, mm, dd] = iso.split("-").map(Number);
        if (new Date(yy, mm - 1, dd).getDay() === targetDow) {
          if (newDa) s.daOra = newDa;
          if (newA) s.aOra = newA;
          updated++;
        }
      });
      renderSpecificSessionsTable(false);
      toast(updated > 0 ? `Aggiornato orario su ${updated} date.` : "Nessuna data corrispondente al giorno selezionato.");
    });

    // Ricalcolo importi live
    bindClick("btnRecalcTariff", calculateTariffIntoForm);
    ["f_COSTOSALA", "f_COSTOPULIZIA", "f_COSTOCUCINA", "f_COSTOPULIZIACUCINA", "f_COSTOAUDIO", "f_COSTOCAUZIONE", "f_GRATUITO", "f_RETTIFICAGIUNTA", "f_IMPORTODELIBERATO", "f_ANNULLATO"]
      .forEach(id => document.getElementById(id).addEventListener("input", refreshTotalsDisplay));

    bindClick("closePracticeModal", () => document.getElementById("practiceModal").classList.add("hidden"));
    bindClick("btnCancelPractice", () => document.getElementById("practiceModal").classList.add("hidden"));
    bindClick("btnSaveDraft", () => savePractice(false));
    bindClick("btnSaveAndIssue", () => savePractice(true));

    bindClick("btnPrintAuthFromModal", () => {
      const { tableName, row } = readPracticeForm();
      if (row.ID) printAuthorization(tableName, row.ID);
    });


    // Modale tariffari
    bindClick("closeTariffModal", () => document.getElementById("tariffModal").classList.add("hidden"));
    bindClick("btnCancelTariff", () => document.getElementById("tariffModal").classList.add("hidden"));
    bindClick("btnSaveTariff", saveTariffPlan);
    bindClick("btnAddTariffRow", () => {
      editingTariffLines.push({
        Codice: "VOCE_" + (editingTariffLines.length + 1),
        Descrizione: "Nuova voce tariffaria",
        OrdinariaBreve: 0, OrdinariaGiorno: 0, AgevolataBreve: 0, AgevolataGiorno: 0,
        PrimiGiorniOrdinaria: 0, GiorniSuccessiviOrdinaria: 0, PrimiGiorniAgevolata: 0, GiorniSuccessiviAgevolata: 0,
        MassimoGiorni: 0, Unita: "fascia durata", Note: ""
      });
      renderTariffLinesTable();
    });


    // Modale Anagrafica Form & Dettaglio
    bindClick("closeRegistryFormModal", () => document.getElementById("registryFormModal").classList.add("hidden"));
    bindClick("btnCancelRegistryForm", () => document.getElementById("registryFormModal").classList.add("hidden"));
    bindClick("btnSaveRegistryForm", saveRegistryFormModal);

    bindClick("closeRegistryDetailModal", () => document.getElementById("registryDetailModal").classList.add("hidden"));
    bindClick("btnCloseRegDetailFooter", () => document.getElementById("registryDetailModal").classList.add("hidden"));
    bindClick("btnEditRegistryFromDetail", () => {
      if (!activeDetailContext.tableName || activeDetailContext.id == null) return;
      document.getElementById("registryDetailModal").classList.add("hidden");
      openRegistryFormModal(activeDetailContext.tableName, activeDetailContext.id);
    });
    bindClick("btnNewAuthFromDetail", () => {
      if (!activeDetailContext.tableName || activeDetailContext.id == null) return;
      startNewAuthorizationFromSubject(activeDetailContext.tableName, activeDetailContext.id);
    });

    const attInput = document.getElementById("f_attachments_input");
    if (attInput) {
      attInput.addEventListener("change", e => {
        handleAttachmentsUpload(e.target.files);
        e.target.value = "";
      });
    }



    const btnOpenPriv = document.getElementById("btnOpenPagoPaPrivacy");
    if (btnOpenPriv) btnOpenPriv.addEventListener("click", () => window.open(PAGOPA_PRIVACY_URL, "_blank", "noopener"));

    const btnPrepData = document.getElementById("btnPreparePagoPaData");
    if (btnPrepData) btnPrepData.addEventListener("click", preparePagoPaDataOnly);

    const btnOpenForm = document.getElementById("btnOpenPagoPaForm");
    if (btnOpenForm) {
      btnOpenForm.addEventListener("click", ev => {
        ev.preventDefault();
        window.open("https://www.cittadinodigitale.it/apspagopa/Payment/PagamentiAnonimiTipoPagamento", "_blank", "noopener,noreferrer");
      });
    }

    const btnCopyBmUrl = document.getElementById("btnCopyUniversalBookmarklet");
    if (btnCopyBmUrl) {
      btnCopyBmUrl.addEventListener("click", async () => {
        try {
          await navigator.clipboard.writeText(UNIVERSAL_PAGOPA_BOOKMARKLET);
          toast("URL del preferito fisso copiato! Creane uno nella barra dei preferiti e incolla come URL.");
        } catch {
          prompt("Copia questo URL e incollalo come indirizzo del preferito nella barra:", UNIVERSAL_PAGOPA_BOOKMARKLET);
        }
      });
    }


    bindClick("viewContainer", ev => {
      const blockBtn = ev.target.closest("button[data-block-id]");
      if (blockBtn) {
        openCalBlockModal(Number(blockBtn.dataset.blockId));
        return;
      }
      const calBtn = ev.target.closest("button[data-cal-table]");
      if (calBtn) {
        openCalendarBookingDetail(calBtn.dataset.calTable, Number(calBtn.dataset.calId));
      }
    });

    const closeBlockModal = () => document.getElementById("calBlockModal").classList.add("hidden");
    bindClick("closeCalBlockModal", closeBlockModal);
    bindClick("btnCancelCalBlock", closeBlockModal);
    bindClick("btnSaveCalBlock", saveCalBlockModal);
    const selRic = document.getElementById("cb_ricorrenza");
    if (selRic) selRic.addEventListener("change", updateCalBlockRecurrenceUI);
    const cbDalEl = document.getElementById("cb_dal");
    const cbAlEl = document.getElementById("cb_al");
    if (cbDalEl) cbDalEl.addEventListener("change", updateCalBlockRecurrenceUI);
    if (cbAlEl) cbAlEl.addEventListener("change", updateCalBlockRecurrenceUI);
    document.querySelectorAll('input[name="cb_dow"]').forEach(cb => {
      cb.addEventListener("change", updateCalBlockRecurrenceUI);
    });

    const closeCalModal = () => document.getElementById("calendarBookingModal").classList.add("hidden");
    const btnCloseCal1 = document.getElementById("closeCalendarBookingModal");
    const btnCloseCal2 = document.getElementById("btnCloseCalModalFooter");
    if (btnCloseCal1) btnCloseCal1.addEventListener("click", closeCalModal);
    if (btnCloseCal2) btnCloseCal2.addEventListener("click", closeCalModal);

    const btnCalEdit = document.getElementById("btnCalEditPractice");
    if (btnCalEdit) {
      btnCalEdit.addEventListener("click", () => {
        if (!activeCalendarPractice) return;
        closeCalModal();
        openPracticeModal(activeCalendarPractice.table, activeCalendarPractice.id);
      });
    }

    const btnCalPrint = document.getElementById("btnCalPrintAuth");
    if (btnCalPrint) {
      btnCalPrint.addEventListener("click", () => {
        if (!activeCalendarPractice) return;
        closeCalModal();
        printAuthorization(activeCalendarPractice.table, activeCalendarPractice.id);
      });
    }


    const btnClosePay1 = document.getElementById("closePaymentReminderModal");
    const btnClosePay2 = document.getElementById("btnCancelPaymentModal");
    const closePayModal = () => document.getElementById("paymentReminderModal").classList.add("hidden");
    if (btnClosePay1) btnClosePay1.addEventListener("click", closePayModal);
    if (btnClosePay2) btnClosePay2.addEventListener("click", closePayModal);

    const btnAddSol = document.getElementById("btnAddReminderRow");
    if (btnAddSol) {
      btnAddSol.addEventListener("click", () => {
        const d = document.getElementById("sol_DATA").value;
        const prot = document.getElementById("sol_PROT").value.trim();
        const mod = document.getElementById("sol_MODALITA").value;
        if (!d) return alert("Inserisci la data del sollecito.");
        activePaymentContext.reminders.push({ data: d, prot, modalita: mod });
        document.getElementById("sol_PROT").value = "";
        renderPaymentRemindersTable();
      });
    }

    const btnSavePay = document.getElementById("btnSavePaymentAndReminders");
    if (btnSavePay) btnSavePay.addEventListener("click", savePaymentAndRemindersModal);


    bindClick("viewContainer", ev => {
      const regBtn = ev.target.closest("button[data-reg-table]");
      if (regBtn) {
        openRegistryFormModal(regBtn.dataset.regTable, null);
      }
    });


    const closeAuditM = () => document.getElementById("draftsAuditModal").classList.add("hidden");
    bindClick("closeDraftsAuditModal", closeAuditM);
    bindClick("btnCloseDraftsAuditFooter", closeAuditM);

    // Modale stampa
    bindClick("closePrintModal", () => document.getElementById("printModal").classList.add("hidden"));

    document.querySelectorAll(".modal-backdrop").forEach(backdrop => {
      backdrop.addEventListener("click", ev => {
        if (ev.target === backdrop) {
          backdrop.classList.add("hidden");
        }
      });
    });

    document.addEventListener("keydown", ev => {
      if (ev.key === "Escape") {
        document.querySelectorAll(".modal-backdrop:not(.hidden)").forEach(m => m.classList.add("hidden"));
      }
    });

  }



  // --- CHIUSURA CON ESPORTAZIONE AUTOMATICA JSON ---
  let savedFileHandle = null;

  async function closeAndExportDatabase() {
    saveDatabase("Chiusura turno");
    const jsonPayload = JSON.stringify(state.db, null, 2);
    const stamp = new Date().toISOString().slice(0, 10);
    const defaultName = `SpaziComune-Archivio-${stamp}.json`;

    try {
      if (window.showSaveFilePicker) {
        if (!savedFileHandle) {
          savedFileHandle = await window.showSaveFilePicker({
            suggestedName: defaultName,
            types: [{
              description: "Archivio JSON Spazi Comune",
              accept: { "application/json": [".json"] }
            }]
          });
        }
        const writable = await savedFileHandle.createWritable();
        await writable.write(jsonPayload);
        await writable.close();
        toast("Archivio JSON salvato e aggiornato nella cartella selezionata.");
      } else {
        exportFullJson();
      }
    } catch (err) {
      if (err && err.name === "AbortError") {
        toast("Salvataggio file annullato dall'operatore.");
      } else {
        exportFullJson();
      }
    }

    if (confirm("Esportazione JSON completata.\nVuoi azzerare la sessione locale del browser prima di chiudere o lasciare i dati pronti?")) {
      localStorage.removeItem(STORAGE_KEY);
      state.db = loadDatabase();
      updateSidebarBadges();
      renderCurrentView();
      toast("Sessione locale ripulita.");
    }
  }

  // --- AUTOMAZIONE PAGOPA CITTADINO DIGITALE ---
  const PAGOPA_PRIVACY_URL = "https://www.cittadinodigitale.it/apspagopa/Payment/PagamentiAnonimiTipoPagamento";
  const PAGOPA_FORM_URL = "https://www.cittadinodigitale.it/apspagopa/Payment/PagamentiAnonimiTipoPagamento";

  function buildPagoPaPayload() {
    const { tableName, row } = readPracticeForm();
    const fac = FACILITIES[tableName] || FACILITIES.Prenotazioni;
    const isAssoc = !row.PRIVATO && Boolean(row.ASSOCIAZIONE);
    const intestatario = isAssoc ? row.ASSOCIAZIONE : row.RICHIEDENTE;
    const cfPiva = isAssoc ? (row.PIVA || row.CF || row.CFRICHIEDENTE || "") : (row.CFRICHIEDENTE || "");
    const numAtto = Number(row.NUMAUTORIZZAZIONE) > 0
      ? `AUT. N. ${row.NUMAUTORIZZAZIONE}${fac.codeSuffix} DEL ${fmtDateIt(row.DATAAUTORIZZAZIONE)}`
      : `DOMANDA DEL ${fmtDateIt(row.DATADOMANDA)}${row.PROTDOMANDA ? " PROT. " + row.PROTDOMANDA : ""}`;
    const causale = `${fac.causalePagoPA} ${numAtto} - ${intestatario || ""}${row.RICHIESTA ? " (" + row.RICHIESTA + ")" : ""}`.trim().toUpperCase();
    const importoNum = Number(row.DAPAGARE || 0);

    return {
      urlPrivacy: PAGOPA_PRIVACY_URL,
      urlForm: PAGOPA_FORM_URL,
      struttura: fac.name,
      intestatario: intestatario || "",
      referente: row.RICHIEDENTE || "",
      cfPiva: cfPiva || "",
      email: "nadia.menarello@venezze.it",
      telefono: (isAssoc ? row.TELEFONO_ASSOC : row.CELLULARE) || "",
      indirizzo: (isAssoc ? row.INDIRIZZOASSOCIAZIONE : row.INDIRIZZOPERSONA) || "",
      comune: (isAssoc ? row.SEDE : row.RESIDENZA) || "",
      importo: importoNum.toFixed(2),
      importoIt: importoNum.toFixed(2).replace(".", ","),
      causale
    };
  }

  const UNIVERSAL_PAGOPA_BOOKMARKLET = (() => {
    const code = `(()=>{navigator.clipboard.readText().then(txt=>{let p;try{p=JSON.parse(txt);}catch(e){alert("Negli appunti non ci sono dati PagoPA validi. Torna su SPAZI COMUNE e premi 'Prepara Dati e Apri PagoPA'.");return;}if(!p||p._app!=="SPAZI_COMUNE_PAGOPA"){alert("Dati non riconosciuti. Premi prima 'Prepara Dati e Apri PagoPA' su SPAZI COMUNE.");return;}const d=p.data;const chk=document.getElementById("dato_pagamento_chkCFItaliano_14380");if(chk&&!chk.checked&&d.cfPiva){chk.checked=true;chk.dispatchEvent(new Event("change",{bubbles:true}));}const setF=(sel,v)=>{const el=document.querySelector(sel);if(!el||!v)return false;el.focus();el.value=v;el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));return true;};let n=0;if(setF('input[name="dato_pagamento_14380"]',d.cfPiva))n++;if(setF('#dato_pagamento_14381',d.ragioneSociale))n++;if(setF('input[name="dato_pagamento_14383"]',d.email))n++;if(setF('#dato_pagamento_14384',d.causale))n++;if(setF('#dato_pagamento_14382',d.importo))n++;alert("SPAZI COMUNE: compilati "+n+" campi su 5. Verifica i dati e premi 'Salva i dati'.");}).catch(()=>alert("Consenti al browser la lettura degli appunti (Incolla) quando richiesto."));})()`;
    return "javascript:" + encodeURIComponent(code);
  })();

  function buildPagoPaClipboardEnvelope() {
    const p = buildPagoPaPayload();
    return JSON.stringify({
      _app: "SPAZI_COMUNE_PAGOPA",
      version: "0.6B",
      createdAt: new Date().toISOString(),
      data: {
        cfPiva: String(p.cfPiva || "").trim(),
        ragioneSociale: String(p.intestatario || "").slice(0, 50),
        email: String(p.email || "").slice(0, 255),
        causale: String(p.causale || "").slice(0, 255),
        importo: String(p.importo || "0.00")
      }
    });
  }

  async function preparePagoPaDataOnly() {
    const envelope = buildPagoPaClipboardEnvelope();
    try {
      await navigator.clipboard.writeText(envelope);
      toast("Dati PagoPA preparati e copiati negli appunti!");
    } catch {
      prompt("Copia questo testo negli appunti (Ctrl+C):", envelope);
    }
  }

  async function prepareAndOpenPagoPa() {
    const envelope = buildPagoPaClipboardEnvelope();
    try {
      await navigator.clipboard.writeText(envelope);
      toast("Dati PagoPA copiati negli appunti! Ora clicca il preferito fisso su Cittadino Digitale.");
    } catch {
      prompt("Copia questo testo negli appunti (Ctrl+C), poi apri PagoPA e clicca il preferito fisso:", envelope);
    }
    window.open(PAGOPA_FORM_URL, "_blank", "noopener");
  }

  function refreshPagoPaPreview() {
    const box = document.getElementById("pagopaSummaryPreview");
    if (!box) return;
    const p = buildPagoPaPayload();
    const bmLink = document.getElementById("btnBookmarkletPagoPa");
    if (bmLink) {
      bmLink.href = UNIVERSAL_PAGOPA_BOOKMARKLET;
    }
    const copyRow = (label, val, mono = false) => `
      <div class="kv-item" style="display:flex; align-items:center; justify-content:space-between; gap:8px;">
        <div style="min-width:0;">
          <span>${esc(label)}</span>
          <strong class="${mono ? "mono" : ""}">${esc(val || "—")}</strong>
        </div>
        <button type="button" class="btn btn-sm btn-ghost" onclick="window.SpaziApp.copyPagoPaValue(${JSON.stringify(val || "")}, ${JSON.stringify(label)})">Copia</button>
      </div>
    `;
    box.innerHTML = `
      <div class="detail-kv-grid">
        ${copyRow("C. Fiscale/P. IVA (14380)", p.cfPiva, true)}
        ${copyRow("Ragione Sociale / Nome (14381)", String(p.intestatario || "").slice(0, 50), false)}
        ${copyRow("Email (14383)", p.email, false)}
        ${copyRow("Importo € (14382)", p.importo, true)}
        ${copyRow("Struttura", p.struttura, false)}
        ${copyRow("Comune", p.comune, false)}
      </div>
      <div class="mt-8">
        ${copyRow("Causale versamento (14384)", String(p.causale || "").slice(0, 255), false)}
      </div>
    `;
  }

  // --- ALLEGATI PRATICA / AUTORIZZAZIONE ---
  function renderAttachmentsList(list) {
    const container = document.getElementById("f_attachments_list");
    if (!container) return;
    const arr = Array.isArray(list) ? list : [];
    if (!arr.length) {
      container.innerHTML = `<div class="text-xs text-muted">Nessun documento allegato.</div>`;
      return;
    }
    container.innerHTML = arr.map((att, idx) => {
      const kb = Math.max(1, Math.round((att.size || 0) / 1024));
      return `
        <div class="attachment-item">
          <div class="attachment-meta">
            <span class="attachment-name">${esc(att.name)}</span>
            <span class="attachment-size">${kb} KB${att.uploadedAt ? " · caricato il " + fmtDateIt(att.uploadedAt) : ""}</span>
          </div>
          <div class="attachment-actions">
            <button type="button" class="btn btn-sm btn-ghost" onclick="window.SpaziApp.openAttachment(${idx})">Apri / Scarica</button>
            <button type="button" class="btn btn-sm btn-danger" onclick="window.SpaziApp.removeAttachment(${idx})">✕</button>
          </div>
        </div>
      `;
    }).join("");
  }

  function handleAttachmentsUpload(files) {
    if (!files || !files.length || !currentEditingRow) return;
    const maxBytes = 4 * 1024 * 1024; // 4 MB per singolo file
    const currentList = Array.isArray(currentEditingRow.data._attachments)
      ? currentEditingRow.data._attachments.slice()
      : [];

    Array.from(files).forEach(file => {
      if (file.size > maxBytes) {
        alert(`Il file "${file.name}" supera il limite di 4 MB.`);
        return;
      }
      const reader = new FileReader();
      reader.onload = ev => {
        currentList.push({
          name: file.name,
          type: file.type || "application/octet-stream",
          size: file.size,
          uploadedAt: new Date().toISOString().slice(0, 10),
          dataUrl: ev.target.result
        });
        currentEditingRow.data._attachments = currentList;
        renderAttachmentsList(currentList);
        toast(`Allegato "${file.name}" aggiunto.`);
      };
      reader.readAsDataURL(file);
    });
  }

  // API globale per pulsanti inline nelle tabelle
  window.SpaziApp = {
    openPaymentModal,
    openDraftsAuditModal,
    removePaymentReminder: idx => {
      activePaymentContext.reminders.splice(idx, 1);
      renderPaymentRemindersTable();
    },
    copyPagoPaValue: async (text, label) => {
      try {
        await navigator.clipboard.writeText(String(text ?? ""));
        toast(`${label} copiato negli appunti.`);
      } catch {
        prompt(`Copia ${label}:`, String(text ?? ""));
      }
    },
    openAttachment: idx => {
      const list = currentEditingRow && Array.isArray(currentEditingRow.data._attachments) ? currentEditingRow.data._attachments : [];
      const att = list[idx];
      if (!att || !att.dataUrl) return;
      const win = window.open("", "_blank");
      if (win) {
        if (att.type === "application/pdf") {
          win.document.write(`<iframe src="${att.dataUrl}" style="width:100%;height:100vh;border:none;"></iframe>`);
        } else {
          win.document.write(`<img src="${att.dataUrl}" style="max-width:100%;height:auto;" />`);
        }
      } else {
        const a = document.createElement("a");
        a.href = att.dataUrl;
        a.download = att.name;
        a.click();
      }
    },
    removeAttachment: idx => {
      if (!currentEditingRow || !Array.isArray(currentEditingRow.data._attachments)) return;
      currentEditingRow.data._attachments.splice(idx, 1);
      renderAttachmentsList(currentEditingRow.data._attachments);
      toast("Allegato rimosso.");
    },
    openRegistryDetail: openRegistryDetailModal,
    editPractice: openPracticeModal,
    deletePractice: (tbl, id) => deletePractice(tbl, id, false),
    editPracticeFromDetail: (tbl, id) => {
      document.getElementById("registryDetailModal").classList.add("hidden");
      openPracticeModal(tbl, id);
    },
    deletePracticeFromDetail: (tbl, id) => deletePractice(tbl, id, true),
    printAuthorization,
    printReceipt,
    editTariff: openTariffModal,
    cloneTariffNextYear,
    removeTariffLine: idx => {
      editingTariffLines.splice(idx, 1);
      renderTariffLinesTable();
    },
    deleteRegistry: (tbl, id) => {
      if (!confirm("Eliminare questa scheda dall'anagrafica?")) return;
      const key = tbl === "Anagrafica" ? "IDANAG" : "ID";
      state.db[tbl] = state.db[tbl].filter(x => Number(x[key]) !== Number(id));
      saveDatabase("Anagrafica");
      renderCurrentView();
      toast("Scheda rimossa.");
    }
  };

  // Avvio
  document.addEventListener("DOMContentLoaded", async () => {
    state.db = loadDatabase();
    bindEvents();
    updateSidebarBadges();
    fsState.dirHandle = await idbGetHandle("defaultDirHandle");
    fsState.fileHandle = await idbGetHandle("defaultFileHandle");
    updateArchiveBanner();
    document.body.className = "view-" + (state.currentView || "dashboard");
    const topbar = document.querySelector(".main-area .topbar");
    if (topbar) topbar.className = "topbar theme-" + (state.currentView || "dashboard");
    renderCurrentView();
  });

  window.addEventListener("beforeunload", e => {
    if (fsState.hasUnsavedChanges) {
      e.preventDefault();
      e.returnValue = "";
    }
  });
})();
