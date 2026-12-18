// E-mails des demandes de visite (agence et acquéreur), avec invitation agenda (.ics)
require('dotenv').config();
const { createTransport } = require('./mailer');
const { escapeHtml } = require('../security');

const EXPEDITEUR = '"Marli, passeur d\'histoires immobilières" <support@marli-immobilier.com>';
const SITE = process.env.SITE_URL || 'https://marli-immobilier.com';
const DASHBOARD = process.env.DASHBOARD_URL || 'https://marli-dashboard-zeta.vercel.app';
const TELEPHONE = '06 88 74 06 21';

const envoyer = (cfg) =>
  new Promise((resolve, reject) => {
    createTransport().sendMail({ from: EXPEDITEUR, ...cfg }, (err, info) => (err ? reject(err) : resolve(info)));
  });

// « samedi 9 janvier à 10 h 00 »
const quand = (date) => {
  const d = new Date(date);
  const jour = d.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long' });
  const heure = d.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' }).replace(':', ' h ');
  return `${jour} à ${heure}`;
};

const lienSuivi = (v) => `${SITE}/visite/${v.jeton}`;
const lienBien = (v) => `${SITE}/bien/${encodeURIComponent(v.ref)}`;

const gabarit = (contenu) => `
  <div style="font-family: Montserrat, Poppins, Arial, sans-serif; color: #222; line-height: 1.6; max-width: 600px">
    ${contenu}
    <p style="margin-top: 28px">Marli Immobilier, passeur d'histoires immobilières<br>
    Néné Mar, ${TELEPHONE}<br>
    <a href="${SITE}">marli-immobilier.com</a></p>
  </div>`;

const bouton = (href, texte) =>
  `<p><a href="${href}" style="display: inline-block; background: #1e1e1e; color: #fff; padding: 12px 22px; border-radius: 100px; text-decoration: none">${texte}</a></p>`;

