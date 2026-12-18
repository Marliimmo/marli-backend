// Demandes de visite : créneaux libres, dépôt par l'acquéreur, suivi, gestion dans le dashboard.
const crypto = require('crypto');
const Visite = require('../../models/Visite');
const Reglage = require('../../models/Reglage');
const BienModel = require('../../models/Bien');
const mail = require('../../midlewares/notificationEmail/visiteNotif');
const { str, isEmail } = require('../../midlewares/security');
const { lireOrigine } = require('../../midlewares/origine');

const TZ = 'Europe/Paris';
const OCCUPEE = ['en_attente', 'confirmee', 'proposee'];

// Disponibilités par défaut : du lundi au vendredi 9 h 12 h et 14 h 18 h 30, le samedi matin
const DEFAUT = {
  actif: true,
  duree: 60,
  delaiHeures: 24,
  horizonJours: 21,
  plages: {
    1: ['09:00-12:00', '14:00-18:30'],
    2: ['09:00-12:00', '14:00-18:30'],
    3: ['09:00-12:00', '14:00-18:30'],
    4: ['09:00-12:00', '14:00-18:30'],
    5: ['09:00-12:00', '14:00-18:30'],
    6: ['09:00-12:00'],
    0: [],
  },
  joursFermes: [],
};

// ---------- Heures de Paris (le serveur tourne en UTC)
const parties = (date) =>
  Object.fromEntries(
    new Intl.DateTimeFormat('en-US', {
      timeZone: TZ, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit',
    }).formatToParts(date).map((p) => [p.type, p.value]),
  );
