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
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state.db));
    } catch (err) {
      // Fallback: se localStorage è pieno (es. allegati), prova a salvare una copia leggera senza dataUrl
      try {
        const slim = JSON.parse(JSON.stringify(state.db));
        ["Prenotazioni", "Prenotazioni_CASA", "Prenotazioni_SALA"].forEach(tbl => {
          (slim[tbl] || []).forEach(r => {
            if (Array.isArray(r._attachments)) {
              r._attachments = r._attachments.map(({ dataUrl, ...meta }) => ({ ...meta, _strippedLocal: true }));
            }
          });
        });
        localStorage.setItem(STORAGE_KEY, JSON.stringify(slim));
        toast("Spazio localStorage quasi pieno: allegati tenuti sull'archivio JSON condiviso.");
      } catch (e2) {
        console.warn("Quota localStorage superata:", e2);
        toast("Attenzione: quota browser superata. Usa 'Salva e Chiudi' per salvare su file JSON.");
      }
    }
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
  
  function preserveInputFocus(inputId, rerenderFn) {
    const el = document.getElementById(inputId);
    const start = el && typeof el.selectionStart === "number" ? el.selectionStart : null;
    const end = el && typeof el.selectionEnd === "number" ? el.selectionEnd : null;
    rerenderFn();
    const nextEl = document.getElementById(inputId);
    if (nextEl) {
      nextEl.focus();
      if (start !== null && end !== null) {
        try { nextEl.setSelectionRange(start, end); } catch {}
      }
    }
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
      preserveInputFocus("payFilterSubject", () => renderPaymentsView(container));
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
      preserveInputFocus("facSearch", () => renderFacilityView(container, tableName));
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
        <div class="text-sm text-muted" id="regCountLabel" style="margin-bottom: 12px;">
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
            <tbody id="regTableBody">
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

    const regSearchInput = document.getElementById("regSearch");
    const regCountEl = document.getElementById("regCountLabel");
    const regTbodyEl = document.getElementById("regTableBody");

    const buildRegistryRowsHtml = rows => rows.map(r => {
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
    }).join("") || `<tr><td colspan="6" class="text-muted">Nessuna scheda trovata. Clicca sul pulsante in alto per inserirne una nuova.</td></tr>`;

    if (regSearchInput) {
      regSearchInput.addEventListener("input", e => {
        const q = e.target.value;
        state.filters.search = q;
        const termNow = q.trim().toLowerCase();
        const nextFiltered = list.filter(item => {
          if (!termNow) return true;
          const nameVal = String(isAssoc ? (item.DENOMINAZIONE || "") : (item.COGNOME || "")).toLowerCase();
          return nameVal.includes(termNow);
        });
        if (regCountEl) {
          regCountEl.innerHTML = `<strong>${nextFiltered.length}</strong> ${isAssoc ? "associazioni/enti" : "persone fisiche"} · Clicca su un nominativo per aprire la scheda, l'associazione collegata, l'elenco autorizzazioni per anno o avviare una nuova autorizzazione.`;
        }
        if (regTbodyEl) {
          regTbodyEl.innerHTML = buildRegistryRowsHtml(nextFiltered);
        }
      });
    }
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
      preserveInputFocus("detailAuthSearch", () => openRegistryDetailModal(tableName, id, true));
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

            <div class="fieldset-box" style="margin:12px 0; background: var(--lilac-50); border-color: var(--lilac-200);">
              <div class="fieldset-title" style="margin-bottom:6px; color: var(--lilac-700);">Collegamento rapido MEMO · Impegni &amp; Scadenze Operatore</div>
              <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center;">
                <input type="url" id="set_memo_url" value="${esc(settings.memoUrl || "")}" placeholder="es. https://smvapp.github.io/memo/" style="flex:1; min-width:220px;" />
                <button type="button" class="btn btn-sm btn-secondary" id="btnTestOpenMemo">↗ Apri MEMO</button>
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

    bindClick("btnTestOpenMemo", () => {
      const el = document.getElementById("set_memo_url");
      const u = (el ? el.value : getArchiveSettings().memoUrl || "").trim();
      if (!u) return alert("Inserisci prima l'indirizzo (URL) di MEMO.");
      window.open(u, "_blank", "noopener");
    });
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
      const memoEl = document.getElementById("set_memo_url");
      const cur = getArchiveSettings();
      cur.fileName = val.endsWith(".json") ? val : `${val}.json`;
      cur.folderPath = pathVal;
      cur.memoUrl = memoEl ? memoEl.value.trim() : "";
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
    const sortedPersons = (state.db.Anagrafica || []).slice().sort((a, b) =>
      String(a.COGNOME || "").localeCompare(String(b.COGNOME || ""), "it", { sensitivity: "base" })
    );
    const pSel = document.getElementById("f_pick_person");
    pSel.innerHTML = `<option value="">-- Seleziona persona da anagrafica --</option>` +
      sortedPersons.map(p => `<option value="${p.IDANAG}">${esc(p.COGNOME)} (${esc(p.CITTAPERSONA || "")})</option>`).join("");

    const sortedAssocs = (state.db.Associazioni || []).slice().sort((a, b) =>
      String(a.DENOMINAZIONE || "").localeCompare(String(b.DENOMINAZIONE || ""), "it", { sensitivity: "base" })
    );
    const aSel = document.getElementById("f_pick_assoc");
    aSel.innerHTML = `<option value="">-- Seleziona associazione da anagrafica --</option>` +
      sortedAssocs.map(a => `<option value="${a.ID}">${esc(a.DENOMINAZIONE)} (${esc(a.CITTAASSOCIAZIONE || "")})</option>`).join("");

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
  const EMBEDDED_MUNICIPAL_BANNER = "data:image/png;base64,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r15lZGSgJWKx+P79+62trWPGjEF9L53Urv9cBQAAAAA+Zh0+L4hCoaxfv76wsPCvv/4SiUSXL1++fPmy4go4jncyGmTy5MlhYWEXL14UCAQnTpw4ceKE4qv6+voHDhzopBHp4+PTq1evrKysuLi42NjYjm66z5kz5+rVq/Hx8R0en4phMpkLFy589OjR3r17m5ubvb2909LSjhw5grJNKCWneq/69+/v7e39+PHj4uLiyZMnYxiG47iGhgY5T0xXV9fZ2TkxMTEhIWHw4MG6uroZGRlSqfS9Dm4cP3583759g4ODV69ePWvWrNbW1j/++CMzM3PdunXoyTDx8fELFy4cNGjQtGnTrKysysvLz549m5iYOGzYMFQJCYJ49OhRc3Ozn58fOSWDFBsbe/XqValUWlNT09LSkp2d/c0339BotBEjRnzxxRdduTopKSnJycljxowhn4+J5Ofnb968ua6uzsXF5cqVK+SUORzHx44d6+fn15XC79y589tvv6mrq7NYrJ9++oksnMViLVmyxN7ensVizZkzJyws7IcffmhsbHRycoqMjPz9998NDAyWLFnS3bNtb29vbGycm5t78uTJsLAwPp/fUT6VD6NHPh0NDQ3BwcGmpqboeaOKZDLZ5cuX4+LiMAxLTEwkCOL+/ft5eXlMJnPRokV9+vSxs7ObOnXq0aNHly1b9vXXXxsYGAQEBFy8eNHDw2PGjBlYp7Xrv1gBAAAAgI+avFNCofDChQuurq6KDy3BcVxHR2fevHkFBQVotV9//VVdXV1TU/P69evke/l8/s8//2xmZqbYrmUwGOPHj4+KiiJXa2xs/Oyzz2g0mouLS1FREVook8m2bdvGYDDodPovv/wil8tfvXplbm7OYrEuXLiguIeBgYFWVlbooTTh4eGd7I+KkEqlp0+fJqcB4DhuZmb2999/oxRSH1JaWhrKt4thGJVK9fHxuXTpkrGxsZmZWVxcnFwuz8jI8Pb2RrE0lUodPXr0jh07mEzmsGHDampq5HL5nTt3NDU11dTUzp0711N7FRsb6+npSdZJFou1du1aLpeLXq2qqlq0aJHiVHIGgzF16tS8vDy0Qk1Njbe3t729PblE0enTp9um5MJxfPny5WiFzq+OTCb7/vvv1dXVL1++rFRyampquxPkKBTKunXrulK4XC7/448/2s0Ypqmp+eDBA7SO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";


  let originalDocTitleBeforePrint = document.title;
  let suggestedPdfBaseName = "Documento_SMV";

  function buildSuggestedAuthPdfName(tableName, r) {
    const codeMap = {
      Prenotazioni: "F",
      Prenotazioni_CASA: "C",
      Prenotazioni_SALA: "S"
    };
    const sigla = codeMap[tableName] || "A";
    const numVal = Number(r?.NUMAUTORIZZAZIONE) > 0 ? Number(r.NUMAUTORIZZAZIONE) : (Number(r?.ID) || 0);
    const annoVal = Number(r?.ANNOAUTORIZZAZIONE) > 0
      ? Number(r.ANNOAUTORIZZAZIONE)
      : (r?.DATAAUTORIZZAZIONE ? Number(String(r.DATAAUTORIZZAZIONE).slice(0, 4)) : new Date().getFullYear());

    // Es. "AUTORIZZAZIONE 35/S/2025" -> "AUTORIZZAZIONE_35_S_2025" (sicuro per salvataggio PDF su Windows/Mac)
    return `AUTORIZZAZIONE_${numVal}_${sigla}_${annoVal}`;
  }

  function applySuggestedPrintTitle(baseName) {
    if (!document.body.dataset.origTitle) {
      document.body.dataset.origTitle = document.title;
    }
    suggestedPdfBaseName = String(baseName || "AUTORIZZAZIONE").replace(/[\\/:*?"<>|]+/g, "_").trim();
    document.title = suggestedPdfBaseName;
    const badge = document.getElementById("suggestedPdfNameBadge");
    if (badge) {
      badge.textContent = `File PDF: ${suggestedPdfBaseName}.pdf`;
      badge.title = `Quando salvi in PDF dalla finestra di stampa, il nome proposto è ${suggestedPdfBaseName}.pdf`;
    }
  }

  function restorePrintTitle() {
    if (document.body.dataset.origTitle) {
      document.title = document.body.dataset.origTitle;
    }
  }

  function printAuthorization(tableName, rowId) {
    const fac = FACILITIES[tableName];
    const r = (state.db[tableName] || []).find(x => Number(x.ID) === Number(rowId));
    if (!r) return;

    const hdrImg = (window.SPAZI_SEED && window.SPAZI_SEED.headerImage) || EMBEDDED_MUNICIPAL_BANNER;
    const isAssoc = !r.PRIVATO && Boolean(r.ASSOCIAZIONE);
    const holderHeading = isAssoc ? esc(r.ASSOCIAZIONE) : esc(r.RICHIEDENTE);

    const titleStructure =
      tableName === "Prenotazioni"
        ? "Autorizzazione utilizzo struttura comunale “FORUM SAN MARTINO” ."
        : tableName === "Prenotazioni_CASA"
          ? "Autorizzazione utilizzo struttura comunale “C.A.S.A.” Fraz. Beverare ."
          : "Autorizzazione utilizzo struttura comunale “SALA CIVICA CAPOLUOGO” .";

    const holderRows = isAssoc
      ? `
        <tr>
          <td class="a4-lbl" style="width:20%;">ASSOCIAZIONE - ENTE</td>
          <td colspan="3"><strong>${esc(r.ASSOCIAZIONE || "")}</strong></td>
        </tr>
        <tr>
          <td class="a4-lbl">CON SEDE IN</td>
          <td style="width:36%;">${esc(r.INDIRIZZOASSOCIAZIONE || "")}</td>
          <td colspan="2">${esc(r.SEDE || "")}</td>
        </tr>
        <tr>
          <td class="a4-lbl">C. FISCALE - P. IVA</td>
          <td>${esc(r.CF || r.PIVA || "")}</td>
          <td colspan="2">${esc(r.PIVA || "")} &nbsp;&nbsp; <strong>MAIL</strong> ${esc(r.MAIL_ASSOC || r.MAILPRIVATO || "")}</td>
        </tr>
        <tr>
          <td class="a4-lbl">RAPPRESENTATA DA</td>
          <td>${esc(r.RICHIEDENTE || "")}</td>
          <td colspan="2"><strong>C. FISCALE</strong> &nbsp;${esc(r.CFRICHIEDENTE || "")}</td>
        </tr>
        <tr>
          <td class="a4-lbl">IN QUALITA' DI</td>
          <td colspan="3">${esc(r.QUALITA || "PRESIDENTE")}</td>
        </tr>
      `
      : `
        <tr>
          <td class="a4-lbl" style="width:20%;">RICHIEDENTE</td>
          <td colspan="3"><strong>${esc(r.RICHIEDENTE || "")}</strong></td>
        </tr>
        <tr>
          <td class="a4-lbl">RESIDENTE IN</td>
          <td style="width:36%;">${esc(r.INDIRIZZOPERSONA || "")}</td>
          <td colspan="2">${esc(r.RESIDENZA || "")}</td>
        </tr>
        <tr>
          <td class="a4-lbl">C. FISCALE</td>
          <td>${esc(r.CFRICHIEDENTE || "")}</td>
          <td colspan="2"><strong>TELEFONO</strong> ${esc(r.CELLULARE || "")} &nbsp;&nbsp; <strong>MAIL</strong> ${esc(r.MAILPRIVATO || "")}</td>
        </tr>
      `;

    const periodSummary = formatRecurrenceBadgeText(r);
    const noteText = r.NOTE && String(r.NOTE).trim()
      ? esc(r.NOTE)
      : "Si prega di osservare l'orario autorizzato e di provvedere a propria cura a differenziare e smaltire dopo l'evento i rifiuti prodotti";

    const giuntaNote = r.RETTIFICAGIUNTA
      ? `<div class="a4-notes-line"><strong>Rettifica importo deliberata dalla Giunta Comunale:</strong> ${esc(r.DELIBERARETTIFICA)} — ${esc(r.MOTIVORETTIFICA)} (Importo deliberato: ${fmtEur(r.IMPORTODELIBERATO)}).</div>`
      : "";

    const chkBox = flag => `<span style="font-size:10.5pt; font-weight:bold; margin-right:4px;">${flag ? "☑" : "☐"}</span>`;

    const html = `
      <div class="a4-page a4-page-first">
        ${r.ANNULLATO ? `<div class="a4-watermark-cancelled">ANNULLATA</div>` : ""}
        <img src="${hdrImg}" alt="Comune di San Martino di Venezze" class="a4-header-img" />
        <div class="a4-title">${titleStructure}</div>
        <div class="a4-num-line">
          NUM &nbsp; ${r.NUMAUTORIZZAZIONE}${fac.codeSuffix} &nbsp; DEL &nbsp; ${fmtDateIt(r.DATAAUTORIZZAZIONE)} &nbsp;-&nbsp; ${holderHeading}
        </div>

        <div class="a4-boxed-section">
          <div class="a4-section-title">DATI RICHIEDENTE</div>
          <table class="a4-grid">${holderRows}</table>
        </div>

        <div class="a4-boxed-section">
          <div class="a4-section-title" style="display:flex; justify-content:space-between; align-items:center;">
            <span>DATI AUTORIZZAZIONE</span>
            <span style="font-weight:bold;">Richiesta del &nbsp; ${fmtDateIt(r.DATADOMANDA)} &nbsp;&nbsp; Prot. ${esc(r.PROTDOMANDA || "—")}</span>
          </div>
          <table class="a4-grid">
            <tr>
              <td class="a4-lbl" style="width:18%;">GIORNI</td>
              <td style="width:12%;">${r.GIORNI || 0}</td>
              <td colspan="2">dal &nbsp;${fmtDateIt(r.DAL)}&nbsp; al &nbsp;${fmtDateIt(r.AL)}${periodSummary ? ` <span style="font-size:8.8pt; color:#334155;">(${esc(periodSummary)})</span>` : ""}</td>
            </tr>
            <tr>
              <td class="a4-lbl">ORARIO DALLE</td>
              <td>${esc(r.DAORA || "—")}</td>
              <td colspan="2"><strong>ALLE</strong> &nbsp;&nbsp;${esc(r.AORA || "—")}</td>
            </tr>
            <tr>
              <td class="a4-lbl">EVENTO PREVISTO</td>
              <td colspan="3"><strong>${esc(r.RICHIESTA || "—")}</strong></td>
            </tr>
            <tr>
              <td class="a4-lbl">Referente sul luogo</td>
              <td colspan="3">${esc(r.REFERENTE || r.RICHIEDENTE || "—")}${r.QUALITA ? " - " + esc(r.QUALITA) : ""}</td>
            </tr>
          </table>
        </div>

        <div class="a4-boxed-section">
          <div class="a4-section-title">TARIFFA UTILIZZO</div>
          <table class="a4-grid" style="margin-bottom:6px;">
            <tr>
              <td><strong>IMPONIBILE</strong> &nbsp;&nbsp; ${fmtEur(r.IMPONIBILE)}</td>
              <td><strong>IVA</strong> &nbsp;&nbsp; ${fmtEur(r.IVA)}</td>
              <td><strong>TOTALE CALCOLATO</strong></td>
              <td style="text-align:right;"><strong>${fmtEur(r.TARIFFATOT)}</strong></td>
            </tr>
            <tr>
              <td colspan="2"></td>
              <td><strong>TOTALE DA PAGARE</strong></td>
              <td style="text-align:right; background:#e2e8f0; border:1px solid #64748b;"><strong>${r.GRATUITO ? "0,00 €" : fmtEur(r.DAPAGARE)}</strong></td>
            </tr>
          </table>

          <div class="a4-section-title">DETTAGLIO RICHIESTE E RELATIVI COSTI (IVA inclusa)</div>
          <table class="a4-grid">
            <tr>
              <td style="width:32%;">${chkBox(r.SALA)}<strong>COSTO UTILIZZO SALA</strong></td>
              <td style="width:16%; text-align:right;">${fmtEur(r.COSTOSALA)}</td>
              <td style="width:14%; text-align:right; color:#475569;">giorni</td>
              <td style="width:10%; text-align:right;">${r.GIORNI || 0}</td>
              <td colspan="2"></td>
            </tr>
            <tr>
              <td>${chkBox(r.CUCINA)}<strong>CUCINA</strong></td>
              <td style="text-align:right;">${fmtEur(r.COSTOCUCINA)}</td>
              <td style="text-align:right; color:#475569;">giorni</td>
              <td style="text-align:right;">${r.GIORNICUCINA || 0}</td>
              <td colspan="2"></td>
            </tr>
            <tr>
              <td>${chkBox(r.PULIZIACUCINA)}<strong>PULIZIACUCINA</strong></td>
              <td style="text-align:right;">${fmtEur(r.COSTOPULIZIACUCINA)}</td>
              <td colspan="4"></td>
            </tr>
            <tr>
              <td>${chkBox(r.PULIZIASALA)}<strong>PULIZIASALA</strong></td>
              <td style="text-align:right;">${fmtEur(r.COSTOPULIZIA)}</td>
              <td colspan="4"></td>
            </tr>
            <tr>
              <td>${chkBox(r.CAUZIONE)}<strong>CAUZIONE</strong></td>
              <td style="text-align:right;">${fmtEur(r.COSTOCAUZIONE)}</td>
              <td colspan="4"></td>
            </tr>
            <tr>
              <td>${chkBox(r.AUDIO)}<strong>AUDIO</strong></td>
              <td style="text-align:right;">${fmtEur(r.COSTOAUDIO)}</td>
              <td colspan="4"></td>
            </tr>
          </table>
        </div>
      </div>

      <div class="a4-page a4-page-last a4-page-compact">
        ${r.ANNULLATO ? `<div class="a4-watermark-cancelled">ANNULLATA</div>` : ""}
        <div class="a4-p2-top">
          <div class="a4-pagopa a4-p2-pagopa">
            <p style="margin:0 0 3px;">Il soggetto utilizzatore si impegna a versare tempestivamente la somma complessiva comprensiva di IVA, per l'utilizzo dell'impianto nel periodo richiesto, scegliendo una delle seguenti modalità:</p>
            <p style="margin:0 0 3px;">utilizzando il sistema <strong>PAGO PA</strong> disponibile sul sito internet <strong>www.venezze.it</strong> sezione <strong>PAGOPA SAN MARTINO DI VENEZZE</strong> (Pagamenti spontanei Anonimi), selezionare Pagamento Spontaneo - DIRITTI VARI con la seguente causale: <strong>“${fac.causalePagoPA}”</strong></p>
            <p style="margin:0 0 3px;"><strong>presso lo sportello comunale - Ufficio Segreteria - Servizi Demografici (solo con POS)</strong> · <strong><u>dall'APP MUNICIPIUM</u></strong> - Servizi Online - Pagamenti Digitali - pagamento spontaneo - Diritti vari.</p>
            <p style="margin:0;">Oppure con l'avviso di pagamento allegato: presso gli <strong>Esercizi Commerciali</strong> autorizzati all'incasso PAGOPA (SISAL, Lottomatica, Banca); presso le <strong>Agenzie del suo Istituto Bancario</strong>; presso gli <strong>Uffici Postali</strong>.</p>
          </div>

          <div class="a4-section-title a4-p2-sec-title">NOTE PARTICOLARI</div>
          <div class="a4-notes-line a4-p2-notes">${noteText}</div>
          ${giuntaNote}
        </div>

        <div class="a4-clauses a4-clauses-compact">
          <p>La presente autorizzazione non permette al titolare altre attività per le quali sono prescritte apposite autorizzazioni ed è accordata: a) senza pregiudizio dei diritti di terzi; b) con l'obbligo di riparare tutti gli eventuali danni derivanti dall'occupazione e di riconsegnare lo spazio assegnato nello stesso stato in cui si trovava al momento della consegna. L'Amministrazione Comunale declina ogni responsabilità per danni a cose e persone che si dovessero verificare durante l'effettuazione dell'iniziativa in questione, responsabilità che si intende a carico del richiedente, come da assunzione di responsabilità pervenuta unitamente alla richiesta di utilizzo dell'impianto. La presente autorizzazione è comunque subordinata all'osservanza di tutte le disposizioni in materia di pubblici spettacoli, di igiene e di sicurezza e prevenzione incendi.</p>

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

          <p>E' fatto inoltre obbligo a tutti gli utenti di usare tutti gli accorgimenti necessari affinché vengano rispettate scrupolosamente le norme di igiene e decoro, lasciando tutti gli ambienti puliti ed ordinati al termine dell'utilizzo. Nel caso in cui il soggetto utilizzi, per la somministrazione di alimenti e bevande, le attrezzature in dotazione alla struttura, è obbligato all'osservanza delle norme vigenti in materia sanitaria, ivi compresa l'attivazione dei necessari procedimenti tramite il portale SUAP.</p>

          <p><strong>Al fine di assicurare un corretto e ordinato uso del Centro Polivalente, a norma dell'art. 7 del vigente Regolamento Comunale per l'utilizzo della struttura (Norme di comportamento generale), è tassativamente vietato:</strong></p>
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

        <div class="a4-p2-bottom">
          ${r.ANNULLATO ? `<p style="color:#991239; font-weight:bold; margin:0 0 4px; font-size:8.5pt;">ATTO ANNULLATO in data ${fmtDateIt(r.DATAANNULLATO)} — Motivo: ${esc(r.MOTIVIANNULLATO)}</p>` : ""}
          <div class="a4-sign-row a4-p2-sign">
            <div>${new Date().toLocaleDateString("it-IT", { weekday: "long", day: "numeric", month: "long", year: "numeric" })}</div>
            <div style="text-align:center;">
              <strong>Firmato</strong><br/>
              <strong>${esc(r.FIRMA || "Dott. Guido Poli")}</strong>
            </div>
          </div>
        </div>
      </div>
    `;

    applySuggestedPrintTitle(buildSuggestedAuthPdfName(tableName, r));
    document.getElementById("printModalTitle").textContent = `AUTORIZZAZIONE ${r.NUMAUTORIZZAZIONE}${fac.codeSuffix}/${r.ANNOAUTORIZZAZIONE}`;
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
          folderPath: (parsed.folderPath || "").trim(),
          memoUrl: (parsed.memoUrl || "").trim()
        };
      }
    } catch {}
    return { fileName: "archivio-spazi.json", folderHint: "", folderPath: "", memoUrl: "" };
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
    bindClick("navOpenMemoBtn", () => {
      const settings = getArchiveSettings();
      const memoUrl = (settings.memoUrl || "").trim();
      if (memoUrl) {
        window.open(memoUrl, "_blank", "noopener");
      } else {
        setView("impostazioni");
        toast("Inserisci l'indirizzo di MEMO in Impostazioni Cartella & File per aprirlo con un clic.");
      }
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
    bindClick("btnDownloadDirectPdf", async () => {
      const sheet = document.getElementById("printSheetContent");
      const filename = `${suggestedPdfBaseName || "AUTORIZZAZIONE"}.pdf`;
      if (!sheet) return;
      if (typeof window.html2pdf === "function") {
        toast(`Generazione ${filename} in corso...`);
        const opt = {
          margin: [6, 6, 6, 6],
          filename,
          image: { type: "jpeg", quality: 0.98 },
          html2canvas: { scale: 2, useCORS: true, logging: false },
          jsPDF: { unit: "mm", format: "a4", orientation: "portrait" },
          pagebreak: { mode: ["css", "legacy"], after: ".a4-page-first" }
        };
        try {
          await window.html2pdf().set(opt).from(sheet).save();
          toast(`Scaricato ${filename}`);
          return;
        } catch (e) {
          console.error("Errore html2pdf:", e);
        }
      }
      if (suggestedPdfBaseName) document.title = suggestedPdfBaseName;
      window.print();
    });

    bindClick("btnTriggerPrintModal", () => {
      const docTitle = suggestedPdfBaseName || "AUTORIZZAZIONE";
      document.title = docTitle;
      const sheet = document.getElementById("printSheetContent");
      const printWin = window.open("", "_blank", "width=900,height=1050");
      if (printWin && sheet) {
        printWin.document.open();
        printWin.document.write(`<!DOCTYPE html>
<html lang="it">
<head>
  <meta charset="UTF-8" />
  <title>${esc(docTitle)}</title>
  <link rel="stylesheet" href="styles.css" />
  <style>
    html, body { margin: 0; padding: 0; background: #ffffff; }
    .a4-sheet { box-shadow: none !important; margin: 0 auto !important; }
  </style>
</head>
<body>
  <div class="a4-sheet">${sheet.innerHTML}</div>
  <script>
    window.onload = function() {
      document.title = ${JSON.stringify(docTitle)};
      setTimeout(function() { window.print(); }, 250);
    };
  <\/script>
</body>
</html>`);
        printWin.document.close();
        return;
      }
      window.print();
    });
    bindClick("closePrintModal", () => { restorePrintTitle(); document.getElementById("printModal").classList.add("hidden"); });
    // Mantiene il nome file suggerito finché resta aperta l'anteprima di stampa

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
