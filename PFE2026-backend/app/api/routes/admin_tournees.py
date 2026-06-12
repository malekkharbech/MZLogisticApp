from fastapi import APIRouter, Depends, HTTPException, Query
from datetime import datetime, date, timedelta, timezone, time
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.colis import Colis
from app.models.user import User
from app.models.tournee import Tournee, TourneeColis
from app.services.tournee_ai_service import DEPOTS, generate_tournees_ai

router = APIRouter(
    prefix="/admin/tournees",
    tags=["Admin Tournees"],
)


# ── Helpers serialize ────────────────────────────────────────────────────────

def _safe_user_phone(user):
    if not user:
        return "-"

    return (
        getattr(user, "phone", None)
        or getattr(user, "telephone", None)
        or getattr(user, "tel", None)
        or "-"
    )


def serialize_tournee(t: Tournee):
    depot = DEPOTS.get(str(t.depot_depart or "").lower().strip()) or {}

    ordered_links = sorted(
        t.colis_items or [],
        key=lambda link: (link.ordre or 0, link.id or 0),
    )

    stops = []
    for link in ordered_links:
        colis = link.colis
        if not colis:
            continue

        stops.append(
            {
                "ordre": link.ordre,
                "ordre_chargement": link.ordre_chargement,
                "colis_id": colis.id,
                "numero_suivi": colis.numero_suivi,
                "adresse": colis.adresse_livraison,
                "latitude": colis.latitude,
                "longitude": colis.longitude,
                "poids": colis.poids,
                "longueur": colis.longueur,
                "largeur": colis.largeur,
                "hauteur": colis.hauteur,
                "nom_destinataire": colis.nom_destinataire,
                "telephone_destinataire": colis.telephone_destinataire,
                "statut": colis.statut,
                "tracking_stage": colis.tracking_stage,
                "delivery_issue_count": colis.delivery_issue_count,
                "last_delivery_issue_at": colis.last_delivery_issue_at,
                "last_delivery_issue_reason": colis.last_delivery_issue_reason,
                "delivered_at": colis.delivered_at,
                "returned_at": colis.returned_at,
                "distance_depuis_precedent": link.distance_depuis_precedent,
            }
        )

    return {
        "id": t.id,
        "nom": t.nom,
        "region": t.region,
        "status": t.status,
        "cluster_ia": t.cluster_ia,
        "distance_km": t.distance_km,
        "poids_total": t.poids_total,
        "nombre_colis": t.nombre_colis,
        "parcours_text": t.parcours_text,
        "livreur_id": t.livreur_id,
        "livreur_name": t.livreur.name if t.livreur else "-",
        "livreur_phone": str(_safe_user_phone(t.livreur)),
        "vehicle_id": t.vehicle_id,
        "vehicle_name": t.vehicle.name if t.vehicle else "-",
        "vehicle_min_capacity": t.vehicle_min_capacity,
        "vehicle_capacity": t.vehicle_capacity,
        "depot_depart": t.depot_depart,
        "depot_label": t.depot_label,
        "depot_adresse": t.depot_adresse,
        "execution_date": str(t.execution_date) if t.execution_date else None,
        "depot_latitude": depot.get("latitude"),
        "depot_longitude": depot.get("longitude"),
        "stops": stops,
    }


# ── Date helpers ─────────────────────────────────────────────────────────────

DAY_NAMES_FR = [
    "lundi",
    "mardi",
    "mercredi",
    "jeudi",
    "vendredi",
    "samedi",
    "dimanche",
]

TZ_TUNISIA = timezone(timedelta(hours=1))
GENERATION_TODAY_LIMIT = time(7, 30)


def _tunisia_today() -> date:
    return datetime.now(tz=TZ_TUNISIA).date()


def _tunisia_now_time():
    return datetime.now(tz=TZ_TUNISIA).time()


def _resolve_execution_date(execution_date_str: str | None) -> date:
    today = _tunisia_today()
    tomorrow = today + timedelta(days=1)

    if not execution_date_str or execution_date_str.strip() == "":
        if _tunisia_now_time() <= GENERATION_TODAY_LIMIT:
            return today
        return tomorrow

    val = execution_date_str.strip().lower()

    if val in ("today", "aujourd'hui", "aujourdhui"):
        if _tunisia_now_time() > GENERATION_TODAY_LIMIT:
            raise HTTPException(
                status_code=400,
                detail="La génération des tournées pour aujourd’hui n’est disponible que jusqu’à 07:30 du matin. Veuillez choisir demain.",
            )
        return today

    if val in ("tomorrow", "demain"):
        return tomorrow

    try:
        selected_date = date.fromisoformat(val)
    except ValueError:
        raise HTTPException(
            status_code=422,
            detail=f"Format de date invalide: '{execution_date_str}'. Utilisez YYYY-MM-DD, today ou tomorrow.",
        )

    if selected_date < today:
        raise HTTPException(
            status_code=400,
            detail="Impossible de générer une tournée pour une date passée.",
        )

    if selected_date == today and _tunisia_now_time() > GENERATION_TODAY_LIMIT:
        raise HTTPException(
            status_code=400,
            detail="La génération des tournées pour aujourd’hui n’est disponible que jusqu’à 07:30 du matin. Veuillez choisir demain.",
        )

    return selected_date


