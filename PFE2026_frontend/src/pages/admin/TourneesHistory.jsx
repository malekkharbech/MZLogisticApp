import { useEffect, useMemo, useState } from "react";
import tourneeService from "../../api/tourneeService";

const STATUS_META = {
  accepted: {
    label: "Acceptée",
    bg: "rgba(34,197,94,0.12)",
    color: "#22c55e",
    border: "rgba(34,197,94,0.28)",
    dot: "#22c55e",
  },
};

const DEPOT_OPTIONS = [
  { value: "sousse", label: "Dépôt Sousse Msaken" },
  { value: "kairouan", label: "Dépôt Kairouan AFH 4" },
];

const formatNumber = (value, digits = 1) => {
  const n = Number(value || 0);
  return Number.isInteger(n) ? String(n) : n.toFixed(digits);
};

const formatDateFr = (dateStr) => {
  if (!dateStr) return "-";
  const [y, m, d] = String(dateStr).split("-");
  if (!y || !m || !d) return dateStr;
  return `${d}/${m}/${y}`;
};

const formatDateTimeFr = (value) => {
  if (!value) return "Pas encore livré";

  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "Date non définie";

  return d.toLocaleString("fr-FR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
};

function getTunisiaDate(offsetDays = 0) {
  const tunisiaNow = new Date(Date.now() + 60 * 60 * 1000);
  tunisiaNow.setUTCDate(tunisiaNow.getUTCDate() + offsetDays);
  return tunisiaNow.toISOString().split("T")[0];
}

function getYesterdayTunisia() {
  return getTunisiaDate(-1);
}

function getStops(tournee) {
  return Array.isArray(tournee?.stops) ? tournee.stops : [];
}

function sortByLivraison(stops) {
  return [...stops].sort(
    (a, b) => (Number(a.ordre) || 0) - (Number(b.ordre) || 0)
  );
}

const normalizeDepot = (value = "") =>
  String(value).toLowerCase().trim().replace(/\s+/g, " ");

const css = `
.th-page {
  padding: 18px;
  color: var(--text-primary);
}

.th-hero {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 18px;
  flex-wrap: wrap;
  padding: 20px;
  border-radius: 24px;
  border: 1px solid rgba(45,212,191,0.25);
  background:
    radial-gradient(800px 280px at 88% -35%, rgba(45,212,191,0.18), transparent 60%),
    linear-gradient(135deg, rgba(255,255,255,0.06), rgba(255,255,255,0.025));
  box-shadow: 0 18px 50px rgba(15,23,42,0.07);
  margin-bottom: 18px;
}

.th-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 7px 10px;
  border-radius: 999px;
  border: 1px solid rgba(45,212,191,0.28);
  background: rgba(45,212,191,0.10);
  color: #14b8a6;
  font-size: 12px;
  font-weight: 900;
  margin-bottom: 10px;
}

.th-dot {
  width: 8px;
  height: 8px;
  border-radius: 999px;
  background: #14b8a6;
  box-shadow: 0 0 0 5px rgba(45,212,191,0.12);
}

.th-title {
  margin: 0;
  font-size: clamp(24px, 3vw, 32px);
  line-height: 1.05;
  font-weight: 1000;
  letter-spacing: -0.04em;
}

.th-subtitle {
  margin: 8px 0 0;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.5;
}

.th-date-box {
  display: flex;
  align-items: end;
  gap: 10px;
  flex-wrap: wrap;
}

.th-field {
  display: flex;
  flex-direction: column;
  gap: 6px;
}

.th-label {
  font-size: 12px;
  font-weight: 900;
  color: var(--text-secondary);
}

.th-select,
.th-search {
  border: 1px solid var(--border-subtle);
  background: var(--surface-panel-faint);
  color: var(--text-primary);
  border-radius: 16px;
  padding: 11px 13px;
  outline: none;
  font-weight: 850;
  min-width: 230px;
}

.th-btn {
  border: 1px solid var(--border-soft);
  background: var(--surface-panel-faint);
  color: var(--text-primary);
  border-radius: 16px;
  padding: 11px 16px;
  font-weight: 950;
  cursor: pointer;
}

.th-btn:disabled {
  opacity: 0.55;
  cursor: not-allowed;
}

.th-stats {
  display: grid;
  grid-template-columns: repeat(4, minmax(150px, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}

.th-stat-card {
  padding: 16px;
  border-radius: 20px;
  border: 1px solid var(--border-soft);
  background:
    radial-gradient(240px 120px at 100% 0%, rgba(45,212,191,0.12), transparent 60%),
    var(--surface-panel-faint);
}

.th-stat-label {
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 850;
  margin-bottom: 8px;
}

.th-stat-value {
  font-size: 25px;
  font-weight: 1000;
}

.th-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  flex-wrap: wrap;
  padding: 12px;
  border-radius: 20px;
  border: 1px solid var(--border-soft);
  background: var(--surface-panel-soft);
  margin-bottom: 14px;
}

.th-table-wrap {
  overflow-x: auto;
  border-radius: 22px;
  border: 1px solid var(--border-soft);
  background: var(--surface-panel-faint);
}

.th-table {
  width: 100%;
  border-collapse: collapse;
  min-width: 760px;
}

.th-table th {
  text-align: left;
  padding: 15px 14px;
  color: var(--text-secondary);
  font-size: 12px;
  font-weight: 950;
  border-bottom: 1px solid var(--border-subtle);
  white-space: nowrap;
}

.th-table td {
  padding: 15px 14px;
  border-bottom: 1px solid var(--border-subtle);
  font-weight: 850;
  white-space: nowrap;
}

.th-table tr:hover td {
  background: rgba(45,212,191,0.05);
}

.th-code {
  color: #60a5fa;
  font-weight: 1000;
}

.th-status {
  display: inline-flex;
  align-items: center;
  gap: 7px;
  font-size: 12px;
  padding: 6px 11px;
  border-radius: 999px;
  font-weight: 900;
}

.th-status-dot {
  width: 7px;
  height: 7px;
  border-radius: 999px;
}

.th-detail-btn {
  border: 1px solid rgba(45,212,191,0.35);
  background: rgba(45,212,191,0.10);
  color: #14b8a6;
  border-radius: 999px;
  padding: 8px 12px;
  font-weight: 950;
  cursor: pointer;
}

.th-empty {
  padding: 30px;
  border-radius: 22px;
  border: 1px dashed var(--border-soft);
  background: var(--surface-panel-soft);
  text-align: center;
  color: var(--text-secondary);
}

.th-overlay {
  position: fixed;
  inset: 0;
  background: rgba(15,23,42,0.58);
  backdrop-filter: blur(10px);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 18px;
}

.th-modal {
  width: min(980px, 100%);
  max-height: 92vh;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  border-radius: 28px;
  border: 1px solid var(--border-soft);
  background:
    radial-gradient(800px 320px at 100% -10%, rgba(45,212,191,0.12), transparent 60%),
    var(--sidebar-bg);
  color: var(--text-primary);
  box-shadow: 0 30px 90px rgba(0,0,0,0.28);
}

.th-modal-header {
  padding: 24px 24px 16px;
  display: flex;
  justify-content: space-between;
  gap: 16px;
  border-bottom: 1px solid var(--border-soft);
}

.th-modal-title {
  margin: 0;
  font-size: clamp(22px, 3vw, 30px);
  line-height: 1.12;
  letter-spacing: -0.04em;
  font-weight: 1000;
}

.th-modal-desc {
  margin: 8px 0 0;
  color: var(--text-secondary);
  font-size: 14px;
}

.th-close-btn {
  width: 42px;
  height: 42px;
  border-radius: 14px;
  border: 1px solid var(--border-soft);
  background: var(--surface-panel-faint);
  color: var(--text-primary);
  cursor: pointer;
  font-weight: 1000;
  font-size: 20px;
}

.th-modal-body {
  padding: 18px 24px 24px;
  overflow-y: auto;
}

.th-info-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 12px;
  margin-bottom: 14px;
}

.th-info-card {
  padding: 14px;
  border-radius: 18px;
  border: 1px solid var(--border-subtle);
  background: var(--surface-panel-faint);
}

.th-info-label {
  font-size: 12px;
  color: var(--text-secondary);
  margin-bottom: 7px;
  font-weight: 800;
}

.th-info-value {
  font-weight: 950;
  line-height: 1.45;
}

.th-route-section {
  padding: 16px;
  border-radius: 22px;
  border: 1px solid var(--border-subtle);
  background: var(--surface-panel-faint);
  margin-top: 14px;
}

.th-route-head {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  margin-bottom: 14px;
}

.th-route-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
  max-height: 340px;
  overflow-y: auto;
  padding-right: 6px;
}

.th-step {
  display: grid;
  grid-template-columns: 38px 1fr;
  gap: 11px;
}

.th-step-no {
  width: 34px;
  height: 34px;
  border-radius: 999px;
  background: rgba(45,212,191,0.14);
  color: #14b8a6;
  font-weight: 1000;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid rgba(45,212,191,0.30);
}

.th-step-card {
  border-radius: 16px;
  border: 1px solid var(--border-subtle);
  background: rgba(255,255,255,0.045);
  padding: 12px 14px;
}

.th-step-address {
  font-weight: 900;
  line-height: 1.45;
}

.th-step-details {
  margin-top: 7px;
  display: inline-flex;
  padding: 5px 9px;
  border-radius: 999px;
  background: rgba(45,212,191,0.10);
  color: #14b8a6;
  font-size: 12px;
  font-weight: 900;
  margin-right: 6px;
}

@media (max-width: 860px) {
  .th-stats { grid-template-columns: repeat(2, 1fr); }
  .th-info-grid { grid-template-columns: 1fr; }
}

@media (max-width: 560px) {
  .th-page { padding: 12px; }
  .th-stats { grid-template-columns: 1fr; }
}
`;

export default function TourneesHistory() {
  const [selectedDate, setSelectedDate] = useState("");
  const [selectedDepot, setSelectedDepot] = useState("");
  const [hasSearched, setHasSearched] = useState(false);
  const [tournees, setTournees] = useState([]);
  const [selectedTournee, setSelectedTournee] = useState(null);
  const [query, setQuery] = useState("");
  const [loading, setLoading] = useState(false);

  const s = STATUS_META.accepted;

  const deliveryStops = useMemo(
    () => sortByLivraison(getStops(selectedTournee)),
    [selectedTournee]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();

    return tournees.filter((t) => {
      const depotValue = normalizeDepot(t.depot_depart || t.depot_label || "");
      const depotSelected = normalizeDepot(selectedDepot);

      const matchDepot =
        depotSelected &&
        (depotValue === depotSelected ||
          depotValue.includes(depotSelected) ||
          normalizeDepot(t.depot_label || "").includes(depotSelected));

      const text = [
        t.nom,
        t.region,
        t.livreur_name,
        t.vehicle_name,
        t.depot_label,
        t.depot_depart,
        `TOUR-${String(t.id).padStart(3, "0")}`,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      return matchDepot && (!q || text.includes(q));
    });
  }, [tournees, query, selectedDepot]);

  const stats = useMemo(
    () => ({
      total: filtered.length,
      totalColis: filtered.reduce(
        (sum, t) => sum + (Number(t.nombre_colis) || 0),
        0
      ),
      totalPoids: filtered.reduce(
        (sum, t) => sum + (Number(t.poids_total) || 0),
        0
      ),
      totalDist: filtered.reduce(
        (sum, t) => sum + (Number(t.distance_km) || 0),
        0
      ),
    }),
    [filtered]
  );

  const loadHistory = async () => {
    if (!selectedDepot || !selectedDate) {
      setHasSearched(false);
      setTournees([]);
      return;
    }

    try {
      setLoading(true);
      setHasSearched(true);

      const data = await tourneeService.getHistoryByDate(selectedDate);
      setTournees(data?.tournees || []);
    } catch (err) {
      console.error(err);
      setTournees([]);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setTournees([]);
    setHasSearched(false);
    setSelectedTournee(null);
  }, [selectedDate, selectedDepot]);

  return (
    <div className="th-page">
      <style>{css}</style>

      <section className="th-hero">
        <div>
          <div className="th-eyebrow">
            <span className="th-dot" />
            Archive des tournées
          </div>

          <h1 className="th-title">Historique des tournées</h1>

          <p className="th-subtitle">
            Consultez les tournées acceptées selon le dépôt et la date
            d’exécution passée. La date du jour n’est pas disponible car la
            tournée peut encore être en cours.
          </p>
        </div>

        <div className="th-date-box">
          <div className="th-field">
            <label className="th-label">Dépôt</label>
            <select
              className="th-select"
              value={selectedDepot}
              onChange={(e) => setSelectedDepot(e.target.value)}
            >
              <option value="">Choisir un dépôt</option>
              {DEPOT_OPTIONS.map((depot) => (
                <option key={depot.value} value={depot.value}>
                  {depot.label}
                </option>
              ))}
            </select>
          </div>

          <div className="th-field">
            <label className="th-label">Date d’exécution passée</label>
            <input
              className="th-select"
              type="date"
              value={selectedDate}
              max={getYesterdayTunisia()}
              onChange={(e) => setSelectedDate(e.target.value)}
            />
          </div>

          <button
            type="button"
            className="th-btn"
            onClick={loadHistory}
            disabled={!selectedDepot || !selectedDate || loading}
          >
            {loading ? "Chargement..." : "Rafraîchir"}
          </button>
        </div>
      </section>

      <section className="th-stats">
        <StatCard label="Tournées" value={stats.total} />
        <StatCard label="Colis livrés / planifiés" value={stats.totalColis} />
        <StatCard
          label="Poids total"
          value={`${formatNumber(stats.totalPoids)} kg`}
        />
        <StatCard
          label="Distance totale"
          value={`${formatNumber(stats.totalDist, 0)} km`}
        />
      </section>

      <section className="th-toolbar">
        <strong>
          {selectedDepot && selectedDate
            ? `${filtered.length} tournée(s) acceptée(s) pour ${
                DEPOT_OPTIONS.find((d) => d.value === selectedDepot)?.label ||
                selectedDepot
              } le ${formatDateFr(selectedDate)}`
            : "Choisir un dépôt et une date"}
        </strong>

        <input
          className="th-search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Rechercher par tournée, livreur, véhicule, région..."
        />
      </section>

      {loading ? (
        <div className="th-empty">Chargement de l’historique...</div>
      ) : !selectedDepot || !selectedDate ? (
        <div className="th-empty">
          <strong>Choisissez un dépôt et une date.</strong>
          <div style={{ marginTop: 6 }}>
            Sélectionnez d’abord le dépôt, puis la date d’exécution, ensuite
            cliquez sur Rafraîchir.
          </div>
        </div>
      ) : !hasSearched ? (
        <div className="th-empty">
          <strong>Recherche non lancée.</strong>
          <div style={{ marginTop: 6 }}>
            Cliquez sur Rafraîchir pour afficher l’historique.
          </div>
        </div>
      ) : filtered.length === 0 ? (
        <div className="th-empty">
          <strong>Aucune tournée trouvée.</strong>
          <div style={{ marginTop: 6 }}>
            Aucune tournée acceptée pour ce dépôt et cette date.
          </div>
        </div>
      ) : (
        <div className="th-table-wrap">
          <table className="th-table">
            <thead>
              <tr>
                <th>Date d’exécution</th>
                <th>Référence</th>
                <th>Livreur</th>
                <th>Véhicule</th>
                <th>Région</th>
                <th>Action</th>
              </tr>
            </thead>

            <tbody>
              {filtered.map((t) => (
                <tr key={t.id}>
                  <td>{formatDateFr(t.execution_date)}</td>

                  <td className="th-code">
                    TOUR-{String(t.id).padStart(3, "0")}
                  </td>

                  <td>{t.livreur_name || "-"}</td>

                  <td>{t.vehicle_name || "-"}</td>

                  <td>{t.region || "-"}</td>

                  <td>
                    <button
                      type="button"
                      className="th-detail-btn"
                      onClick={() => setSelectedTournee(t)}
                    >
                      Détails
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selectedTournee && (
        <div className="th-overlay" onClick={() => setSelectedTournee(null)}>
          <div className="th-modal" onClick={(e) => e.stopPropagation()}>
            <div className="th-modal-header">
              <div>
                <span
                  className="th-status"
                  style={{
                    background: s.bg,
                    color: s.color,
                    border: `1px solid ${s.border}`,
                    marginBottom: 10,
                    display: "inline-flex",
                  }}
                >
                  <span
                    className="th-status-dot"
                    style={{ background: s.dot }}
                  />
                  {s.label}
                </span>

                <h2 className="th-modal-title">{selectedTournee.nom}</h2>
                <p className="th-modal-desc">
                  Détail historique de la tournée #
                  {String(selectedTournee.id).padStart(3, "0")}
                </p>
              </div>

              <button
                type="button"
                className="th-close-btn"
                onClick={() => setSelectedTournee(null)}
              >
                ×
              </button>
            </div>

            <div className="th-modal-body">
              <div className="th-info-grid">
                <Info label="Livreur" value={selectedTournee.livreur_name} />
                <Info
                  label="Téléphone livreur"
                  value={selectedTournee.livreur_phone}
                />
                <Info label="Véhicule" value={selectedTournee.vehicle_name} />
                <Info
                  label="Date d’exécution"
                  value={formatDateFr(selectedTournee.execution_date)}
                />
               
                <Info label="Région" value={selectedTournee.region} />
                <Info
                  label="Nombre colis"
                  value={selectedTournee.nombre_colis}
                />
                <Info
                  label="Poids total"
                  value={`${formatNumber(selectedTournee.poids_total)} kg`}
                />
                <Info
                  label="Distance estimée"
                  value={`${formatNumber(selectedTournee.distance_km, 0)} km`}
                />
              
              </div>

              <div className="th-route-section">
                <div className="th-route-head">
                  <strong>Parcours de livraison</strong>
                  <span
                    style={{
                      color: "var(--text-secondary)",
                      fontWeight: 850,
                    }}
                  >
                    {deliveryStops.length} colis
                  </span>
                </div>

                {deliveryStops.length > 0 ? (
                  <div className="th-route-list">
                    {deliveryStops.map((stop) => (
                      <div key={`delivery-${stop.colis_id}`} className="th-step">
                        <div className="th-step-no">{stop.ordre}</div>

                        <div className="th-step-card">
                          <div className="th-step-address">
                            {stop.adresse || "Adresse non définie"}
                          </div>

                          <span className="th-step-details">
                            Client : {stop.nom_destinataire || "-"}
                          </span>

                          <span className="th-step-details">
                            Téléphone client :{" "}
                            {stop.telephone_destinataire || "-"}
                          </span>

                          <span className="th-step-details">
                            Date de livraison :{" "}
                            {formatDateTimeFr(stop.delivered_at)}
                          </span>

                          <span className="th-step-details">
                            {formatNumber(stop.poids)} kg
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <div
                    style={{
                      color: "var(--text-secondary)",
                      fontWeight: 800,
                    }}
                  >
                    Aucun détail colis disponible.
                  </div>
                )}
              </div>

              <div
                style={{
                  display: "flex",
                  justifyContent: "center",
                  marginTop: 18,
                }}
              >
                <button
                  type="button"
                  className="th-btn"
                  onClick={() => setSelectedTournee(null)}
                >
                  Fermer
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ label, value }) {
  return (
    <div className="th-stat-card">
      <div className="th-stat-label">{label}</div>
      <div className="th-stat-value">{value}</div>
    </div>
  );
}

function Info({ label, value }) {
  return (
    <div className="th-info-card">
      <div className="th-info-label">{label}</div>
      <div className="th-info-value">{value || "-"}</div>
    </div>
  );
}