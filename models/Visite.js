const mongoose = require('mongoose');

// Demande de visite déposée par un acquéreur depuis la page d'un bien.
// L'agence la confirme, la refuse ou propose un autre horaire depuis le dashboard ;
// l'acquéreur suit sa demande par un lien personnel (jeton).
const visiteSchema = mongoose.Schema({
  ref: { type: String, required: true },
  titre: { type: String, default: '' },
  name: { type: String, required: true },
  email: { type: String, required: true },
  phone: { type: String, default: '' },
  budget: { type: String, default: '' },
  financement: { type: String, default: '' },
  projet: { type: String, default: '' },
  delai: { type: String, default: '' },
  vente: { type: String, default: '' },
  criteres: { type: String, default: '' },
  message: { type: String, default: '' },
  creneau: { type: Date, required: true },
  creneauPropose: { type: Date, default: null },
  statut: {
    type: String,
    enum: ['en_attente', 'confirmee', 'refusee', 'proposee', 'annulee'],
    default: 'en_attente',
  },
  messageAgence: { type: String, default: '' },
  jeton: { type: String, required: true, unique: true },
  origine: {
    arrivee: { type: String, default: '' },
    referrer: { type: String, default: '' },
    page: { type: String, default: '' },
    canal: { type: String, default: '' },
    formulaire: { type: String, default: '' },
  },
  emailEnvoye: { type: Boolean, default: false },
  lu: { type: Boolean, default: false },
  historique: [{ date: { type: Date, default: Date.now }, texte: String }],
  dateAdd: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Visite', visiteSchema);