def _resolve_history_date(execution_date_str: str | None) -> date:
    today = _tunisia_today()

    if not execution_date_str or execution_date_str.strip() == "":
        raise HTTPException(
            status_code=422,
            detail="Veuillez choisir une date d’exécution.",
        )

    try:
        selected_date = date.fromisoformat(execution_date_str.strip())
    except ValueError:
        raise HTTPException(
            status_code=422,
            detail="Format de date invalide. Utilisez YYYY-MM-DD.",
        )

    if selected_date >= today:
        raise HTTPException(
            status_code=400,
            detail="L’historique est disponible uniquement pour les dates passées.",
        )

    return selected_date


def _normalize_depot(depot_depart: str | None) -> str | None:
    depot_key = str(depot_depart or "").lower().strip()
    return depot_key or None


def _validate_depot(depot_depart: str | None) -> str:
    depot_key = _normalize_depot(depot_depart)

    if depot_key not in DEPOTS:
        raise HTTPException(
            status_code=422,
            detail="Veuillez choisir un dépôt valide: kairouan ou sousse.",
        )

    return depot_key


# ── Generate ─────────────────────────────────────────────────────────────────

@router.post("/generate-ai")
@router.post("/generate-ai/")
def generate_ai_tournees(
    db: Session = Depends(get_db),
    execution_date: str = Query(
        default=None,
        description="Date d'exécution YYYY-MM-DD. Par défaut = aujourd'hui (Tunisie).",
    ),
    depot_depart: str = Query(
        default=None,
        description="Dépôt choisi: kairouan ou sousse",
    ),
):
    try:
        target_date = _resolve_execution_date(execution_date)
        depot_key = _validate_depot(depot_depart)
        day_label = DAY_NAMES_FR[target_date.weekday()]

        print(
            f"GENERATE-AI — exécution prévue: {day_label} {target_date} | dépôt={depot_key}"
        )

        old_tournees = (
            db.query(Tournee)
            .filter(
                Tournee.status == "proposed",
                Tournee.execution_date == target_date,
                Tournee.depot_depart == depot_key,
            )
            .all()
        )

        for old in old_tournees:
            db.delete(old)

        db.flush()

        ai_response = generate_tournees_ai(
            db,
            execution_date=target_date,
            depot_depart=depot_key,
        )

        if isinstance(ai_response, dict):
            results = ai_response.get("results", [])
            warnings = ai_response.get("warnings", [])
        else:
            results = ai_response
            warnings = []

        print("RESULTATS IA:", len(results))

        if not results:
            db.commit()
            return {
                "message": "Aucune tournée générée",
                "count": 0,
                "warnings": warnings,
                "execution_date": str(target_date),
                "execution_day": day_label,
                "depot_depart": depot_key,
            }

        for t in results:
            tournee = Tournee(
                nom=t["nom"],
                region=t["region"],
                status="proposed",
                generated_by="ia",
                execution_date=target_date,
                distance_km=t["distance_km"],
                poids_total=t["poids_total"],
                livreur_id=t["livreur_id"],
                vehicle_id=t["vehicle_id"],
                cluster_ia=t.get("cluster_ia", 0),
                nombre_colis=t.get("nombre_colis", len(t["colis"])),
                parcours_text=t.get("parcours_text", ""),
                vehicle_min_capacity=t.get("vehicle_min_capacity", 0),
                vehicle_capacity=t.get("vehicle_capacity", 300),
                depot_depart=t.get("depot_depart") or depot_key,
                depot_label=t.get("depot_label"),
                depot_adresse=t.get("depot_adresse"),
            )

            db.add(tournee)
            db.flush()

            for c in t["colis"]:
                db.add(
                    TourneeColis(
                        tournee_id=tournee.id,
                        colis_id=c["colis_id"],
                        ordre=c["ordre"],
                        ordre_chargement=c.get("ordre_chargement"),
                        distance_depuis_precedent=c.get(
                            "distance_depuis_precedent", 0
                        ),
                    )
                )

        db.commit()

        return {
            "message": f"Tournées IA générées pour {day_label} {target_date}",
            "count": len(results),
            "warnings": warnings,
            "execution_date": str(target_date),
            "execution_day": day_label,
            "depot_depart": depot_key,
        }

    except HTTPException:
        raise
    except Exception as e:
        db.rollback()
        print("ERREUR GENERATION IA:", e)
        raise HTTPException(
            status_code=500,
            detail=f"Erreur génération IA: {str(e)}",
        )


