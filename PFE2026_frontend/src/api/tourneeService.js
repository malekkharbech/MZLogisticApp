import { api } from "./client.js";

const generateAI = async (executionDate, depotDepart) => {
  const res = await api.post(
    "/admin/tournees/generate-ai",
    {},
    {
      timeout: 300000,
      params: {
        execution_date: executionDate,
        depot_depart: depotDepart,
      },
    }
  );
  return res.data;
};

const getAll = async (executionDate, depotDepart) => {
  const params = { execution_date: executionDate };

  if (depotDepart) {
    params.depot_depart = depotDepart;
  }

  const res = await api.get("/admin/tournees/", { params });
  return res.data;
};

const getRestants = async (executionDate, depotDepart) => {
  const params = { execution_date: executionDate };

  if (depotDepart) {
    params.depot_depart = depotDepart;
  }

  const res = await api.get("/admin/tournees/restants", { params });
  return res.data;
};






















const accept = async (id) => {
  const res = await api.post(`/admin/tournees/${id}/accept`);
  return res.data;
};

const refuse = async (id, reason = "Proposition non adaptée") => {
  const res = await api.post(`/admin/tournees/${id}/refuse`, {
    reason,
  });
  return res.data;
};

const getAccepted = async () => {
  const res = await api.get("/admin/tournees/accepted");
  return res.data;
};

/* ─── Historique tournées ───────────────────────────── */

const getHistoryDates = async () => {
  const res = await api.get("/admin/tournees/history/dates");
  return res.data;
};

const getHistoryByDate = async (executionDate) => {
  const res = await api.get("/admin/tournees/history", {
    params: { execution_date: executionDate },
  });
  return res.data;
};

const getHistoryDetail = async (id) => {
  const res = await api.get(`/admin/tournees/history/${id}`);
  return res.data;
};

export default {
  generateAI,
  getAll,
  getRestants,
  accept,
  refuse,
  getAccepted,

  // Historique
  getHistoryDates,
  getHistoryByDate,
  getHistoryDetail,
};