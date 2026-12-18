const mongoose = require('mongoose');

// Réglages modifiables depuis le dashboard (ex. disponibilités pour les visites)
const reglageSchema = mongoose.Schema({
  cle: { type: String, required: true, unique: true },
  valeur: { type: mongoose.Schema.Types.Mixed, default: {} },
  dateMaj: { type: Date, default: Date.now },
});

module.exports = mongoose.model('Reglage', reglageSchema);