const decalage = (date) => {
  const v = parties(date);
  return (Date.UTC(+v.year, +v.month - 1, +v.day, +v.hour, +v.minute, +v.second) - date.getTime()) / 60000;
};
// « 2026-12-21 » + « 09:30 », heure de Paris -> instant exact
const instantParis = (jour, hm) => {
  const [y, m, d] = jour.split('-').map(Number);
  const [h, mi] = hm.split(':').map(Number);
  const brut = Date.UTC(y, m - 1, d, h, mi);
  const off = decalage(new Date(brut));
  const essai = new Date(brut - off * 60000);
  const off2 = decalage(essai);
  return off2 === off ? essai : new Date(brut - off2 * 60000);
};
const jourParis = (date) => {
  const v = parties(date);
  return `${v.year}-${v.month}-${v.day}`;
};
const ajouterJours = (jour, n) => {
  const d = new Date(`${jour}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
const jourSemaine = (jour) => new Date(`${jour}T12:00:00Z`).getUTCDay();
const minutes = (hm) => {
  const [h, m] = hm.split(':').map(Number);
  return h * 60 + m;
};
const hm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

// Jours fériés en France (fixes et mobiles), fermés d'office
function feries(annee) {
  // dimanche de Pâques (algorithme de Meeus)
  const a = annee % 19, b = Math.floor(annee / 100), c = annee % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mois = Math.floor((h + l - 7 * m + 114) / 31), jour = ((h + l - 7 * m + 114) % 31) + 1;
  const paques = `${annee}-${String(mois).padStart(2, '0')}-${String(jour).padStart(2, '0')}`;
  return [
    `${annee}-01-01`, `${annee}-05-01`, `${annee}-05-08`, `${annee}-07-14`,
    `${annee}-08-15`, `${annee}-11-01`, `${annee}-11-11`, `${annee}-12-25`,
    ajouterJours(paques, 1), ajouterJours(paques, 39), ajouterJours(paques, 50),
  ];
}

// ---------- Réglages
async function reglages() {
  const doc = await Reglage.findOne({ cle: 'visites' }).lean();
  const v = doc && doc.valeur ? doc.valeur : {};
  return { ...DEFAUT, ...v, plages: { ...DEFAUT.plages, ...(v.plages || {}) } };
}

const PLAGE = /^([01]\d|2[0-3]):[0-5]\d-([01]\d|2[0-3]):[0-5]\d$/;
function nettoyerReglages(body) {
  const r = {};
  r.actif = body.actif !== false;
  r.duree = [30, 45, 60, 90].includes(Number(body.duree)) ? Number(body.duree) : DEFAUT.duree;
  r.delaiHeures = Math.min(Math.max(parseInt(body.delaiHeures, 10) || 0, 0), 168);
  r.horizonJours = Math.min(Math.max(parseInt(body.horizonJours, 10) || DEFAUT.horizonJours, 3), 90);
  r.plages = {};
  for (let j = 0; j <= 6; j++) {
    const liste = Array.isArray(body.plages?.[j]) ? body.plages[j] : [];
    r.plages[j] = liste
      .map((p) => str(p, 11).replace(/\s/g, ''))
      .filter((p) => PLAGE.test(p) && minutes(p.split('-')[0]) < minutes(p.split('-')[1]))
      .slice(0, 6);
  }
  r.joursFermes = (Array.isArray(body.joursFermes) ? body.joursFermes : [])
    .map((d) => str(d, 10))
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .slice(0, 200);
  return r;
}

// ---------- Créneaux libres
async function creneauxLibres(sauf = null) {
  const r = await reglages();
  if (!r.actif) return { r, liste: [] };
  const maintenant = Date.now();
  const debutMin = maintenant + r.delaiHeures * 3600000;
  const horizon = maintenant + r.horizonJours * 86400000;
  const filtre = { $or: [
    { statut: { $in: ['en_attente', 'confirmee'] }, creneau: { $gte: new Date(maintenant - 86400000) } },
    { statut: 'proposee', creneauPropose: { $gte: new Date(maintenant - 86400000) } },
  ] };
  if (sauf) filtre._id = { $ne: sauf };
  const prises = (await Visite.find(filtre).select('statut creneau creneauPropose').lean())
    .map((v) => new Date(v.statut === 'proposee' ? v.creneauPropose : v.creneau).getTime());
  const annee = new Date().getUTCFullYear();
  const fermes = new Set([...r.joursFermes, ...feries(annee), ...feries(annee + 1)]);
  const duree = r.duree * 60000;
  const liste = [];
  const aujourdHui = jourParis(new Date());
  for (let n = 0; n <= r.horizonJours; n++) {
    const jour = ajouterJours(aujourdHui, n);
    if (fermes.has(jour)) continue;
    for (const plage of r.plages[jourSemaine(jour)] || []) {
      const [a, b] = plage.split('-').map(minutes);
      for (let m = a; m + r.duree <= b; m += r.duree) {
        const t = instantParis(jour, hm(m)).getTime();
        if (t < debutMin || t > horizon) continue;
        if (prises.some((p) => Math.abs(p - t) < duree)) continue;
        liste.push(new Date(t).toISOString());
      }
    }
  }
  return { r, liste };
}

const publique = (v) => ({
  ref: v.ref,
  titre: v.titre,
  name: v.name,
  statut: v.statut,
  creneau: v.creneau,
  creneauPropose: v.creneauPropose,
  messageAgence: v.messageAgence,
});

const noter = (texte) => ({ $push: { historique: { date: new Date(), texte } } });
const avecDuree = async (v) => ({ ...(v.toObject ? v.toObject() : v), duree: (await reglages()).duree });
const tracer = (quoi) => (e) => console.error(`visite : ${quoi}`, e && e.message ? e.message : e);

// ---------- Public
exports.creneaux = async (req, res) => {
  try {
    const { r, liste } = await creneauxLibres();
    res.status(200).json({ actif: r.actif, duree: r.duree, creneaux: liste });
  } catch (e) {
    res.status(500).json({ message: 'Erreur serveur' });
  }
};

exports.demande = async (req, res) => {
  const b = req.body || {};
  const d = {
    ref: str(b.ref, 40),
    name: str(b.name, 120),
    email: str(b.email, 254),
    phone: str(b.phone, 30),
    budget: str(b.budget, 60),
    financement: str(b.financement, 80),
    projet: str(b.projet, 80),
    delai: str(b.delai, 80),
    vente: str(b.vente, 80),
    criteres: str(b.criteres, 2000),
    message: str(b.message, 2000),
  };
  const creneau = str(b.creneau, 40);
  if (!d.ref || !d.name || !isEmail(d.email) || !d.phone) {
    return res.status(400).json({ message: 'Nom, e-mail et téléphone sont obligatoires.' });
  }
  try {
    const bien = await BienModel.findOne({ ref: d.ref }).select('title status').lean();
    if (!bien || bien.status === 'vendu' || bien.status === 'non-disponible') {
      return res.status(404).json({ message: 'Ce bien n’est plus disponible à la visite.' });
    }
    const { liste } = await creneauxLibres();
    const t = new Date(creneau);
    if (Number.isNaN(t.getTime()) || !liste.includes(t.toISOString())) {
      return res.status(409).json({ message: 'Ce créneau vient d’être pris. Choisissez-en un autre.' });
    }
    const visite = await Visite.create({
      ...d,
      titre: bien.title || d.ref,
      creneau: t,
      jeton: crypto.randomBytes(18).toString('hex'),
      origine: lireOrigine(b.origine, 'visite'),
      historique: [{ texte: `Demande pour le ${mail.quand(t)}` }],
    });
    try {
      await mail.nouvelleDemandeAgence(visite);
      await Visite.updateOne({ _id: visite._id }, { emailEnvoye: true });
    } catch (e) {
      tracer('e-mail agence')(e);
    }
    await mail.accuseAcquereur(visite).catch(tracer('accusé acquéreur'));
    return res.status(201).json({ message: 'Demande envoyée', jeton: visite.jeton });
  } catch (e) {
    tracer('demande')(e);
    return res.status(500).json({ message: 'Erreur serveur' });
  }
};

exports.suivi = async (req, res) => {
  try {
    const v = await Visite.findOne({ jeton: str(req.params.jeton, 60) }).lean();
    if (!v) return res.status(404).json({ message: 'Demande introuvable' });
    res.status(200).json(publique(v));
  } catch (e) {
    res.status(500).json({ message: 'Erreur serveur' });
  }
};

exports.reponseAcquereur = async (req, res) => {
  try {
    const v = await Visite.findOne({ jeton: str(req.params.jeton, 60) });
    if (!v) return res.status(404).json({ message: 'Demande introuvable' });
    const action = str(req.body?.action, 20);
    if (action === 'accepter') {
      if (v.statut !== 'proposee' || !v.creneauPropose) return res.status(409).json({ message: 'Aucun horaire à accepter.' });
      v.creneau = v.creneauPropose;
      v.creneauPropose = null;
      v.statut = 'confirmee';
      v.lu = false;
      v.historique.push({ texte: `L'acquéreur accepte le ${mail.quand(v.creneau)}` });
      await v.save();
      const complet = await avecDuree(v);
      await mail.reponseAcquereurAgence(complet, 'confirmée').catch(tracer('acceptation agence'));
      await mail.confirmationAcquereur(complet).catch(tracer('confirmation acquéreur'));
    } else if (action === 'annuler') {
      if (!OCCUPEE.includes(v.statut)) return res.status(409).json({ message: 'Cette demande est déjà close.' });
      v.statut = 'annulee';
      v.lu = false;
      v.historique.push({ texte: "Annulée par l'acquéreur" });
      await v.save();
      await mail.reponseAcquereurAgence(v, 'annulée').catch(tracer('annulation agence'));
    } else {
      return res.status(400).json({ message: 'Action inconnue' });
    }
    res.status(200).json(publique(v));
  } catch (e) {
    tracer('réponse acquéreur')(e);
    res.status(500).json({ message: 'Erreur serveur' });
  }
};