# ── GET all ──────────────────────────────────────────────────────────────────

@router.get("")
@router.get("/")
def get_tournees(
    db: Session = Depends(get_db),
    execution_date: str = Query(default=None),
    depot_depart: str = Query(default=None),
):
    target_date = _resolve_execution_date(execution_date)
    depot_key = _normalize_depot(depot_depart)

    query = db.query(Tournee).filter(Tournee.execution_date == target_date)

    if depot_key:
        query = query.filter(Tournee.depot_depart == depot_key)

    tournees = query.order_by(Tournee.id.desc()).all()

    return [serialize_tournee(t) for t in tournees]


# ── GET restants ─────────────────────────────────────────────────────────────

@router.get("/restants")
@router.get("/restants/")
def get_restants_colis(
    db: Session = Depends(get_db),
    execution_date: str = Query(default=None),
    depot_depart: str = Query(default=None),
):
    target_date = _resolve_execution_date(execution_date)
    depot_key = _normalize_depot(depot_depart)

    try:
        colis_lies_query = (
            db.query(TourneeColis.colis_id)
            .join(Tournee, Tournee.id == TourneeColis.tournee_id)
            .filter(
                Tournee.status != "refused",
                Tournee.execution_date == target_date,
            )
        )

        if depot_key:
            colis_lies_query = colis_lies_query.filter(
                Tournee.depot_depart == depot_key
            )

        colis_lies_ids = colis_lies_query.subquery()

        restants_query = (
            db.query(Colis)
            .join(User, Colis.shipper_id == User.id)
            .filter(
                Colis.statut == "en_attente",
                User.role == "shipper",
                User.email != "admin@mz.com",
                ~Colis.id.in_(colis_lies_ids),
            )
        )

        if depot_key:
            restants_query = restants_query.filter(Colis.depot_depart == depot_key)

        restants = (
            restants_query
            .order_by(Colis.gouvernorat, Colis.delegation, Colis.id)
            .all()
        )

        existing_tournees_query = db.query(Tournee).filter(
            Tournee.execution_date == target_date,
            Tournee.status != "refused",
        )

        if depot_key:
            existing_tournees_query = existing_tournees_query.filter(
                Tournee.depot_depart == depot_key
            )

        existing_tournees = existing_tournees_query.all()

        def clean_for_compare(value):
            return (
                str(value or "")
                .replace("_", " ")
                .replace("-", " ")
                .lower()
                .strip()
            )

        def region_exists_in_tournee(region, tournee_region):
            region_clean = clean_for_compare(region)

            parts = [
                clean_for_compare(p)
                for p in str(tournee_region or "").split("+")
                if p.strip()
            ]

            return region_clean in parts

        def get_restant_reason(c, region):
            if c.latitude is None or c.longitude is None:
                return (
                    "Ce colis n’a pas été affecté car ses coordonnées GPS sont manquantes. "
                    "L’IA ne peut pas l’intégrer dans un parcours optimisé sans latitude et longitude."
                )

            for t in existing_tournees:
                if region_exists_in_tournee(region, t.region):
                    return (
                        f"Une tournée existe déjà pour cette zone ({t.region}) avec "
                        f"{t.nombre_colis} colis et {round(float(t.poids_total or 0), 1)} kg. "
                        "Ce colis n’a pas été ajouté car il n’a pas été retenu par l’optimisation IA "
                        "selon les contraintes de distance, de capacité, de volume ou de regroupement."
                    )

            return (
                "Ce colis appartient à un groupe isolé ou trop petit pour générer une tournée complète. "
                "Il reste en attente jusqu’à l’arrivée d’autres colis compatibles."
            )

        grouped = {}

        for c in restants:
            region = c.gouvernorat or "Sans Région"
            reason = get_restant_reason(c, region)

            if region not in grouped:
                grouped[region] = {
                    "region": region,
                    "count": 0,
                    "poids_total": 0,
                    "reason": reason,
                    "colis": [],
                }

            grouped[region]["count"] += 1
            grouped[region]["poids_total"] += float(c.poids or 0)

            grouped[region]["colis"].append(
                {
                    "id": c.id,
                    "numero_suivi": c.numero_suivi,
                    "nom_destinataire": c.nom_destinataire,
                    "telephone_destinataire": c.telephone_destinataire,
                    "adresse_livraison": c.adresse_livraison,
                    "gouvernorat": c.gouvernorat,
                    "delegation": c.delegation,
                    "rue": c.rue,
                    "poids": c.poids,
                    "latitude": c.latitude,
                    "longitude": c.longitude,
                    "longueur": c.longueur,
                    "largeur": c.largeur,
                    "hauteur": c.hauteur,
                    "depot_depart": c.depot_depart,
                    "reason": reason,
                }
            )

        result = []
        for item in grouped.values():
            item["poids_total"] = round(item["poids_total"], 1)
            result.append(item)

        return result

    except Exception as e:
        print("ERREUR GET RESTANTS:", repr(e))
        raise HTTPException(
            status_code=500,
            detail=f"Erreur restants: {str(e)}",
        )


