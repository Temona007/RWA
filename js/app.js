/**
 * RWA Lab MVP — wallet (ethers v6) + demo portfolio in localStorage
 */
(function () {
  "use strict";

  const STORAGE_KEY = "rwa_lab_mvp_v1";

  const FALLBACK_OFFERINGS = [
    {
      id: "off-001",
      name: "Brooklyn Mixed-Use Block",
      category: "real_estate",
      jurisdiction: "US · NY",
      unitPrice: 500,
      currency: "USDC",
      apy: 7.2,
      minUnits: 10,
      status: "open",
      description:
        "Fractional interest in a stabilized income property; distributions quarterly.",
    },
    {
      id: "off-002",
      name: "EU Corporate Bond Basket",
      category: "fixed_income",
      jurisdiction: "EU",
      unitPrice: 1000,
      currency: "USDC",
      apy: 5.4,
      minUnits: 5,
      status: "open",
      description:
        "Diversified investment-grade notes; monthly yield accrual.",
    },
    {
      id: "off-003",
      name: "Warehouse Receipt — Industrial Metals",
      category: "commodity",
      jurisdiction: "Global",
      unitPrice: 250,
      currency: "USDC",
      apy: 0,
      minUnits: 4,
      status: "open",
      description:
        "Token backed by vaulted inventory; redeemable per schedule.",
    },
    {
      id: "off-004",
      name: "Solar Farm Revenue Share",
      category: "infrastructure",
      jurisdiction: "US · TX",
      unitPrice: 100,
      currency: "USDC",
      apy: 8.1,
      minUnits: 20,
      status: "closing",
      description:
        "Cash flows from power purchase agreements; ESG reporting included.",
    },
  ];

  let offerings = [];
  let state = loadState();
  let provider = null;
  let connectedAddress = null;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) {
        return { positions: [], pendingMints: [] };
      }
      const parsed = JSON.parse(raw);
      return {
        positions: Array.isArray(parsed.positions) ? parsed.positions : [],
        pendingMints: Array.isArray(parsed.pendingMints)
          ? parsed.pendingMints
          : [],
      };
    } catch {
      return { positions: [], pendingMints: [] };
    }
  }

  function saveState() {
    localStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        positions: state.positions,
        pendingMints: state.pendingMints,
      })
    );
  }

  function categoryLabel(cat) {
    const map = {
      real_estate: "Real estate",
      fixed_income: "Fixed income",
      commodity: "Commodity",
      infrastructure: "Infrastructure",
      other: "Other",
    };
    return map[cat] || cat;
  }

  function formatUsd(n) {
    return new Intl.NumberFormat("en-US", {
      style: "currency",
      currency: "USD",
      maximumFractionDigits: 0,
    }).format(n);
  }

  function shortenAddr(addr) {
    if (!addr || addr.length < 12) return addr || "—";
    return `${addr.slice(0, 6)}…${addr.slice(-4)}`;
  }

  function showToast(message, type) {
    const host = document.getElementById("toast-host");
    if (!host) return;
    const el = document.createElement("div");
    el.className = `toast ${type === "error" ? "error" : "success"}`;
    el.textContent = message;
    host.appendChild(el);
    setTimeout(() => {
      el.style.opacity = "0";
      el.style.transform = "translateY(8px)";
      el.style.transition = "opacity 0.3s ease, transform 0.3s ease";
      setTimeout(() => el.remove(), 300);
    }, 3200);
  }

  async function loadOfferings() {
    try {
      const res = await fetch("data/demo-assets.json", { cache: "no-store" });
      if (!res.ok) throw new Error("fetch failed");
      const data = await res.json();
      offerings = data.offerings && data.offerings.length ? data.offerings : FALLBACK_OFFERINGS;
    } catch {
      offerings = FALLBACK_OFFERINGS;
    }
    renderOfferings();
  }

  function renderOfferings() {
    const grid = document.getElementById("offerings-grid");
    if (!grid) return;
    grid.innerHTML = "";
    offerings.forEach((o) => {
      const card = document.createElement("article");
      card.className = "asset-card";
      const statusClass = o.status === "open" ? "badge-open" : "badge-closing";
      const statusLabel = o.status === "open" ? "Open" : "Closing";
      card.innerHTML = `
        <div class="asset-card-header">
          <h3>${escapeHtml(o.name)}</h3>
          <span class="badge ${statusClass}">${statusLabel}</span>
        </div>
        <p class="meta-line">${escapeHtml(o.jurisdiction)} · ${categoryLabel(o.category)}</p>
        <p class="asset-desc">${escapeHtml(o.description)}</p>
        <div class="asset-metrics">
          <div class="metric"><strong>${formatUsd(o.unitPrice)}</strong> / unit</div>
          <div class="metric"><strong>${o.apy}%</strong> target APY</div>
          <div class="metric"><strong>min ${o.minUnits}</strong> units</div>
        </div>
        <div class="subscribe-row">
          <label class="sr-only" for="units-${o.id}">Units</label>
          <input type="number" id="units-${o.id}" min="${o.minUnits}" step="1" value="${o.minUnits}" ${o.status !== "open" ? "disabled" : ""} />
          <button type="button" class="btn btn-primary btn-sm btn-subscribe" data-id="${escapeHtml(o.id)}">
            Subscribe (demo)
          </button>
        </div>
      `;
      grid.appendChild(card);
    });

    grid.querySelectorAll(".btn-subscribe").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = btn.getAttribute("data-id");
        const input = document.getElementById(`units-${id}`);
        const o = offerings.find((x) => x.id === id);
        if (!o || !input) return;
        const units = parseInt(input.value, 10);
        if (Number.isNaN(units) || units < o.minUnits) {
          showToast(`Minimum ${o.minUnits} units for this offering.`, "error");
          return;
        }
        if (o.status !== "open") {
          showToast("This offering is no longer accepting subscriptions.", "error");
          return;
        }
        const notional = units * o.unitPrice;
        const existing = state.positions.find((p) => p.offeringId === o.id);
        if (existing) {
          existing.units += units;
          existing.notional += notional;
        } else {
          state.positions.push({
            offeringId: o.id,
            name: o.name,
            category: o.category,
            units,
            notional,
          });
        }
        saveState();
        updateStats();
        renderPortfolio();
        showToast(`Subscribed ${units} units of ${o.name} (demo).`, "success");
      });
    });
  }

  function escapeHtml(s) {
    const div = document.createElement("div");
    div.textContent = s;
    return div.innerHTML;
  }

  function renderPortfolio() {
    const body = document.getElementById("portfolio-body");
    const empty = document.getElementById("portfolio-empty");
    const wrap = document.getElementById("portfolio-wrap");
    const rows = [...state.positions, ...state.pendingMints.map((m) => ({
      offeringId: m.id,
      name: m.name + " (pending mint)",
      category: m.category,
      units: "—",
      notional: m.targetRaise,
      isPending: true,
    }))];

    if (!body) return;
    body.innerHTML = "";

    if (rows.length === 0) {
      empty.classList.remove("hidden");
      if (wrap) wrap.classList.add("hidden");
      return;
    }
    empty.classList.add("hidden");
    if (wrap) wrap.classList.remove("hidden");

    rows.forEach((p) => {
      const tr = document.createElement("tr");
      const notionalCell =
        typeof p.notional === "number"
          ? formatUsd(p.notional)
          : escapeHtml(String(p.notional));
      tr.innerHTML = `
        <td>${escapeHtml(p.name)}</td>
        <td>${p.isPending ? '<span class="tag">Pending</span>' : escapeHtml(String(p.units))}</td>
        <td>${notionalCell}</td>
        <td>${escapeHtml(categoryLabel(p.category))}</td>
      `;
      body.appendChild(tr);
    });
  }

  function updateStats() {
    const tvl = state.positions.reduce((s, p) => s + p.notional, 0);
    const pending = state.pendingMints.reduce((s, m) => s + m.targetRaise, 0);
    const totalDisplay = tvl + pending;
    const count = state.positions.length + state.pendingMints.length;

    const elTvl = document.getElementById("stat-tvl");
    const elPos = document.getElementById("stat-positions");
    const elWallet = document.getElementById("stat-wallet");
    if (elTvl) elTvl.textContent = formatUsd(totalDisplay);
    if (elPos) elPos.textContent = String(count);
    if (elWallet) {
      elWallet.textContent = connectedAddress
        ? shortenAddr(connectedAddress)
        : "Not connected";
    }
  }

  async function connectWallet() {
    const btn = document.getElementById("btn-connect");
    if (!window.ethereum) {
      showToast("Install MetaMask (or another injected wallet) to connect.", "error");
      return;
    }
    if (typeof ethers === "undefined") {
      showToast("ethers.js failed to load.", "error");
      return;
    }
    try {
      btn.disabled = true;
      provider = new ethers.BrowserProvider(window.ethereum);
      const signer = await provider.getSigner();
      connectedAddress = await signer.getAddress();
      const net = await provider.getNetwork();
      const pill = document.getElementById("network-pill");
      if (pill) {
        pill.textContent = `Chain ${net.chainId}`;
        pill.classList.remove("hidden");
      }
      btn.textContent = shortenAddr(connectedAddress);
      btn.classList.remove("btn-primary");
      btn.classList.add("btn-ghost");
      updateStats();
      showToast("Wallet connected (read/write via provider — no tx sent).", "success");

      window.ethereum.on?.("accountsChanged", (accs) => {
        if (!accs || !accs.length) {
          connectedAddress = null;
          btn.textContent = "Connect wallet";
          btn.classList.add("btn-primary");
          btn.classList.remove("btn-ghost");
          if (pill) pill.classList.add("hidden");
          updateStats();
        } else {
          connectedAddress = accs[0];
          btn.textContent = shortenAddr(connectedAddress);
          updateStats();
        }
      });
    } catch (e) {
      console.error(e);
      showToast(e.message || "Connection failed.", "error");
    } finally {
      btn.disabled = false;
    }
  }

  function resetDemo() {
    if (!confirm("Clear all demo positions and registrations on this device?")) return;
    state = { positions: [], pendingMints: [] };
    saveState();
    renderPortfolio();
    updateStats();
    showToast("Demo data reset.", "success");
  }

  function onTokenizeSubmit(e) {
    e.preventDefault();
    const form = e.target;
    const fd = new FormData(form);
    const name = String(fd.get("name") || "").trim();
    const category = String(fd.get("category") || "other");
    const jurisdiction = String(fd.get("jurisdiction") || "").trim();
    const targetRaise = Number(fd.get("targetRaise"));
    const description = String(fd.get("description") || "").trim();

    if (!name || !jurisdiction || !Number.isFinite(targetRaise)) {
      showToast("Please fill required fields.", "error");
      return;
    }

    const id = "mint-" + Date.now();
    state.pendingMints.push({
      id,
      name,
      category,
      jurisdiction,
      targetRaise,
      description,
      createdAt: new Date().toISOString(),
    });
    saveState();
    renderPortfolio();
    updateStats();
    form.reset();
    showToast("Asset registered — shown as pending mint in portfolio (demo).", "success");
  }

  function injectSrOnlyStyles() {
    const style = document.createElement("style");
    style.textContent = `.sr-only{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);border:0;}`;
    document.head.appendChild(style);
  }

  document.addEventListener("DOMContentLoaded", () => {
    injectSrOnlyStyles();
    document.getElementById("btn-connect")?.addEventListener("click", connectWallet);
    document.getElementById("btn-reset")?.addEventListener("click", resetDemo);
    document.getElementById("form-tokenize")?.addEventListener("submit", onTokenizeSubmit);
    document.getElementById("btn-scroll-tokenize")?.addEventListener("click", () => {
      document.getElementById("tokenize")?.scrollIntoView({ behavior: "smooth" });
    });

    loadOfferings();
    renderPortfolio();
    updateStats();
  });
})();