// Invitation agenda au format iCalendar
const fmtIcs = (d) => new Date(d).toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
const ics = (v, debut, dureeMin, pourAgence) => {
  const fin = new Date(new Date(debut).getTime() + dureeMin * 60000);
  const echap = (t) => String(t || '').replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  const titre = pourAgence ? `Visite : ${v.titre} (${v.name})` : `Visite Marli Immobilier : ${v.titre}`;
  const description = pourAgence
    ? `${v.name}, ${v.phone || ''}, ${v.email}\nBudget : ${v.budget || 'non précisé'}\nFinancement : ${v.financement || 'non précisé'}\n${lienBien(v)}`
    : `Visite avec Néné Mar, Marli Immobilier (${TELEPHONE}).\n${lienBien(v)}\nSuivi de votre demande : ${lienSuivi(v)}`;
  return [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//Marli Immobilier//Visites//FR',
    'METHOD:PUBLISH',
    'BEGIN:VEVENT',
    `UID:visite-${v.jeton}@marli-immobilier.com`,
    `DTSTAMP:${fmtIcs(new Date())}`,
    `DTSTART:${fmtIcs(debut)}`,
    `DTEND:${fmtIcs(fin)}`,
    `SUMMARY:${echap(titre)}`,
    `DESCRIPTION:${echap(description)}`,
    `LOCATION:${echap(v.titre)}`,
    'BEGIN:VALARM',
    'TRIGGER:-PT2H',
    'ACTION:DISPLAY',
    `DESCRIPTION:${echap(titre)}`,
    'END:VALARM',
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');
};

// Fiche du prospect, pour l'agence
const fiche = (v) => {
  const h = (t) => escapeHtml(t || '');
  const ligne = (label, val) => (val ? `<tr><td style="padding: 4px 14px 4px 0; color: #777">${label}</td><td style="padding: 4px 0">${h(val)}</td></tr>` : '');
  return `
    <table style="border-collapse: collapse; margin: 10px 0">
      ${ligne('Nom', v.name)}
      ${ligne('Téléphone', v.phone)}
      ${ligne('E-mail', v.email)}
      ${ligne('Budget', v.budget)}
      ${ligne('Financement', v.financement)}
      ${ligne('Projet', v.projet)}
      ${ligne('Bien à vendre', v.vente)}
      ${ligne('Échéance', v.delai)}
    </table>
    ${v.criteres ? `<p><strong>Ce qu'il recherche :</strong><br><span style="white-space: pre-line">${h(v.criteres)}</span></p>` : ''}
    ${v.message ? `<p><strong>Son message :</strong><br><span style="white-space: pre-line">${h(v.message)}</span></p>` : ''}`;
};

// ---------- Vers l'agence
exports.nouvelleDemandeAgence = (v) =>
  envoyer({
    to: `${process.env.EMAIL_ADMIN}`,
    replyTo: v.email,
    subject: `Demande de visite : ${v.titre}, ${quand(v.creneau)}`,
    html: gabarit(`
      <p><strong>${escapeHtml(v.name)}</strong> demande à visiter <a href="${lienBien(v)}">${escapeHtml(v.titre)}</a> (réf. ${escapeHtml(v.ref)})
      le <strong>${quand(v.creneau)}</strong>.</p>
      ${fiche(v)}
      ${bouton(`${DASHBOARD}/visites`, 'Confirmer, refuser ou proposer un autre horaire')}`),
  });

exports.reponseAcquereurAgence = (v, texte) =>
  envoyer({
    to: `${process.env.EMAIL_ADMIN}`,
    replyTo: v.email,
    subject: `Visite ${texte} : ${v.titre} (${v.name})`,
    html: gabarit(`
      <p><strong>${escapeHtml(v.name)}</strong> a ${texte === 'confirmée' ? 'accepté l’horaire proposé' : 'annulé sa demande'}
      pour <a href="${lienBien(v)}">${escapeHtml(v.titre)}</a>${texte === 'confirmée' ? ` : <strong>${quand(v.creneau)}</strong>` : ''}.</p>
      ${bouton(`${DASHBOARD}/visites`, 'Voir les visites')}`),
    attachments: texte === 'confirmée' ? [{ filename: 'visite.ics', content: ics(v, v.creneau, v.duree || 60, true) }] : [],
  });

exports.confirmationAgence = (v) =>
  envoyer({
    to: `${process.env.EMAIL_ADMIN}`,
    subject: `Visite confirmée : ${v.titre}, ${quand(v.creneau)} (${v.name})`,
    html: gabarit(`<p>Visite confirmée avec <strong>${escapeHtml(v.name)}</strong> le <strong>${quand(v.creneau)}</strong>.
      L'invitation jointe l'ajoute à votre agenda.</p>${fiche(v)}`),
    attachments: [{ filename: 'visite.ics', content: ics(v, v.creneau, v.duree || 60, true) }],
  });

// ---------- Vers l'acquéreur
exports.accuseAcquereur = (v) =>
  envoyer({
    to: v.email,
    subject: `Votre demande de visite : ${v.titre}`,
    html: gabarit(`
      <p>Bonjour ${escapeHtml(v.name)},</p>
      <p>Merci pour votre demande de visite de <a href="${lienBien(v)}">${escapeHtml(v.titre)}</a>
      le <strong>${quand(v.creneau)}</strong>.</p>
      <p>Néné Mar la confirme au plus vite. Vous recevrez un e-mail dès qu'elle aura répondu.</p>
      ${bouton(lienSuivi(v), 'Suivre ma demande')}`),
  });

exports.confirmationAcquereur = (v) =>
  envoyer({
    to: v.email,
    subject: `Visite confirmée : ${v.titre}, ${quand(v.creneau)}`,
    html: gabarit(`
      <p>Bonjour ${escapeHtml(v.name)},</p>
      <p>Votre visite de <a href="${lienBien(v)}">${escapeHtml(v.titre)}</a> est confirmée
      le <strong>${quand(v.creneau)}</strong>.</p>
      ${v.messageAgence ? `<p style="white-space: pre-line">${escapeHtml(v.messageAgence)}</p>` : ''}
      <p>L'invitation jointe l'ajoute à votre agenda. Un empêchement ? Prévenez-nous depuis votre lien de suivi ou au ${TELEPHONE}.</p>
      ${bouton(lienSuivi(v), 'Voir ma visite')}`),
    attachments: [{ filename: 'visite.ics', content: ics(v, v.creneau, v.duree || 60, false) }],
  });

exports.propositionAcquereur = (v) =>
  envoyer({
    to: v.email,
    subject: `Un autre horaire vous est proposé : ${v.titre}`,
    html: gabarit(`
      <p>Bonjour ${escapeHtml(v.name)},</p>
      <p>Le créneau demandé pour visiter <a href="${lienBien(v)}">${escapeHtml(v.titre)}</a> n'est pas disponible.
      Néné Mar vous propose le <strong>${quand(v.creneauPropose)}</strong>.</p>
      ${v.messageAgence ? `<p style="white-space: pre-line">${escapeHtml(v.messageAgence)}</p>` : ''}
      ${bouton(lienSuivi(v), 'Accepter ou choisir un autre créneau')}`),
  });

exports.refusAcquereur = (v) =>
  envoyer({
    to: v.email,
    subject: `Votre demande de visite : ${v.titre}`,
    html: gabarit(`
      <p>Bonjour ${escapeHtml(v.name)},</p>
      <p>Nous ne pouvons malheureusement pas donner suite à votre demande de visite de
      <a href="${lienBien(v)}">${escapeHtml(v.titre)}</a>${v.creneau ? ` le ${quand(v.creneau)}` : ''}.</p>
      ${v.messageAgence ? `<p style="white-space: pre-line">${escapeHtml(v.messageAgence)}</p>` : ''}
      <p>N'hésitez pas à nous appeler au ${TELEPHONE} ou à découvrir <a href="${SITE}/acheter">nos autres histoires</a>.</p>`),
  });

exports.annulationAcquereur = (v) =>
  envoyer({
    to: v.email,
    subject: `Visite annulée : ${v.titre}`,
    html: gabarit(`
      <p>Bonjour ${escapeHtml(v.name)},</p>
      <p>Votre visite de <a href="${lienBien(v)}">${escapeHtml(v.titre)}</a> prévue le ${quand(v.creneau)} est annulée.</p>
      ${v.messageAgence ? `<p style="white-space: pre-line">${escapeHtml(v.messageAgence)}</p>` : ''}
      ${bouton(`${lienBien(v)}`, 'Choisir un nouveau créneau')}`),
  });

exports.quand = quand;