# ── Accept ───────────────────────────────────────────────────────────────────

@router.post("/{tournee_id}/accept")
def accept_tournee(tournee_id: int, db: Session = Depends(get_db)):
    tournee = db.query(Tournee).filter(Tournee.id == tournee_id).first()

    if not tournee:
        raise HTTPException(status_code=404, detail="Tournée introuvable")

    now = datetime.now(timezone.utc)

    tournee.status = "accepted"
    tournee.accepted_at = now

    for link in tournee.colis_items:
        if link.colis:
            link.colis.admin_note = "accepte"
            link.colis.admin_note_at = now
            link.colis.statut = "en_transit"

    db.commit()
    return {"message": "Tournée acceptée"}


# ── Refuse ───────────────────────────────────────────────────────────────────

@router.post("/{tournee_id}/refuse")
@router.post("/{tournee_id}/refuse/")
def refuse_tournee(
    tournee_id: int,
    payload: dict = None,
    db: Session = Depends(get_db),
):
    tournee = db.query(Tournee).filter(Tournee.id == tournee_id).first()

    if not tournee:
        raise HTTPException(status_code=404, detail="Tournée introuvable")

    reason = (payload or {}).get("reason") or "Proposition non adaptée"

    tournee.status = "refused"
    tournee.refuse_reason = reason

    db.commit()

    return {
        "message": "Tournée refusée",
        "reason": reason,
    }


# ── GET accepted ─────────────────────────────────────────────────────────────
@router.get("/accepted")
@router.get("/accepted/")
def get_accepted_tournees(db: Session = Depends(get_db)):
    today = _tunisia_today()

    tournees = (
        db.query(Tournee)
        .filter(
            Tournee.status == "accepted",
            Tournee.execution_date != None,
            Tournee.execution_date >= today,
        )
        .order_by(Tournee.execution_date.asc(), Tournee.id.desc())
        .all()
    )

    return [serialize_tournee(t) for t in tournees]


# ── History ──────────────────────────────────────────────────────────────────

@router.get("/history/dates")
@router.get("/history/dates/")
def get_history_dates(db: Session = Depends(get_db)):
    today = _tunisia_today()

    rows = (
        db.query(Tournee.execution_date)
        .filter(
            Tournee.status == "accepted",
            Tournee.execution_date != None,
            Tournee.execution_date < today,
        )
        .distinct()
        .order_by(Tournee.execution_date.desc())
        .all()
    )

    return [
        {
            "execution_date": str(row[0]),
            "label": row[0].strftime("%d/%m/%Y"),
        }
        for row in rows
    ]


@router.get("/history")
@router.get("/history/")
def get_tournees_history(
    db: Session = Depends(get_db),
    execution_date: str = Query(...),
    depot_depart: str = Query(default=None),
):
    target_date = _resolve_history_date(execution_date)
    depot_key = _normalize_depot(depot_depart)

    query = db.query(Tournee).filter(
        Tournee.status == "accepted",
        Tournee.execution_date == target_date,
    )

    if depot_key:
        query = query.filter(Tournee.depot_depart == depot_key)

    tournees = query.order_by(Tournee.id.desc()).all()

    return {
        "execution_date": str(target_date),
        "count": len(tournees),
        "tournees": [serialize_tournee(t) for t in tournees],
    }


@router.get("/history/{tournee_id}")
def get_tournee_history_detail(
    tournee_id: int,
    db: Session = Depends(get_db),
):
    today = _tunisia_today()

    tournee = (
        db.query(Tournee)
        .filter(
            Tournee.id == tournee_id,
            Tournee.status == "accepted",
            Tournee.execution_date != None,
            Tournee.execution_date < today,
        )
        .first()
    )

    if not tournee:
        raise HTTPException(
            status_code=404,
            detail="Tournée historique introuvable.",
        )

    return serialize_tournee(tournee)