// ---------- Dashboard (connexion requise)
exports.liste = async (req, res) => {
  try {
    const visites = await Visite.find().select('-__v').sort({ dateAdd: -1 }).limit(500).lean();
    res.status(200).json(visites);
  } catch (e) {
    res.status(500).json({ message: 'Erreur serveur' });
  }
};

exports.traiter = async (req, res) => {
  try {
    const v = await Visite.findById(str(req.params.id, 40));
    if (!v) return res.status(404).json({ message: 'Demande introuvable' });
    const action = str(req.body?.action, 20);
    const message = str(req.body?.message, 2000);
    if (action === 'lu') {
      await Visite.updateOne({ _id: v._id }, { lu: req.body?.lu !== false });
      return res.status(200).json({ message: 'ok' });
    }
    if (message) v.messageAgence = message;
    if (action === 'confirmer') {
      if (!['en_attente', 'proposee'].includes(v.statut)) return res.status(409).json({ message: 'Demande déjà traitée.' });
      if (v.statut === 'proposee' && v.creneauPropose) v.creneau = v.creneauPropose;
      v.creneauPropose = null;
      v.statut = 'confirmee';
      v.historique.push({ texte: `Confirmée pour le ${mail.quand(v.creneau)}` });
      v.lu = true;
      await v.save();
      const complet = await avecDuree(v);
      await mail.confirmationAcquereur(complet).catch(tracer('confirmation acquéreur'));
      await mail.confirmationAgence(complet).catch(tracer('confirmation agence'));
    } else if (action === 'proposer') {
      if (!['en_attente', 'proposee', 'confirmee'].includes(v.statut)) return res.status(409).json({ message: 'Demande close.' });
      const t = new Date(str(req.body?.creneau, 40));
      if (Number.isNaN(t.getTime()) || t.getTime() < Date.now()) return res.status(400).json({ message: 'Horaire invalide.' });
      v.creneauPropose = t;
      v.statut = 'proposee';
      v.historique.push({ texte: `Autre horaire proposé : ${mail.quand(t)}` });
      v.lu = true;
      await v.save();
      await mail.propositionAcquereur(v).catch(tracer('proposition'));
    } else if (action === 'refuser') {
      if (!['en_attente', 'proposee'].includes(v.statut)) return res.status(409).json({ message: 'Demande déjà traitée.' });
      v.statut = 'refusee';
      v.historique.push({ texte: 'Refusée' });
      v.lu = true;
      await v.save();
      await mail.refusAcquereur(v).catch(tracer('refus'));
    } else if (action === 'annuler') {
      if (v.statut !== 'confirmee') return res.status(409).json({ message: 'Seule une visite confirmée peut être annulée.' });
      v.statut = 'annulee';
      v.historique.push({ texte: "Annulée par l'agence" });
      v.lu = true;
      await v.save();
      await mail.annulationAcquereur(v).catch(tracer('annulation'));
    } else {
      return res.status(400).json({ message: 'Action inconnue' });
    }
    res.status(200).json(v);
  } catch (e) {
    tracer('traitement')(e);
    res.status(400).json({ message: 'Requête invalide' });
  }
};

exports.supprimer = async (req, res) => {
  try {
    const r = await Visite.deleteOne({ _id: str(req.params.id, 40) });
    if (!r.deletedCount) return res.status(404).json({ message: 'Demande introuvable' });
    res.status(200).json({ message: 'Demande supprimée' });
  } catch (e) {
    res.status(400).json({ message: 'Identifiant invalide' });
  }
};

exports.lireReglages = async (req, res) => {
  try {
    res.status(200).json(await reglages());
  } catch (e) {
    res.status(500).json({ message: 'Erreur serveur' });
  }
};

exports.ecrireReglages = async (req, res) => {
  try {
    const valeur = nettoyerReglages(req.body || {});
    await Reglage.updateOne({ cle: 'visites' }, { valeur, dateMaj: new Date() }, { upsert: true });
    res.status(200).json(valeur);
  } catch (e) {
    res.status(500).json({ message: 'Erreur serveur' });
  }
};

// pour les tests
exports._outils = { instantParis, jourParis, creneauxLibres, feries };
