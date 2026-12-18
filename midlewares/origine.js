// Origine d'une demande envoyée par un formulaire du site : page d'arrivée, site d'où vient
// le visiteur, page du formulaire. Envoyée par le navigateur avec la demande (rien n'est stocké
// chez le visiteur), puis classée ici en canal : Google, réseaux sociaux, assistants IA...
const { str } = require('./security');

const hote = (url) => {
  try { return new URL(url).hostname.replace(/^www\./, '').toLowerCase(); } catch (e) { return ''; }
};
const parametres = (chemin) => {
  try { return new URL(chemin, 'https://marli-immobilier.com').searchParams; } catch (e) { return new URLSearchParams(); }
};

function canal(arrivee, referrer) {
  const p = parametres(arrivee);
  const source = (p.get('utm_source') || '').toLowerCase();
  const medium = (p.get('utm_medium') || '').toLowerCase();
  if (p.get('gclid') || p.get('gbraid') || p.get('wbraid') || (source.includes('google') && /cpc|ppc|paid|ads/.test(medium))) return 'Google Ads';
  if (/^(gmb|google.?business|gbp)/.test(source) || /gmb|business/.test(medium)) return 'Fiche Google Business';
  if (/facebook|^fb$|instagram|^ig$|linkedin|threads|tiktok|youtube/.test(source)) return 'Réseaux sociaux';
  if (/whatsapp/.test(source)) return 'WhatsApp';
  if (/mail|newsletter|brevo/.test(source + medium)) return 'E-mail';
  if (source) return `Campagne : ${source}`;
  const h = hote(referrer);
  if (!h) return 'Direct ou inconnu';
  if (h.endsWith('marli-immobilier.com')) return 'Pages du site';
  if (/(^|\.)google\./.test(h)) return 'Google';
  if (/bing\.|duckduckgo|qwant|ecosia|yahoo|lilo|startpage|brave/.test(h)) return 'Autres moteurs de recherche';
  if (/chatgpt|openai|perplexity|claude\.ai|copilot|gemini|mistral/.test(h)) return 'Assistants IA';
  if (/facebook|instagram|linkedin|lnkd|t\.co$|twitter|x\.com|tiktok|youtube|threads/.test(h)) return 'Réseaux sociaux';
  if (/whatsapp|wa\.me/.test(h)) return 'WhatsApp';
  if (/leboncoin|seloger|bienici|logic-immo|pap\.fr|figaroimmo|ouestfrance-immo|superimmo|meilleursagents/.test(h)) return 'Portails immobiliers';
  if (/mail\.|outlook|gmail/.test(h)) return 'E-mail';
  return `Autre site : ${h}`;
}

// formulaire d'où vient la demande, en clair
function formulaire(type, page) {
  if (/combien-vaut-mon-bien/.test(page)) return 'Estimation en ligne';
  if (/\/immobilier\/estimation-/.test(page)) return 'Page Estimation';
  if (type === 'visite') return 'Demande de visite';
  if (type === 'vendre') return 'Formulaire Vendre';
  if (type === 'recherche') return 'Avis de recherche';
  if (type === 'contact') return 'Nous contacter';
  return type || 'Autre';
}

exports.lireOrigine = (o, type) => {
  const brut = o && typeof o === 'object' ? o : {};
  const arrivee = str(brut.arrivee, 500);
  const referrer = str(brut.referrer, 500);
  const page = str(brut.page, 300);
  // sans aucune information (ancien formulaire, robot) : canal vide, la demande compte comme « non suivie »
  const connu = arrivee || page || referrer;
  return { arrivee, referrer, page, canal: connu ? canal(arrivee, referrer) : '', formulaire: formulaire(type, page) };
};
exports._canal = canal;
