const express = require('express');
const ctrl = require('../../controllers/Visite/Visite');
const auth = require('../../midlewares/auth/auth');
const { formLimiter, honeypot } = require('../../midlewares/security');

const router = express.Router();

// Site public
router.get('/creneaux', ctrl.creneaux);
router.post('/demande', formLimiter, honeypot, ctrl.demande);
router.get('/suivi/:jeton', ctrl.suivi);
router.post('/suivi/:jeton', formLimiter, ctrl.reponseAcquereur);

// Dashboard
router.get('/demandes', auth, ctrl.liste);
router.patch('/demandes/:id', auth, ctrl.traiter);
router.delete('/demandes/:id', auth, ctrl.supprimer);
router.get('/reglages', auth, ctrl.lireReglages);
router.put('/reglages', auth, ctrl.ecrireReglages);

module.exports = router;
